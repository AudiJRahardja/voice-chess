/**
 * parser.js — turns a raw speech transcript into a candidate move description.
 *
 * The parser knows nothing about the board. It only extracts whatever the
 * speaker said about the move (piece, squares, capture, promotion, castling)
 * and leaves the question "which legal move is that?" to matcher.js. Anything
 * the speaker didn't mention stays null so the matcher can treat it as
 * unknown rather than wrong.
 *
 * Pipeline: raw text → words → typed tokens (with homophones resolved by
 * context) → candidate.
 */
import {
  CAPTURE_WORDS,
  CASTLE_WORDS,
  FILE_WORDS,
  FROM_WORDS,
  KINGSIDE_WORDS,
  PHRASES,
  PIECE_WORDS,
  PROMOTE_WORDS,
  QUEENSIDE_WORDS,
  RANK_WORDS,
  TO_WORDS,
} from './vocabulary.js';

/**
 * @typedef {'p'|'n'|'b'|'r'|'q'|'k'} PieceType
 * @typedef {object} MoveCandidate
 * @property {'move'} type
 * @property {PieceType|null} piece       the moving piece
 * @property {string|null} fromFile       origin file/rank, when spoken ("knight B d2")
 * @property {string|null} fromRank
 * @property {string|null} toFile         destination file/rank
 * @property {string|null} toRank
 * @property {boolean} capture            speaker said "takes" / "x"
 * @property {PieceType|null} captured    "rook takes PAWN"
 * @property {PieceType|null} promotion
 * @property {'k'|'q'|'any'|null} castle
 * @property {string} transcript
 * @typedef {{ type: 'unknown', transcript: string }} UnknownCandidate
 */

const lookup = (entries) => new Map(entries.flatMap(([value, words]) => words.map((w) => [w, value])));

const PIECES = lookup(Object.entries(PIECE_WORDS));
const FILES = lookup(Object.entries(FILE_WORDS).map(([f, w]) => [f, w.always]));
const FILES_IF_RANK_FOLLOWS = lookup(Object.entries(FILE_WORDS).map(([f, w]) => [f, w.ifRankFollows]));
const FILES_IF_NUMBER_FOLLOWS = lookup(Object.entries(FILE_WORDS).map(([f, w]) => [f, w.ifNumberFollows]));
const RANKS = lookup(Object.entries(RANK_WORDS).map(([r, w]) => [r, w.always]));
const RANKS_IF_FILE_BEFORE = lookup(Object.entries(RANK_WORDS).map(([r, w]) => [r, w.ifFileBefore]));
const CAPTURES = new Set(CAPTURE_WORDS);
const TOS = new Set(TO_WORDS);
const FROMS = new Set(FROM_WORDS);
const CASTLES = new Set(CASTLE_WORDS);
const PROMOTES = new Set(PROMOTE_WORDS);
const SIDES = lookup([
  ['k', KINGSIDE_WORDS],
  ['q', QUEENSIDE_WORDS],
]);

/**
 * Standard algebraic ("Nf3", "exd5", "Nbd2", "e8=Q") and UCI ("e2e4", "e7e8q")
 * notation. A lowercase "b" is the b-file, never a bishop, as in real SAN.
 */
