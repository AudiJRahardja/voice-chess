/**
 * commands.js — generates the text side of the speech dataset: the things a
 * player says to Voice Chess, each paired with the position it's said in.
 *
 * Every line has two renderings:
 *   text  the transcript the recogniser should output ("knight to f3") —
 *         the training label, in the same lowercase form the parser reads
 *   tts   the same words spelled for a text-to-speech voice
 *         ("knight to eff three"), so "a3" isn't read as "uh three"
 *
 * Move lines are checked against the real voice core before they're kept:
 * `text` must resolve to exactly the intended move with interpret.js, so the
 * dataset can never teach the model a phrase the app would misread.
 *
 * Deterministic for a given seed; runs in Node and in the browser (the
 * recorder page uses it for prompts).
 */
import { Chess } from 'chess.js';
import { PIECE_NAMES } from '../../src/voice/describeMove.js';
import { interpretTranscript } from '../../src/voice/interpret.js';
import { parseQuery } from '../../src/voice/queries.js';
import { findWakePhrase, parseYesNo } from '../../src/voice/replies.js';

/** Small seeded PRNG (mulberry32), so a dataset can be regenerated exactly. */
export function createRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n) => Math.floor(next() * n);
  const pick = (list) => list[int(list.length)];
  /** Picks from [[weight, value], …]. */
  const weighted = (entries) => {
    const total = entries.reduce((sum, [w]) => sum + w, 0);
    let r = next() * total;
    for (const [w, value] of entries) if ((r -= w) < 0) return value;
    return entries.at(-1)[1];
  };
  return { next, int, pick, weighted, chance: (p) => next() < p };
}

// ---------------------------------------------------------------------------
// Rendering: a phrase is a list of words and { square } / { file } parts.
// ---------------------------------------------------------------------------

const SPOKEN_FILES = { a: 'ay', b: 'bee', c: 'see', d: 'dee', e: 'ee', f: 'eff', g: 'jee', h: 'aitch' };
const SPOKEN_RANKS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const PLURALS = { p: 'pawns', n: 'knights', b: 'bishops', r: 'rooks', q: 'queens', k: 'king' };

const sq = (square) => ({ square });
const file = (f) => ({ file: f });

/** @returns {{ text: string, tts: string }} */
export function render(parts) {
  const text = [];
  const tts = [];
  for (const part of parts.flat()) {
    if (typeof part === 'string') {
      if (!part) continue;
      text.push(part);
      tts.push(part);
    } else if (part.square) {
      text.push(part.square);
      tts.push(`${SPOKEN_FILES[part.square[0]]} ${SPOKEN_RANKS[part.square[1]]}`);
    } else if (part.file) {
      text.push(part.file);
      tts.push(SPOKEN_FILES[part.file]);
    }
  }
  return { text: text.join(' '), tts: tts.join(' ') };
}

// ---------------------------------------------------------------------------
// Moves
// ---------------------------------------------------------------------------

const PREFIXES = [
  [20, ''],
  [1, 'play'],
  [1, 'move'],
  [1, "i'll play"],
  [1, "let's play"],
  [0.5, 'um'],
  [0.5, 'i want to play'],
];
const WAKE = [
  [3, 'make move'],
  [1, 'make a move'],
  [2, 'hey chess'],
];

