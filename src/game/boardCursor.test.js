import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { describeSelection, describeSquare, startSquare, stepSquare } from './boardCursor.js';

describe('stepSquare', () => {
  it.each([
    ['e2', 'ArrowUp', 'w', 'e3'],
    ['e2', 'ArrowDown', 'w', 'e1'],
    ['e2', 'ArrowRight', 'w', 'f2'],
    ['e2', 'ArrowLeft', 'w', 'd2'],
    ['e7', 'ArrowUp', 'b', 'e6'],
    ['e7', 'ArrowRight', 'b', 'd7'],
    ['e4', 'Home', 'w', 'a4'],
    ['e4', 'End', 'w', 'h4'],
    ['e4', 'Home', 'b', 'h4'],
    ['e4', 'PageUp', 'w', 'e8'],
    ['e4', 'PageDown', 'b', 'e8'],
  ])('%s + %s as %s → %s', (from, key, color, to) => {
    expect(stepSquare(from, key, color)).toBe(to);
  });

  it('stops at the edge of the board', () => {
    expect(stepSquare('a8', 'ArrowUp', 'w')).toBe('a8');
    expect(stepSquare('a8', 'ArrowLeft', 'w')).toBe('a8');
    expect(stepSquare('h1', 'ArrowUp', 'b')).toBe('h1');
  });

  it('ignores other keys', () => {
    expect(stepSquare('e2', 'Enter', 'w')).toBeNull();
  });

  it('starts in front of the king', () => {
    expect(startSquare('w')).toBe('e2');
    expect(startSquare('b')).toBe('e7');
  });
});

describe('describeSquare', () => {
  const game = new Chess('rnbqkbnr/pppp1ppp/8/4p3/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2');

  it('names the piece and its owner', () => {
    expect(describeSquare(game, 'g1', 'w')).toBe('g1, your knight');
    expect(describeSquare(game, 'e5', 'w')).toBe('e5, Stockfish’s pawn');
    expect(describeSquare(game, 'e4', 'w')).toBe('e4, empty');
  });

  it('says where the selected piece can go', () => {
    const targets = game.moves({ square: 'd4', verbose: true });
    const state = { selected: 'd4', targets };
    expect(describeSquare(game, 'd4', 'w', state)).toBe('d4, your pawn, selected');
    expect(describeSquare(game, 'e5', 'w', state)).toBe('e5, Stockfish’s pawn, you can take it');
    expect(describeSquare(game, 'd5', 'w', state)).toBe('d5, empty, you can move here');
  });

  it('describes a selection', () => {
    const knight = game.get('g1');
    expect(describeSelection('g1', knight, game.moves({ square: 'g1', verbose: true }))).toBe(
      'Knight g1 selected. It can go to f3 or h3.',
    );
    expect(describeSelection('a1', game.get('a1'), [])).toBe('Rook a1 selected. It has no legal moves.');
  });

  it('lists a promotion square once, not once per piece', () => {
    const promo = new Chess('8/4P3/8/8/8/8/8/k6K w - - 0 1');
    expect(describeSelection('e7', promo.get('e7'), promo.moves({ square: 'e7', verbose: true }))).toBe(
      'Pawn e7 selected. It can go to e8.',
    );
  });
});
