/**
 * matcher.js — decides which legal move a parsed candidate refers to.
 *
 * Rather than trusting the parse, every currently legal move is scored
 * against the candidate. That turns "understanding speech" into a small,
 * closed-world search: the answer is always a real legal move, never a
 * hallucinated one, and it's easy to tell when the input is ambiguous.
 *
 *   1. Exact: moves that agree with everything the speaker said.
 *      One → matched. Several → apply chess conventions (a bare "e4" is a
 *      pawn move; promotion defaults to a queen); still several → ask.
 *   2. Fuzzy: if nothing agrees exactly, accept the move that contradicts the
 *      speaker on exactly one square coordinate ("knight c4" when only Nc3
 *      exists) — but only if it's the unique best. This recovers from a
 *      misheard file or rank. Piece names are never forgiven: recognisers
 *      rarely confuse them, so "bishop c4" when no bishop can go there is
 *      reported as illegal rather than turned into a pawn move. The UI always
 *      asks for confirmation before playing a fuzzy match.
 *   3. Otherwise: illegal.
 */

/**
 * @typedef {import('chess.js').Move} Move
 * @typedef {import('./parser.js').MoveCandidate} MoveCandidate
 * @typedef {{ status: 'matched', move: Move, fuzzy: boolean }
 *   | { status: 'ambiguous', options: Move[] }
 *   | { status: 'illegal' }
 *   | { status: 'unrecognized' }} MatchResult
 */

/** How much each spoken detail counts. Piece names are recognised far more reliably than squares. */
const WEIGHTS = {
  piece: 4,
  fromFile: 2,
  fromRank: 2,
  toFile: 3,
  toRank: 3,
  captured: 3,
  capture: 2,
  promotion: 2,
};

/** Details a fuzzy match may get wrong: the easily misheard square coordinates. */
const FORGIVABLE = new Set(['fromFile', 'fromRank', 'toFile', 'toRank']);

/**
 * @param {MoveCandidate | { type: 'unknown' }} candidate from parseTranscript()
 * @param {import('chess.js').Chess} game current position
 * @returns {MatchResult}
 */
export function matchMove(candidate, game) {
  return matchAgainst(candidate, game.moves({ verbose: true }));
}

/**
 * Same as matchMove, but against an explicit list of moves — used to resolve
 * a follow-up answer against just the options offered in a disambiguation.
 * @param {Move[]} moves
 * @returns {MatchResult}
 */
export function matchAgainst(candidate, moves) {
  if (candidate?.type !== 'move') return { status: 'unrecognized' };
  if (candidate.castle) return matchCastle(candidate.castle, moves);

  const scored = moves.map((move) => ({ move, ...score(candidate, move) }));

  const exact = scored.filter((s) => s.contradicted.length === 0 && s.agreements > 0).map((s) => s.move);
  if (exact.length > 0) return decide(applyConventions(candidate, exact));

  const fuzzy = scored
    .filter((s) => s.contradicted.length === 1 && FORGIVABLE.has(s.contradicted[0]) && s.score > 0)
    .sort((a, b) => b.score - a.score);
  if (fuzzy.length === 1 || (fuzzy.length > 1 && fuzzy[0].score > fuzzy[1].score)) {
    return { status: 'matched', move: fuzzy[0].move, fuzzy: true };
  }
  return { status: 'illegal' };
}

/**
 * Narrows a pending disambiguation using a follow-up answer such as "the one
 * on b1", "b1", "the bishop", or "second". A lone square may name either end
 * of the move, since the options usually share the other end.
 *
 * @param {MoveCandidate | { type: 'unknown' }} candidate parsed follow-up
 * @param {Move[]} options the moves offered in the ambiguous result
 * @returns {MatchResult}
 */
export function resolveAmbiguity(candidate, options, transcript = candidate?.transcript ?? '') {
  const ordinal = parseOrdinal(transcript, options.length);
  if (ordinal !== null) return { status: 'matched', move: options[ordinal], fuzzy: false };
  if (candidate?.type !== 'move') return { status: 'unrecognized' };

  const direct = matchAgainst(candidate, options);
  if (direct.status === 'matched' && !direct.fuzzy) return direct;

  // Reinterpret a lone destination square as the origin ("the one on b1").
  if (candidate.toFile && candidate.toRank && !candidate.fromFile && !candidate.fromRank) {
    const asOrigin = { ...candidate, fromFile: candidate.toFile, fromRank: candidate.toRank, toFile: null, toRank: null };
    const byOrigin = matchAgainst(asOrigin, options);
    if (byOrigin.status === 'matched' && !byOrigin.fuzzy) return byOrigin;
  }
  return direct.status === 'ambiguous' ? direct : { status: 'illegal' };
}

// ---------------------------------------------------------------------------

function score(candidate, move) {
  let total = 0;
  let agreements = 0;
  const contradicted = [];
  const check = (detail, said, actual) => {
    if (said === null || said === undefined) return;
    if (said === actual) {
      total += WEIGHTS[detail];
      agreements++;
    } else {
      total -= WEIGHTS[detail];
      contradicted.push(detail);
    }
  };

  check('piece', candidate.piece, move.piece);
  check('fromFile', candidate.fromFile, move.from[0]);
  check('fromRank', candidate.fromRank, move.from[1]);
  check('toFile', candidate.toFile, move.to[0]);
  check('toRank', candidate.toRank, move.to[1]);
  check('captured', candidate.captured, move.captured ?? 'none');
  check('promotion', candidate.promotion, move.promotion ?? 'none');
  // Saying "takes" requires a capture, but not saying it doesn't forbid one:
  // people often say "knight e5" for Nxe5.
  if (candidate.capture) check('capture', true, Boolean(move.captured));

  return { score: total, agreements, contradicted };
}

function matchCastle(side, moves) {
  const castles = moves.filter((m) => (side === 'any' ? /[kq]/.test(m.flags) : m.flags.includes(side)));
  return decide(castles, 'illegal');
}

/** Chess conventions that break ties the way a human listener would. */
function applyConventions(candidate, moves) {
  let result = moves;

  // Several moves differing only by promotion piece: default to a queen.
  const [first] = result;
  if (result.length > 1 && result.every((m) => m.from === first.from && m.to === first.to && m.promotion)) {
    result = result.filter((m) => m.promotion === 'q');
  }

  // In algebraic notation a move with no piece named is a pawn move
  // ("e4", "e takes d5"), so prefer the pawn when one is among the options.
  if (result.length > 1 && !candidate.piece && !candidate.captured) {
    const pawnMoves = result.filter((m) => m.piece === 'p');
    if (pawnMoves.length > 0 && (!candidate.capture || candidate.fromFile)) result = pawnMoves;
  }

  return result;
}

function decide(moves, whenEmpty = 'illegal') {
  if (moves.length === 0) return { status: whenEmpty };
  if (moves.length === 1) return { status: 'matched', move: moves[0], fuzzy: false };
  return { status: 'ambiguous', options: moves };
}

const ORDINALS = [
  ['first', '1st', 'former'],
  ['second', '2nd'],
  ['third', '3rd'],
  ['fourth', '4th'],
];

function parseOrdinal(transcript, count) {
  const words = String(transcript).toLowerCase().split(/[^a-z0-9]+/);
  if (words.includes('last') || words.includes('latter')) return count - 1;
  const index = ORDINALS.findIndex((forms) => forms.some((f) => words.includes(f)));
  return index >= 0 && index < count ? index : null;
}
