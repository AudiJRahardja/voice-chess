import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { announceMove, describeOutcome } from './prompts.js';

/** Plays the moves and announces the last one. */
const announce = (sans, playerColor = 'w', fen) => {
  const game = new Chess(fen);
  let move;
  for (const san of sans) move = game.move(san);
  return announceMove(move, game, playerColor);
};

describe('announceMove', () => {
  it('describes Stockfish’s move', () => {
    expect(announce(['e4', 'Nf6'])).toBe('Stockfish played knight g8 to f6.');
  });

  it('stays quiet about the player’s own move', () => {
    expect(announce(['e4'])).toBe('');
  });

  it('adds check', () => {
    expect(announce(['f3', 'e5', 'd3', 'Qh4+'])).toBe('Stockfish played queen d8 to h4. Check.');
  });

  it('announces checkmate either way', () => {
    expect(announce(['f3', 'e5', 'g4', 'Qh4#'])).toBe('Stockfish played queen d8 to h4. Checkmate. Stockfish wins.');
    expect(announce(['f3', 'e5', 'g4', 'Qh4#'], 'b')).toBe('Checkmate. You win!');
  });

  it('announces a draw', () => {
    expect(announce(['Kxb1'], 'w', 'k7/8/8/8/8/8/8/Kn6 w - - 0 1')).toBe('Draw by insufficient material.');
  });
});

describe('describeOutcome — questions and commands', () => {
  it('asks before a game command, and reports it', () => {
    expect(describeOutcome({ type: 'confirm-action', action: 'undo' }).text).toBe('Take back your last move?');
    expect(describeOutcome({ type: 'unclear-answer', action: 'new-game' }).text).toBe(
      'Please say yes or no: Start a new game?',
    );
    expect(describeOutcome({ type: 'done', action: 'new-game' }).say).toBe('New game started.');
  });

  it('speaks answers in full', () => {
    expect(describeOutcome({ type: 'answer', text: 'e4 is empty.' })).toEqual({
      kind: 'info',
      text: 'e4 is empty.',
      say: 'e4 is empty.',
    });
  });
});
