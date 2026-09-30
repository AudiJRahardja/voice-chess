import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { capturedPieces, materialPoints } from './material.js';

describe('material', () => {
  it('counts the starting material', () => {
    expect(materialPoints(new Chess())).toEqual({ w: 39, b: 39 });
  });

  it('lists captures by the side that made them, most valuable first', () => {
    const game = new Chess();
    for (const san of ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qxa2', 'Rxa2']) game.move(san);
    expect(capturedPieces(game.history({ verbose: true }))).toEqual({ w: ['q', 'p'], b: ['p', 'p'] });
    expect(materialPoints(game)).toEqual({ w: 37, b: 29 });
  });
});
