import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { interpretAlternatives } from './interpret.js';

const position = (sans = []) => {
  const game = new Chess();
  for (const san of sans) game.move(san);
  return game;
};

describe('interpretAlternatives', () => {
  it('uses the top alternative when it matches', () => {
    const result = interpretAlternatives(['knight f3', 'night f3'], position());
    expect(result.status).toBe('matched');
    expect(result.move.san).toBe('Nf3');
    expect(result.alternativeIndex).toBe(0);
  });

  it('rescues a misheard top guess with a runner-up', () => {
    const result = interpretAlternatives(['Knight at 3', 'knight f3'], position());
    expect(result.move.san).toBe('Nf3');
    expect(result.heard).toBe('knight f3');
    expect(result.alternativeIndex).toBe(1);
  });

  it('prefers an exact match over a fuzzy one, whatever the order', () => {
    const result = interpretAlternatives(['knight c4', 'knight c3'], position());
    expect(result.move.san).toBe('Nc3');
    expect(result.fuzzy).toBe(false);
    expect(result.alternativeIndex).toBe(1);
  });

  it('prefers asking over a fuzzy guess', () => {
    const game = position(['d4', 'd5', 'Nf3', 'Nf6']);
    const result = interpretAlternatives(['knight c4', 'knight d2'], game);
    expect(result.status).toBe('ambiguous');
  });

  it('reports failures in terms of the top alternative', () => {
    const result = interpretAlternatives(['banana', 'bishop c4'], position());
    expect(result.status).toBe('unrecognized');
    expect(result.heard).toBe('banana');
  });

  it('ignores blank alternatives', () => {
    const result = interpretAlternatives(['  ', 'e4'], position());
    expect(result.move.san).toBe('e4');
    expect(result.heard).toBe('e4');
  });

  it('returns unrecognized for no input', () => {
    expect(interpretAlternatives([], position()).status).toBe('unrecognized');
  });

  it('answers a pending question from any alternative', () => {
    const game = position(['d4', 'd5', 'Nf3', 'Nf6']);
    const pendingOptions = game.moves({ verbose: true }).filter((m) => m.to === 'd2' && m.piece === 'n');
    const result = interpretAlternatives(['the one on bee won', 'the one on b1'], game, { pendingOptions });
    expect(result.status).toBe('matched');
    expect(result.move.from).toBe('b1');
  });
});