const ALGEBRAIC = /^([KQRBNnrqk])?([a-h])?([1-8])?([x:])?([a-h][1-8])(?:=?([QRBNqrbn]))?[+#!?]*$/;
const SQUARE = /^[a-h][1-8]$/;
const CASTLING_NOTATION = [
  [/\b[o0]-[o0]-[o0]\b/gi, ' queenside castle '],
  [/\b[o0]-[o0]\b/gi, ' kingside castle '],
];
const OH_WORDS = new Set(['o', 'oh', '0', 'zero']);

/** @returns {MoveCandidate|UnknownCandidate} */
export function parseTranscript(transcript) {
  const text = String(transcript ?? '');
  const tokens = tokenize(text);
  return buildCandidate(tokens, text);
}

// ---------------------------------------------------------------------------
// Tokenising
// ---------------------------------------------------------------------------

function tokenize(text) {
  let prepared = text;
  for (const [pattern, replacement] of [...CASTLING_NOTATION, ...PHRASES]) {
    prepared = prepared.replace(new RegExp(pattern.source, 'gi'), replacement);
  }

  // Algebraic notation is case-sensitive (B = bishop, b = b-file), so it is
  // recognised before lowercasing. Everything else becomes plain words.
  const items = [];
  for (const chunk of prepared.split(/\s+/)) {
    const trimmed = chunk.replace(/^[^\w=]+|[^\w=+#!?]+$/g, '');
    if (!trimmed) continue;
    const algebraic = trimmed.match(ALGEBRAIC);
    if (algebraic) {
      items.push(...algebraicTokens(algebraic));
      continue;
    }
    for (const word of trimmed.toLowerCase().split(/[^a-z0-9=]+|(?==)|(?<==)/)) {
      if (word) items.push({ word: word === '=' ? 'equals' : word });
    }
  }

  return mergeSquares(classifyWords(items));
}

function algebraicTokens([, piece, fromFile, fromRank, capture, to, promotion]) {
  const tokens = [];
  if (piece) tokens.push({ t: 'piece', v: piece.toLowerCase() });
  if (fromFile && fromRank) tokens.push({ t: 'square', v: fromFile + fromRank, role: 'from' });
  else if (fromFile) tokens.push({ t: 'file', v: fromFile });
  else if (fromRank) tokens.push({ t: 'rank', v: fromRank });
  if (capture) tokens.push({ t: 'capture' });
  tokens.push({ t: 'square', v: to });
  if (promotion) tokens.push({ t: 'promote' }, { t: 'piece', v: promotion.toLowerCase() });
  return tokens;
}

const canBeRank = (item) => item?.word !== undefined && (RANKS.has(item.word) || RANKS_IF_FILE_BEFORE.has(item.word));
// "one" and "two" are left out: "the one on f3", "the two knights", "have two moves".
const isNumber = (item) => RANKS.has(item?.word) && !['one', 'two'].includes(item.word);

/** Maps words to typed tokens, resolving context-dependent homophones. */
function classifyWords(items) {
  const tokens = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.t) {
      tokens.push(item);
      continue;
    }
    const { word } = item;
    const prev = tokens.at(-1);
    const prevIsAdjacentFile = prev?.t === 'file' && prev.index === i - 1;

    if (OH_WORDS.has(word) && OH_WORDS.has(items[i + 1]?.word)) {
      // "o o" / "o o o" spoken castling notation
      let run = 1;
      while (OH_WORDS.has(items[i + run]?.word)) run++;
      tokens.push({ t: 'castle', side: run >= 3 ? 'q' : 'k' });
      i += run - 1;
    } else if (prevIsAdjacentFile && RANKS_IF_FILE_BEFORE.has(word)) {
      tokens.push({ t: 'rank', v: RANKS_IF_FILE_BEFORE.get(word), index: i });
    } else if (PIECES.has(word)) tokens.push({ t: 'piece', v: PIECES.get(word) });
    else if (CAPTURES.has(word)) tokens.push({ t: 'capture' });
    else if (CASTLES.has(word)) tokens.push({ t: 'castle' });
    else if (SIDES.has(word)) tokens.push({ t: 'side', v: SIDES.get(word) });
    else if (PROMOTES.has(word)) tokens.push({ t: 'promote' });
    else if (FROMS.has(word)) tokens.push({ t: 'from' });
    else if (SQUARE.test(word)) tokens.push({ t: 'square', v: word });
    else if (FILES.has(word)) tokens.push({ t: 'file', v: FILES.get(word), index: i });
    else if (FILES_IF_RANK_FOLLOWS.has(word) && canBeRank(items[i + 1])) {
      tokens.push({ t: 'file', v: FILES_IF_RANK_FOLLOWS.get(word), index: i });
    } else if (FILES_IF_NUMBER_FOLLOWS.has(word) && isNumber(items[i + 1])) {
      tokens.push({ t: 'file', v: FILES_IF_NUMBER_FOLLOWS.get(word), index: i });
    } else if (RANKS.has(word)) tokens.push({ t: 'rank', v: RANKS.get(word), index: i });
    else if (TOS.has(word)) {
      // "promote to queen": the "to" belongs to the promotion, not the move.
      if (prev?.t !== 'promote') tokens.push({ t: 'to' });
    } else {
      tokens.push(...splitGluedSquare(word, i));
    }
    // Anything else is filler ("move", "my", "please", "the", …) and is dropped.
  }
  return tokens;
}

/**
 * Recognisers sometimes glue a file and rank into one real word:
 * "before" = be + fore = b4, "done" = d + one = d1, "gate" = g + ate = g8.
 */
function splitGluedSquare(word, index) {
  for (let cut = 1; cut < word.length; cut++) {
    const head = word.slice(0, cut);
    const tail = word.slice(cut);
    const file = FILES.get(head) ?? FILES_IF_RANK_FOLLOWS.get(head);
    const rank = RANKS.get(tail) ?? RANKS_IF_FILE_BEFORE.get(tail);
    if (file && rank) return [{ t: 'square', v: file + rank, index }];
  }
  return [];
}

/** Joins an adjacent file + rank ("e", "4") into a square, and applies "from". */
function mergeSquares(tokens) {
  const merged = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const next = tokens[i + 1];
    if (token.t === 'file' && next?.t === 'rank') {
      merged.push({ t: 'square', v: token.v + next.v });
      i++;
    } else {
      merged.push(token);
    }
  }
  return merged.map((token, i) =>
    token.t === 'square' && merged[i - 1]?.t === 'from' ? { ...token, role: 'from' } : token,
  );
}

