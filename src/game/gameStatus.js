const COLOR_NAMES = { w: 'White', b: 'Black' };

/** Human-readable summary of the game state, used by the status bar (and later spoken aloud). */
export function describeGameStatus(game) {
  const toMove = COLOR_NAMES[game.turn()];
  const opponent = COLOR_NAMES[game.turn() === 'w' ? 'b' : 'w'];

  if (game.isCheckmate()) return { over: true, text: `Checkmate — ${opponent} wins.` };
  if (game.isStalemate()) return { over: true, text: 'Draw by stalemate.' };
  if (game.isThreefoldRepetition()) return { over: true, text: 'Draw by threefold repetition.' };
  if (game.isInsufficientMaterial()) return { over: true, text: 'Draw by insufficient material.' };
  if (game.isDraw()) return { over: true, text: 'Draw by the fifty-move rule.' };
  if (game.inCheck()) return { over: false, text: `${toMove} to move — check!` };
  return { over: false, text: `${toMove} to move.` };
}
