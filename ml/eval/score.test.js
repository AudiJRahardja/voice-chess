import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { errorRate, outcomeFor, score } from './score.js';

const START = new Chess().fen();

describe('errorRate', () => {
  it('counts word edits over reference words', () => {
    expect(errorRate([{ ref: 'knight to f3', hyp: 'knight to f3' }])).toBe(0);
    expect(errorRate([{ ref: 'knight to f3', hyp: 'night to f3' }])).toBeCloseTo(1 / 3);
    expect(errorRate([{ ref: 'e4', hyp: '' }])).toBe(1);
  });
});

describe('outcomeFor', () => {
  const move = (hyps, expect = 'Nf3') => outcomeFor({ kind: 'move', fen: START, expect, hyps });

  it('scores a move by what the app would propose', () => {
    expect(move(['knight f3'])).toBe('correct');
    expect(move(['knight at 3', 'knight f3'])).toBe('correct'); // rescued by a runner-up
    expect(move(['knight h3'])).toBe('wrongMove');
    expect(move(['what a lovely day'])).toBe('failed');
    // A real zero-shot Whisper mishearing of "knight g1 to f3": "alpha free" reads as a3.
    expect(move(['nate do you want alpha free'])).toBe('wrongMove');
  });

  it('counts "which one?" as asked, not wrong', () => {
    const game = new Chess();
    for (const san of ['d4', 'd5', 'Nf3', 'Nf6']) game.move(san); // both knights can reach d2
    expect(outcomeFor({ kind: 'move', fen: game.fen(), expect: 'Nbd2', hyps: ['knight d2'] })).toBe('asked');
  });

  it('needs the wake phrase for hands-free moves', () => {
    const row = { kind: 'wake+move', fen: START, expect: 'e4' };
    expect(outcomeFor({ ...row, hyps: ['make move e4'] })).toBe('correct');
    expect(outcomeFor({ ...row, hyps: ['e4'] })).toBe('failed');
  });

  it('scores replies and corrections against a pending confirmation', () => {
    expect(outcomeFor({ kind: 'reply', fen: START, expect: 'yes', hyps: ['yeah'] })).toBe('correct');
    expect(outcomeFor({ kind: 'reply', fen: START, expect: 'no', hyps: ['yes'] })).toBe('wrongMove');
    expect(outcomeFor({ kind: 'correction', fen: START, expect: 'd4', hyps: ['no d4'] })).toBe('correct');
  });

  it('scores questions by the question understood', () => {
    expect(outcomeFor({ kind: 'query', fen: START, expect: 'where', hyps: ['where is my queen'] })).toBe('correct');
    expect(outcomeFor({ kind: 'query', fen: START, expect: 'where', hyps: ['whose turn is it'] })).toBe('failed');
  });
});

describe('score', () => {
  it('groups by evaluation set and only rates commands where there are any', () => {
    const rows = [
      { set: 'synthetic', text: 'e4', kind: 'move', fen: START, expect: 'e4', hyps: ['e4'] },
      { set: 'synthetic', text: 'd4', kind: 'move', fen: START, expect: 'd4', hyps: ['b4'] },
      { set: 'librispeech', text: 'hello world', hyps: ['hello word'] },
    ];
    const result = score(rows);
    expect(result.synthetic).toMatchObject({ n: 2, commandAccuracy: 0.5, wrongMove: 0.5 });
    expect(result.librispeech.commandAccuracy).toBeUndefined();
    expect(result.librispeech.wer).toBe(0.5);
  });
});
