/**
 * Keyboard cursor on the board: moving it with the arrow keys and saying
 * what's under it. Pure functions of (square, position), so they're tested
 * without a DOM; Board.jsx wires them to key presses and a live region.
 */
import { PIECE_NAMES } from '../voice/describeMove.js';

const FILES = 'abcdefgh';

/**
 * Arrow keys as seen by the player: "up" is always towards the opponent, so
 * for Black it goes down the ranks. Home / End jump to the ends of the rank,
 * PageUp / PageDown to the ends of the file. Stops at the edge.
 * @returns {string|null} the new square, or null if the key isn't a cursor key
 */
export function stepSquare(square, key, playerColor) {
  let file = FILES.indexOf(square[0]);
  let rank = Number(square[1]) - 1;
  const dir = playerColor === 'b' ? -1 : 1;
  const far = playerColor === 'b' ? 0 : 7;
  switch (key) {
    case 'ArrowUp':
      rank += dir;
      break;
    case 'ArrowDown':
      rank -= dir;
      break;
    case 'ArrowRight':
      file += dir;
      break;
    case 'ArrowLeft':
      file -= dir;
      break;
    case 'Home':
      file = 7 - far;
      break;
    case 'End':
      file = far;
      break;
    case 'PageUp':
      rank = far;
      break;
    case 'PageDown':
      rank = 7 - far;
      break;
    default:
      return null;
  }
  const clamp = (n) => Math.min(7, Math.max(0, n));
  return FILES[clamp(file)] + (clamp(rank) + 1);
}

/** Where the cursor starts: in front of the player's king. */
export const startSquare = (playerColor) => (playerColor === 'b' ? 'e7' : 'e2');

/** "your knight", "Stockfish's pawn" */
export function pieceOwner(piece, playerColor) {
  return `${piece.color === playerColor ? 'your' : 'Stockfish’s'} ${PIECE_NAMES[piece.type]}`;
}

/**
 * What a screen reader hears when the cursor lands on a square:
 * "e4, empty", "g1, your knight", "f6, Stockfish's knight, you can take it".
 *
 * @param {import('chess.js').Chess} game
 * @param {{ selected?: string|null, targets?: import('chess.js').Move[] }} [state]
 */
export function describeSquare(game, square, playerColor, { selected = null, targets = [] } = {}) {
  const piece = game.get(square);
  const parts = [square, piece ? pieceOwner(piece, playerColor) : 'empty'];
  if (square === selected) parts.push('selected');
  else if (targets.some((m) => m.to === square)) parts.push(piece ? 'you can take it' : 'you can move here');
  return parts.join(', ');
}

/** "Knight g1 selected. It can go to f3 or h3." */
export function describeSelection(square, piece, targets) {
  const name = PIECE_NAMES[piece.type];
  const header = `${name[0].toUpperCase()}${name.slice(1)} ${square} selected.`;
  if (targets.length === 0) return `${header} It has no legal moves.`;
  const squares = [...new Set(targets.map((m) => m.to))];
  const list = squares.length > 1 ? `${squares.slice(0, -1).join(', ')} or ${squares.at(-1)}` : squares[0];
  return `${header} It can go to ${list}.`;
}