// ---------------------------------------------------------------------------
// Interpreting tokens
// ---------------------------------------------------------------------------

const MOVE_CONTENT = new Set(['piece', 'square', 'file', 'rank']);

function buildCandidate(allTokens, transcript) {
  // A "to" before anything move-like is English, not a move separator:
  // "I want TO play knight f3".
  const tokens = allTokens.filter(
    (token, i) => token.t !== 'to' || allTokens.slice(0, i).some((t) => MOVE_CONTENT.has(t.t)),
  );
  const candidate = {
    type: 'move',
    piece: null,
    fromFile: null,
    fromRank: null,
    toFile: null,
    toRank: null,
    capture: tokens.some((t) => t.t === 'capture'),
    captured: null,
    promotion: null,
    castle: null,
    transcript,
  };

  const squares = tokens.filter((t) => t.t === 'square');
  const castleToken = tokens.find((t) => t.t === 'castle');
  const sideToken = tokens.find((t) => t.t === 'side');
  if (castleToken || (sideToken && squares.length === 0)) {
    candidate.castle = castleToken?.side ?? sideToken?.v ?? 'any';
    return candidate;
  }

  // The first "takes"/"to" splits the phrase into a from-half and a to-half.
  const markerIndex = tokens.findIndex((t) => t.t === 'capture' || t.t === 'to');
  const marker = tokens[markerIndex];
  const explicitFrom = squares.find((s) => s.role === 'from');

  let from = explicitFrom ?? null;
  let to = null;
  if (markerIndex >= 0) {
    from ??= tokens.slice(0, markerIndex).findLast((t) => t.t === 'square') ?? null;
    to = tokens.slice(markerIndex + 1).find((t) => t.t === 'square' && t !== from) ?? null;
  } else {
    const others = squares.filter((s) => s !== explicitFrom);
    if (!from && others.length >= 2) from = others[0];
    to = others.at(-1) ?? null;
  }
  if (from) [candidate.fromFile, candidate.fromRank] = from.v;
  if (to) [candidate.toFile, candidate.toRank] = to.v;

  const toIndex = to ? tokens.indexOf(to) : -1;
  const boundary = markerIndex >= 0 ? markerIndex : toIndex >= 0 ? toIndex : tokens.length;
  const promoteIndex = tokens.findIndex((t) => t.t === 'promote');

  tokens.forEach((token, i) => {
    if (token.t === 'piece') {
      const promotes =
        (promoteIndex >= 0 && i > promoteIndex) ||
        (toIndex >= 0 && i > toIndex) ||
        (marker?.t === 'to' && i > markerIndex);
      if (promotes) {
        // Kept even if it's not a legal promotion piece ("e8 king"), so the
        // matcher rejects it instead of silently promoting to a queen.
        candidate.promotion ??= token.v;
      } else if (marker?.t === 'capture' && i > markerIndex) {
        candidate.captured ??= token.v;
      } else {
        candidate.piece ??= token.v;
      }
    } else if (token.t === 'file' || token.t === 'rank') {
      // Lone file/rank: before the boundary it disambiguates the origin
      // ("knight B d2", "E takes d5"); after it, it's a partial destination.
      const side = i < boundary ? 'from' : 'to';
      const key = side + (token.t === 'file' ? 'File' : 'Rank');
      candidate[key] ??= token.v;
    }
  });

  const hasContent =
    candidate.piece ||
    candidate.fromFile ||
    candidate.fromRank ||
    candidate.toFile ||
    candidate.toRank ||
    candidate.captured ||
    candidate.capture;
  return hasContent ? candidate : { type: 'unknown', transcript };
}
