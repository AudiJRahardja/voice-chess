/**
 * queries.js — questions and game commands that aren't moves:
 * "where is my queen?", "what's on e4?", "where can my knight go?",
 * "what was the last move?", "take back", "new game"…
 *
 * parseQuery() recognises the kind of question; the piece and square in it
 * come from the same parser that reads moves, so every homophone it knows
 * ("night", "e four") works here too. answerQuery() turns it into a sentence
 * that reads well on screen and aloud.
 */
import { PIECE_NAMES, describeMove } from './describeMove.js';
import { parseTranscript } from './parser.js';

/**
 * @typedef {'w'|'b'} Color
 * @typedef {{ type: 'help'|'repeat'|'undo'|'new-game'|'turn'|'material'|'board' }
 *   | { type: 'last-move', whose: 'engine'|'any' }
 *   | { type: 'where'|'moves'|'square', piece: string|null, square: string|null, side: 'mine'|'theirs'|Color|null }} Query
 */

const normalize = (text) =>
  String(text ?? '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Checked in order: the first pattern that matches decides the kind of question. */
const PATTERNS = [
  ['help', /\b(help|what can i (say|do|ask)|commands|instructions)\b/],
  ['repeat', /^(repeat|say (that|it) again|pardon|come again|what did you say)\b/],
  ['undo', /^(take ?back|take (that|it|my move) back|undo)\b/],
  ['new-game', /^(new game|start (a )?new game|start over|restart)\b/],
  [
    'last-move',
    /\b(last move|what did (you|stockfish|it|they|the computer|the engine) (play|do|move)|what was (your|their|stockfishs|the) move)\b/,
  ],
  ['turn', /\b(whose (turn|move)|is it my (turn|move)|am i in check|is (it|that) check)\b/],
  ['material', /\b(material|whats the score|who is winning|whos winning|am i (winning|losing|ahead|behind))\b/],
  [
    'board',
    /\b((describe|read|list|tell me) (me )?(the )?(board|position|pieces)|whats the position|where is everything|where are (all )?the pieces)\b/,
  ],
  ['moves', /\b(where can .*\b(go|move)|what can .*\bdo|(legal|possible) moves|moves for)\b/],
  ['where', /^(where|wheres)\b/],
  ['square', /^(what|whats|who|whos)( is| are)? (on|at|in)\b/],
];

const ENGINE_WORDS = /\b(you|stockfish|stockfishs|it|they|the computer|the engine)\b/;

/**
 * @param {string} text
 * @returns {Query | null} null if this isn't a question or command
 */
export function parseQuery(text) {
  const words = normalize(text);
  if (!words) return null;
  const match = PATTERNS.find(([, pattern]) => pattern.test(words));
  if (!match) return null;
  const type = match[0];

  if (type === 'last-move') return { type, whose: ENGINE_WORDS.test(words) ? 'engine' : 'any' };
  if (type !== 'where' && type !== 'moves' && type !== 'square') return { type };

  const candidate = parseTranscript(words);
  const square =
    candidate.type === 'move' && candidate.toFile && candidate.toRank ? candidate.toFile + candidate.toRank : null;
  return { type, piece: candidate.piece ?? null, square, side: sideOf(words) };
}

function sideOf(words) {
  if (/\bwhite\b/.test(words)) return 'w';
  if (/\bblack\b/.test(words)) return 'b';
  if (/\b(my|mine|i)\b/.test(words)) return 'mine';
  if (/\b(your|yours|stockfishs|opponents|their|his|the computers|the engines)\b/.test(words)) return 'theirs';
  return null;
}

// ---------------------------------------------------------------------------

const PLURALS = { p: 'pawns', n: 'knights', b: 'bishops', r: 'rooks', q: 'queens', k: 'kings' };
const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const ORDER = ['k', 'q', 'r', 'b', 'n', 'p'];

/** "a", "a and b", "a, b and c" */
export const listOf = (items, last = 'and') =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} ${last} ${items.at(-1)}`;

const capitalize = (text) => text[0].toUpperCase() + text.slice(1);
const other = (color) => (color === 'w' ? 'b' : 'w');

/** "Your" / "Stockfish's", from the player's point of view. */
const owner = (color, playerColor) => (color === playerColor ? 'your' : 'Stockfish’s');

/** Squares holding the given pieces, e.g. { w: ['b1', 'g1'] }. */
function squaresOf(game, type, color) {
  const squares = [];
  for (const row of game.board()) {
    for (const cell of row) if (cell && cell.type === type && cell.color === color) squares.push(cell.square);
  }
  return squares;
}

const sidesFor = (side, playerColor) => {
  if (side === 'mine') return [playerColor];
  if (side === 'theirs') return [other(playerColor)];
  if (side === 'w' || side === 'b') return [side];
  return [playerColor, other(playerColor)];
};

/**
 * @param {Query} query
 * @param {import('chess.js').Chess} game
 * @param {{ playerColor: Color }} context
 * @returns {string}
 */
export function answerQuery(query, game, { playerColor }) {
  switch (query.type) {
    case 'help':
      return HELP;
    case 'where':
      return answerWhere(query, game, playerColor);
    case 'square':
      return answerSquare(query, game, playerColor);
    case 'moves':
      return answerMoves(query, game, playerColor);
    case 'last-move':
      return answerLastMove(query, game, playerColor);
    case 'turn':
      return answerTurn(game, playerColor);
    case 'material':
      return answerMaterial(game, playerColor);
    case 'board':
      return describeBoard(game, playerColor);
    default:
      return '';
  }
}

export const HELP =
  'Say a move, like “knight f3” or “e2 to e4”, then “yes” to confirm it. ' +
  'You can also ask: where is my queen, what’s on e4, where can my knight go, what was the last move, ' +
  'whose turn is it, material, or describe the board. Say “take back” or “new game” to control the game, ' +
  'and “repeat” to hear the last message again.';

function answerWhere({ piece, square, side }, game, playerColor) {
  if (!piece) {
    if (square) return answerSquare({ square }, game, playerColor);
    return 'Which piece? For example: where are my knights?';
  }
  return sidesFor(side, playerColor)
    .map((color) => {
      const squares = squaresOf(game, piece, color);
      const whose = owner(color, playerColor);
      if (!squares.length) return `${capitalize(whose)} ${PLURALS[piece]}: none left.`;
      return squares.length === 1
        ? `${capitalize(whose)} ${PIECE_NAMES[piece]} is on ${squares[0]}.`
        : `${capitalize(whose)} ${PLURALS[piece]} are on ${listOf(squares)}.`;
    })
    .join(' ');
}

function answerSquare({ square }, game, playerColor) {
  if (!square) return 'Which square? For example: what’s on e4?';
  const cell = game.get(square);
  if (!cell) return `${square} is empty.`;
  return `${capitalize(owner(cell.color, playerColor))} ${PIECE_NAMES[cell.type]} is on ${square}.`;
}

function answerMoves({ piece, square }, game, playerColor) {
  if (game.isGameOver()) return 'The game is over.';
  if (game.turn() !== playerColor) return 'It’s Stockfish’s turn right now.';
  if (!piece && !square) return 'Which piece? For example: where can my knight go?';

  if (square && game.get(square)?.color !== playerColor) return `You don’t have a piece on ${square}.`;
  const moves = game
    .moves({ verbose: true })
    .filter((m) => (square ? m.from === square : m.piece === piece));
  if (!moves.length) {
    return square
      ? `Your ${PIECE_NAMES[game.get(square).type]} on ${square} has no legal moves.`
      : `None of your ${PLURALS[piece]} can move.`;
  }

  const byOrigin = Map.groupBy(moves, (m) => m.from);
  return [...byOrigin]
    .map(([from, list]) => {
      const targets = list.map((m) => (m.captured ? `${m.to}, taking a ${PIECE_NAMES[m.captured]}` : m.to));
      return `${capitalize(PIECE_NAMES[list[0].piece])} ${from} can go to ${listOf([...new Set(targets)], 'or')}.`;
    })
    .join(' ');
}

function answerLastMove({ whose }, game, playerColor) {
  const history = game.history({ verbose: true });
  const move = whose === 'engine' ? history.findLast((m) => m.color !== playerColor) : history.at(-1);
  if (!move) return whose === 'engine' ? 'Stockfish hasn’t moved yet.' : 'No moves have been played yet.';
  const who = move.color === playerColor ? 'Your' : 'Stockfish’s';
  return `${who} last move was ${describeMove(move).toLowerCase()}.`;
}

function answerTurn(game, playerColor) {
  if (game.isGameOver()) return 'The game is over.';
  if (game.turn() !== playerColor) return 'It’s Stockfish’s turn.';
  return game.inCheck() ? 'It’s your turn, and you’re in check.' : 'It’s your turn.';
}

function answerMaterial(game, playerColor) {
  const points = { w: 0, b: 0 };
  for (const row of game.board()) for (const cell of row) if (cell) points[cell.color] += VALUES[cell.type];
  const mine = points[playerColor];
  const theirs = points[other(playerColor)];
  const diff = mine - theirs;
  const summary = `You have ${mine} points of material, Stockfish has ${theirs}.`;
  if (diff === 0) return `${summary} Material is equal.`;
  const n = Math.abs(diff);
  return `${summary} You’re ${diff > 0 ? 'ahead' : 'behind'} by ${n} ${n === 1 ? 'point' : 'points'}.`;
}

/**
 * Every piece on the board, grouped by side and type:
 * "Your pieces: king e1, queen d1, rooks a1 and h1, … Stockfish’s pieces: …"
 */
export function describeBoard(game, playerColor) {
  return [playerColor, other(playerColor)]
    .map((color) => {
      const parts = ORDER.flatMap((type) => {
        const squares = squaresOf(game, type, color);
        if (!squares.length) return [];
        return `${squares.length === 1 ? PIECE_NAMES[type] : PLURALS[type]} ${listOf(squares)}`;
      });
      return `${capitalize(owner(color, playerColor))} pieces: ${parts.join('; ')}.`;
    })
    .join(' ');
}
