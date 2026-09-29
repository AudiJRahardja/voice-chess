/** Plain-English descriptions of moves, for on-screen feedback and speech synthesis. */

export const PIECE_NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

const capitalize = (text) => text[0].toUpperCase() + text.slice(1);

/**
 * "Knight g1 to f3", "Pawn e4 takes pawn on d5", "Castle kingside",
 * "Pawn e7 to e8, promoting to queen".
 * @param {import('chess.js').Move} move
 */
export function describeMove(move) {
  if (move.flags.includes('k')) return 'Castle kingside';
  if (move.flags.includes('q')) return 'Castle queenside';

  const piece = PIECE_NAMES[move.piece];
  let text = move.captured
    ? `${piece} ${move.from} takes ${PIECE_NAMES[move.captured]} on ${move.to}`
    : `${piece} ${move.from} to ${move.to}`;
  if (move.promotion) text += `, promoting to ${PIECE_NAMES[move.promotion]}`;
  return capitalize(text);
}

/** "Which move did you mean: Knight b1 to d2, or Knight f3 to d2?" */
export function describeOptions(moves) {
  const names = moves.map(describeMove);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')}, or ${names.at(-1)}` : names[0];
  return `Which move did you mean: ${list}?`;
}
