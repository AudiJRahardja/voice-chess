/** Piece values and captured pieces, for the "who's winning" answer and the player bars. */

export const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Points of material on the board for each side, e.g. { w: 39, b: 36 }. */
export function materialPoints(game) {
  const points = { w: 0, b: 0 };
  for (const row of game.board()) for (const cell of row) if (cell) points[cell.color] += PIECE_VALUES[cell.type];
  return points;
}

/** The pieces each side has captured, most valuable first: { w: ['n', 'p'], b: ['p'] }. */
export function capturedPieces(history) {
  const captured = { w: [], b: [] };
  for (const move of history) if (move.captured) captured[move.color].push(move.captured);
  for (const list of Object.values(captured)) list.sort((a, b) => PIECE_VALUES[b] - PIECE_VALUES[a]);
  return captured;
}