/** Ways to say one move, as [weight, parts] — only those that fit the move. */
function movePhrasings(move) {
  const P = PIECE_NAMES[move.piece];
  const cap = move.captured && PIECE_NAMES[move.captured];
  const from = sq(move.from);
  const to = sq(move.to);

  if (move.flags.includes('k') || move.flags.includes('q')) {
    const side = move.flags.includes('k') ? ['kingside', 'short'] : ['queenside', 'long'];
    return [
      [3, ['castle', side[0]]],
      [1, ['castles', side[0]]],
      [1, ['castle', side[1]]],
      [1, [side[1], 'castle']],
      [0.5, [side[0] === 'kingside' ? 'king side' : 'queen side', 'castle']],
      [1, ['king', from, 'to', to]],
    ];
  }

  let options;
  if (move.piece === 'p') {
    options = move.captured
      ? [
          [3, [file(move.from[0]), 'takes', to]],
          [1, ['pawn takes', to]],
          [1, [file(move.from[0]), 'takes', cap]],
          [1, ['pawn', from, 'takes', to]],
          [1, [from, 'takes', to]],
        ]
      : [
          [3, [to]],
          [1.5, ['pawn', to]],
          [1.5, ['pawn to', to]],
          [1.5, [from, 'to', to]],
          [0.5, [from, to]],
        ];
  } else {
    options = [
      [3, [P, to]],
      [3, [P, 'to', to]],
      [1, [P, from, 'to', to]],
      [1, [P, file(move.from[0]), to]],
      [1.5, [from, 'to', to]],
      [0.5, [P, 'from', from, 'to', to]],
      [0.5, ['move', 'the', P, 'to', to]],
    ];
    if (move.captured) {
      options.push(
        [3, [P, 'takes', to]],
        [1, [P, 'takes', cap]],
        [1, [P, 'takes', cap, 'on', to]],
        [0.5, [P, 'captures', to]],
        [1, [from, 'takes', to]],
      );
    }
  }

  if (move.promotion) {
    const piece = PIECE_NAMES[move.promotion];
    const suffixes = [
      [2, [piece]],
      [1, ['promote to', piece]],
      [1, ['promotes to', piece]],
      [0.5, ['equals', piece]],
    ];
    options = options.flatMap(([w, parts]) => suffixes.map(([ws, suffix]) => [w * ws, [...parts, ...suffix]]));
  }
  return options;
}

/** Plays a random game to a random point and returns the position (or null if it ended). */
function randomPosition(rng) {
  const game = new Chess();
  const plies = rng.int(70);
  for (let i = 0; i < plies; i++) {
    // Plain SAN is far cheaper than verbose moves, which each compute two FENs.
    const moves = game.moves();
    if (!moves.length) return null;
    // Lean towards captures and promotions a little, so they aren't rare in the data.
    const special = moves.filter((san) => san.includes('x') || san.includes('='));
    game.move(special.length && rng.chance(0.3) ? rng.pick(special) : rng.pick(moves));
  }
  return game.isGameOver() ? null : game;
}

/** Tries to phrase a random legal move; null if the phrase wouldn't resolve to it. */
function moveCommand(rng, game, { wake }) {
  const move = rng.pick(game.moves({ verbose: true }));
  const phrase = rng.weighted(movePhrasings(move));
  const prefix = wake ? rng.weighted(WAKE) : rng.weighted(PREFIXES);
  const suffix = rng.chance(0.05) ? 'please' : '';
  const { text, tts } = render([prefix, phrase, suffix]);

  const said = wake ? render([phrase, suffix]).text : text;
  const result = interpretTranscript(said, game);
  if (result.status !== 'matched' || result.fuzzy || result.move.san !== move.san) return null;
  return { kind: wake ? 'wake+move' : 'move', text, tts, fen: game.fen(), expect: move.san };
}

// ---------------------------------------------------------------------------
// Questions, replies, wake phrases
// ---------------------------------------------------------------------------

function queryCommand(rng, game) {
  const pieceType = rng.pick(['p', 'n', 'b', 'r', 'q', 'k']);
  const piece = PIECE_NAMES[pieceType];
  const square = sq(rng.pick('abcdefgh') + (1 + rng.int(8)));
  const whose = rng.pick(['my', 'your', 'the white', 'the black']);
  const [type, parts] = rng.weighted([
    [3, ['where', ['where is', whose, piece]]],
    [1, ['where', ['where are', whose, PLURALS[pieceType]]]],
    [1, ['where', ["where's", whose, piece]]],
    [2, ['square', ["what's on", square]]],
    [1, ['square', ['what is on', square]]],
    [2, ['moves', ['where can', whose, piece, 'go']]],
    [1, ['moves', ['where can the piece on', square, 'go']]],
    [1, ['last-move', ['what did you play']]],
    [1, ['last-move', ['what was the last move']]],
    [1, ['turn', ['whose turn is it']]],
    [0.5, ['turn', ['am i in check']]],
    [1, ['material', ["who's winning"]]],
    [0.5, ['material', ['material']]],
    [1, ['board', ['describe the board']]],
    [1, ['repeat', ['repeat']]],
    [0.5, ['repeat', ['say that again']]],
    [1, ['help', ['help']]],
    [0.5, ['help', ['what can i say']]],
    [1, ['undo', ['take back']]],
    [1, ['new-game', ['new game']]],
  ]);
  const { text, tts } = render(parts);
  if (parseQuery(text)?.type !== type) return null;
  return { kind: 'query', text, tts, fen: game.fen(), expect: type };
}

