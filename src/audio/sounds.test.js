import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { soundForMove } from './sounds.js';

/** Plays the moves and returns the sound of the last one. */
const soundAfter = (sans, fen) => {
  const game = new Chess(fen);
  let move;
  for (const san of sans) move = game.move(san);
  return soundForMove(move, { inCheck: game.inCheck(), gameOver: game.isGameOver() });
};

describe('soundForMove', () => {
  it('plain move', () => expect(soundAfter(['e4'])).toBe('move'));
  it('capture', () => expect(soundAfter(['e4', 'd5', 'exd5'])).toBe('capture'));
  it('castle', () => expect(soundAfter(['O-O'], 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')).toBe('castle'));
  it('promotion', () => expect(soundAfter(['e8=N'], '8/4P3/8/8/8/8/7p/k3K3 w - - 0 1')).toBe('promote'));
  it('check beats capture', () => expect(soundAfter(['Qxe5+'], '4k3/8/8/4p3/8/8/8/4QK2 w - - 0 1')).toBe('check'));
  it('checkmate is the end of the game', () => expect(soundAfter(['f3', 'e5', 'g4', 'Qh4#'])).toBe('end'));
});
