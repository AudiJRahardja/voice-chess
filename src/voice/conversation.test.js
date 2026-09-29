import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { respond } from './conversation.js';
import { findWakePhrase, parseYesNo } from './replies.js';

const position = (sans = []) => {
  const game = new Chess();
  for (const san of sans) game.move(san);
  return game;
};
const moveOf = (game, san) => game.moves({ verbose: true }).find((m) => m.san === san);
const TWO_KNIGHTS = ['d4', 'd5', 'Nf3', 'Nf6']; // both white knights can reach d2

describe('parseYesNo', () => {
  it.each(['yes', 'Yes.', 'yeah', 'yep', 'okay', 'correct', 'yes please', 'play it', 'go ahead', 'That’s right'])(
    '%s → yes',
    (text) => expect(parseYesNo(text)).toEqual({ answer: 'yes' }),
  );

  it.each(['no', 'No.', 'nope', 'cancel', 'wrong', 'never mind', 'no no'])('%s → no', (text) => {
    expect(parseYesNo(text)).toEqual({ answer: 'no', rest: '' });
  });

  it('keeps a correction after "no"', () => {
    expect(parseYesNo('No, knight d2')).toEqual({ answer: 'no', rest: 'knight d2' });
  });

  it.each(['yes no', 'not right', 'knight f3', '', 'maybe'])('%s → unclear', (text) => {
    expect(parseYesNo(text)).toBeNull();
  });
});

describe('findWakePhrase', () => {
  it.each([
    ['make move', ''],
    ['Make move.', ''],
    ['make a move', ''],
    ['make move knight f3', 'knight f3'],
    ['okay so make a move e4', 'e4'],
    ['Make my move, bishop takes pawn', 'bishop takes pawn'],
  ])('%s → rest "%s"', (text, rest) => {
    expect(findWakePhrase(text)).toEqual({ rest });
  });

  it.each(['knight f3', 'I should move', 'make it quick', 'what a move'])('ignores "%s"', (text) => {
    expect(findWakePhrase(text)).toBeNull();
  });
});

describe('respond — spoken moves always need a yes', () => {
  it('asks to confirm even a clear, exact match', () => {
    const outcome = respond(['knight f3'], position());
    expect(outcome.type).toBe('confirm');
    expect(outcome.move.san).toBe('Nf3');
    expect(outcome.fuzzy).toBe(false);
  });

  it('plays after yes', () => {
    const game = position();
    const outcome = respond(['yes'], game, { pending: { kind: 'confirm', move: moveOf(game, 'Nf3') } });
    expect(outcome).toEqual({ type: 'play', move: moveOf(game, 'Nf3') });
  });

  it('accepts yes from a runner-up alternative', () => {
    const game = position();
    const outcome = respond(['guess', 'yes'], game, { pending: { kind: 'confirm', move: moveOf(game, 'Nf3') } });
    expect(outcome.type).toBe('play');
  });

  it('cancels after no', () => {
    const game = position();
    expect(respond(['no'], game, { pending: { kind: 'confirm', move: moveOf(game, 'Nf3') } })).toEqual({
      type: 'cancelled',
    });
  });

  it('turns "no, <move>" into a new proposal', () => {
    const game = position();
    const outcome = respond(['no, knight c3'], game, { pending: { kind: 'confirm', move: moveOf(game, 'Nf3') } });
    expect(outcome.type).toBe('confirm');
    expect(outcome.move.san).toBe('Nc3');
  });

  it('treats a different move instead of yes/no as a new proposal', () => {
    const game = position();
    const outcome = respond(['e4'], game, { pending: { kind: 'confirm', move: moveOf(game, 'Nf3') } });
    expect(outcome.move.san).toBe('e4');
    expect(outcome.type).toBe('confirm');
  });

  it('asks again when the answer is unclear', () => {
    const game = position();
    const outcome = respond(['banana'], game, { pending: { kind: 'confirm', move: moveOf(game, 'Nf3') } });
    expect(outcome).toEqual({ type: 'unclear-answer', move: moveOf(game, 'Nf3') });
  });

  it('asks which move, then confirms the chosen one', () => {
    const game = position(TWO_KNIGHTS);
    const asked = respond(['knight d2'], game);
    expect(asked.type).toBe('choose');
    const chosen = respond(['the one on b1'], game, { pending: { kind: 'choose', options: asked.options } });
    expect(chosen.type).toBe('confirm');
    expect(chosen.move.san).toBe('Nbd2');
  });

  it('can cancel a "which one?" question', () => {
    const game = position(TWO_KNIGHTS);
    const options = respond(['knight d2'], game).options;
    expect(respond(['cancel'], game, { pending: { kind: 'choose', options } }).type).toBe('cancelled');
  });

  it('reports illegal and unrecognised requests with what was heard', () => {
    expect(respond(['bishop c4'], position())).toEqual({ type: 'illegal', heard: 'bishop c4' });
    expect(respond(['banana'], position())).toEqual({ type: 'unrecognized', heard: 'banana' });
  });
});

describe('respond — typed moves', () => {
  it('plays an exact match at once', () => {
    const outcome = respond(['Nf3'], position(), { source: 'typed' });
    expect(outcome.type).toBe('play');
  });

  it('still confirms a fuzzy match', () => {
    const outcome = respond(['knight c4'], position(), { source: 'typed' });
    expect(outcome.type).toBe('confirm');
    expect(outcome.fuzzy).toBe(true);
  });
});

describe('respond — hands-free wake phrase', () => {
  const handsFree = { needsWake: true };

  it('ignores speech without the wake phrase', () => {
    expect(respond(['knight f3'], position(), handsFree)).toEqual({ type: 'ignored' });
  });

  it('wakes on the phrase alone', () => {
    expect(respond(['make move'], position(), handsFree)).toEqual({ type: 'wake' });
  });

  it('takes a move in the same breath as the wake phrase', () => {
    const outcome = respond(['make move knight f3'], position(), handsFree);
    expect(outcome.type).toBe('confirm');
    expect(outcome.move.san).toBe('Nf3');
  });

  it('finds the wake phrase in a runner-up alternative', () => {
    const outcome = respond(['make moo knight f3', 'make move knight f3'], position(), handsFree);
    expect(outcome.move.san).toBe('Nf3');
  });

  it('needs no wake phrase to answer a question', () => {
    const game = position();
    const outcome = respond(['yes'], game, { ...handsFree, pending: { kind: 'confirm', move: moveOf(game, 'Nf3') } });
    expect(outcome.type).toBe('play');
  });
});
