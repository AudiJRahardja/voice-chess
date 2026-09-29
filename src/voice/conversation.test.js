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

describe('respond — questions and game commands', () => {
  it('answers a question instead of reading it as a move', () => {
    expect(respond(['what’s on e four'], position())).toEqual({ type: 'answer', text: 'e4 is empty.' });
    expect(respond(['where is my queen'], position())).toEqual({ type: 'answer', text: 'Your queen is on d1.' });
  });

  it('answers from the player’s side', () => {
    const outcome = respond(['where is my queen'], position(['e4']), { playerColor: 'b' });
    expect(outcome.text).toBe('Your queen is on d8.');
  });

  it('answers mid-confirmation without dropping the question', () => {
    const game = position();
    const outcome = respond(['where are my knights'], game, { pending: { kind: 'confirm', move: moveOf(game, 'Nf3') } });
    expect(outcome.type).toBe('answer');
  });

  it('prefers a move when the top guess is a move', () => {
    expect(respond(['knight f3', 'what’s on f3'], position()).type).toBe('confirm');
  });

  it('falls back to a runner-up question when no guess is a move', () => {
    expect(respond(['wear is my queen', 'where is my queen'], position()).type).toBe('answer');
  });

  it('asks before taking back, then does it on yes', () => {
    const game = position(['e4', 'e5']);
    expect(respond(['take back'], game)).toEqual({ type: 'confirm-action', action: 'undo' });
    expect(respond(['yes'], game, { pending: { kind: 'confirm', action: 'undo' } })).toEqual({ type: 'do', action: 'undo' });
    expect(respond(['no'], game, { pending: { kind: 'confirm', action: 'undo' } })).toEqual({ type: 'cancelled', action: 'undo' });
  });

  it('has nothing to take back at the start', () => {
    expect(respond(['undo'], position()).type).toBe('answer');
  });

  it('asks before starting a new game', () => {
    expect(respond(['new game'], position())).toEqual({ type: 'confirm-action', action: 'new-game' });
  });

  it('passes "repeat" to the caller', () => {
    expect(respond(['repeat that'], position())).toEqual({ type: 'repeat' });
  });

  it('takes a question after the hands-free wake phrase', () => {
    expect(respond(['hey chess, where is my queen'], position(), { needsWake: true }).type).toBe('answer');
    expect(respond(['where is my queen'], position(), { needsWake: true }).type).toBe('ignored');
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