function replyCommand(rng, game) {
  const [expect, parts] = rng.weighted([
    [4, ['yes', ['yes']]],
    [2, ['yes', ['yeah']]],
    [1, ['yes', ['yep']]],
    [1, ['yes', ['correct']]],
    [1, ['yes', ['play it']]],
    [0.5, ['yes', ['yes please']]],
    [0.5, ['yes', ["that's right"]]],
    [0.5, ['yes', ['go ahead']]],
    [4, ['no', ['no']]],
    [1, ['no', ['nope']]],
    [1, ['no', ['cancel']]],
    [0.5, ['no', ['wrong']]],
    [0.5, ['no', ['never mind']]],
  ]);
  const { text, tts } = render(parts);
  if (parseYesNo(text)?.answer !== expect) return null;
  return { kind: 'reply', text, tts, fen: game.fen(), expect };
}

/** "no, knight d2": a rejection with a correction in the same breath. */
function correctionCommand(rng, game) {
  const move = moveCommand(rng, game, { wake: false });
  if (!move || move.text.startsWith('i ') || move.text.startsWith('um')) return null;
  const no = rng.pick(['no', 'no no', 'nope']);
  const text = `${no} ${move.text}`;
  const reply = parseYesNo(text);
  // The correction must survive being split off the "no" and re-read as a move.
  const corrected = reply?.answer === 'no' && interpretTranscript(reply.rest, game);
  if (!corrected || corrected.status !== 'matched' || corrected.move.san !== move.expect) return null;
  return { kind: 'correction', text, tts: `${no} ${move.tts}`, fen: game.fen(), expect: move.expect };
}

function wakeCommand(rng) {
  const { text, tts } = render([rng.weighted(WAKE)]);
  return { kind: 'wake', text, tts, fen: null, expect: 'wake' };
}

/**
 * Whether a transcript means what the command was meant to say, according to
 * the real voice core — used to check labels the speaker typed or corrected.
 * @param {{ kind: string, fen: string|null, expect: string }} command
 */
export function meansCommand(command, text) {
  const game = command.fen ? new Chess(command.fen) : null;
  const isMove = (said) => {
    const result = interpretTranscript(said, game);
    return result.status === 'matched' && result.move.san === command.expect;
  };
  switch (command.kind) {
    case 'move':
      return isMove(text);
    case 'wake+move': {
      const wake = findWakePhrase(text);
      return Boolean(wake) && isMove(wake.rest);
    }
    case 'wake':
      return Boolean(findWakePhrase(text));
    case 'query':
      return parseQuery(text)?.type === command.expect;
    case 'reply':
      return parseYesNo(text)?.answer === command.expect;
    case 'correction': {
      const reply = parseYesNo(text);
      return reply?.answer === 'no' && isMove(reply.rest);
    }
    default:
      return false;
  }
}

const KINDS = [
  [62, 'move'],
  [8, 'wake+move'],
  [12, 'query'],
  [10, 'reply'],
  [3, 'correction'],
  [5, 'wake'],
];

/**
 * @param {{ count: number, seed?: number }} options
 * @returns {{ id: string, kind: string, text: string, tts: string, fen: string|null, expect: string }[]}
 */
export function generateCommands({ count, seed = 1 }) {
  const rng = createRng(seed);
  const out = [];
  let game = null;
  while (out.length < count) {
    if (!game || rng.chance(0.1)) game = randomPosition(rng);
    if (!game) continue;
    const kind = rng.weighted(KINDS);
    let command = null;
    if (kind === 'move') command = moveCommand(rng, game, { wake: false });
    else if (kind === 'wake+move') command = moveCommand(rng, game, { wake: true });
    else if (kind === 'query') command = queryCommand(rng, game);
    else if (kind === 'reply') command = replyCommand(rng, game);
    else if (kind === 'correction') command = correctionCommand(rng, game);
    else command = wakeCommand(rng);
    if (command) out.push({ id: `${seed}-${String(out.length).padStart(6, '0')}`, ...command });
  }
  return out;
}
