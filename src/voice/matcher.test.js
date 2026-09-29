import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { interpretTranscript } from './interpret.js';
import { matchMove, resolveAmbiguity } from './matcher.js';
import { parseTranscript } from './parser.js';

/** A game after the given SAN moves, or from a FEN. */
const position = (setup = []) => {
  if (typeof setup === 'string') return new Chess(setup);
  const game = new Chess();
  for (const san of setup) game.move(san);
  return game;
};

const match = (text, game) => matchMove(parseTranscript(text), game);
const sanOf = (result) => (result.status === 'matched' ? result.move.san : result.status);

const CASTLING_FEN = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
const PROMOTION_FEN = '8/4P3/8/8/8/8/8/k3K3 w - - 0 1';
const PROMOTION_CAPTURE_FEN = '3rk3/4P3/8/8/8/8/8/4K3 w - - 0 1';

describe('matchMove — standard algebraic moves', () => {
  it.each([
    ['e4', 'e4'],
    ['Nf3', 'Nf3'],
    ['d2d4', 'd4'],
    ['Nc3', 'Nc3'],
  ])('%s from the starting position → %s', (text, san) => {
    expect(sanOf(match(text, position()))).toBe(san);
  });

  it('matches a pawn capture written in SAN', () => {
    expect(sanOf(match('exd5', position(['e4', 'd5'])))).toBe('exd5');
  });

  it('matches SAN with origin disambiguation', () => {
    expect(sanOf(match('Nbd2', position(['d4', 'd5', 'Nf3', 'Nf6'])))).toBe('Nbd2');
  });

  it('prefers the pawn for a bare destination, as SAN does', () => {
    // Both the f-pawn and the g1 knight can reach f3.
    expect(sanOf(match('f3', position()))).toBe('f3');
  });
});

describe('matchMove — "X to Y" phrasing', () => {
  it.each([
    ['e2 to e4', 'e4'],
    ['e two to e four', 'e4'],
    ['knight to f3', 'Nf3'],
    ['knight from g1 to f3', 'Nf3'],
    ['g1 to f3', 'Nf3'],
    ['pawn to d4', 'd4'],
  ])('%s → %s', (text, san) => {
    expect(sanOf(match(text, position()))).toBe(san);
  });

  it('matches "king to g1" as castling', () => {
    expect(sanOf(match('king to g1', position(CASTLING_FEN)))).toBe('O-O');
  });
});

describe('matchMove — "piece takes piece" phrasing', () => {
  // 1.e4 d5 2.Nc3 Nf6 3.Bb5+ c6: several white captures available.
  const game = () => position(['e4', 'd5', 'Nc3', 'Nf6', 'Bb5+', 'c6']);

  it('matches by moving piece and captured piece', () => {
    expect(sanOf(match('bishop takes pawn', game()))).toBe('Bxc6+');
  });

  it('matches "pawn takes pawn"', () => {
    expect(sanOf(match('pawn takes pawn', game()))).toBe('exd5');
  });

  it('matches "knight takes" when only the knight can capture on that square', () => {
    expect(sanOf(match('knight takes d5', game()))).toBe('Nxd5');
  });

  it('asks which piece when several can make the named capture', () => {
    const result = match('takes d5', game());
    expect(result.status).toBe('ambiguous');
    expect(result.options.map((m) => m.san).sort()).toEqual(['Nxd5', 'exd5']);
  });

  it('matches en passant', () => {
    const ep = position(['e4', 'a6', 'e5', 'd5']);
    expect(sanOf(match('e takes d6', ep))).toBe('exd6');
    expect(sanOf(match('pawn takes pawn', ep))).toBe('exd6');
  });
});

describe('matchMove — castling and promotion', () => {
  it.each([
    ['castle kingside', 'O-O'],
    ['castles short', 'O-O'],
    ['O-O-O', 'O-O-O'],
    ['castle queen side', 'O-O-O'],
  ])('%s → %s', (text, san) => {
    expect(sanOf(match(text, position(CASTLING_FEN)))).toBe(san);
  });

  it('asks which side when both castles are legal and none was named', () => {
    const result = match('castle', position(CASTLING_FEN));
    expect(result.status).toBe('ambiguous');
    expect(result.options).toHaveLength(2);
  });

  it('defaults a promotion to a queen', () => {
    expect(sanOf(match('e8', position(PROMOTION_FEN)))).toBe('e8=Q');
  });

  it.each([
    ['e8 knight', 'e8=N'],
    ['pawn to e8 rook', 'e8=R'],
    ['e7 e8 promote to bishop', 'e8=B'],
  ])('%s → %s', (text, san) => {
    expect(sanOf(match(text, position(PROMOTION_FEN)))).toBe(san);
  });

  it('handles a capture-promotion', () => {
    expect(sanOf(match('pawn takes rook', position(PROMOTION_CAPTURE_FEN)))).toBe('exd8=Q+');
  });
});

describe('matchMove — ambiguous input', () => {
  // Both knights (b1, f3) can go to d2.
  const game = () => position(['d4', 'd5', 'Nf3', 'Nf6']);

  it('returns a disambiguation request instead of guessing', () => {
    const result = match('knight d2', game());
    expect(result.status).toBe('ambiguous');
    expect(result.options.map((m) => m.san).sort()).toEqual(['Nbd2', 'Nfd2']);
  });

  it('is ambiguous for a bare piece with several moves', () => {
    expect(match('knight', position()).status).toBe('ambiguous');
  });

  it('matches a bare piece that has only one legal move', () => {
    // After 1.e4 e5 the king's only move is Ke2.
    expect(sanOf(match('king', position(['e4', 'e5'])))).toBe('Ke2');
  });

  describe('resolveAmbiguity — follow-up answers', () => {
    const options = () => match('knight d2', game()).options;
    const resolve = (text) => sanOf(resolveAmbiguity(parseTranscript(text), options(), text));

    it.each([
      ['b1', 'Nbd2'],
      ['the one on f3', 'Nfd2'],
      ['from b1', 'Nbd2'],
      ['knight b', 'Nbd2'],
      ['f', 'Nfd2'],
    ])('%s → %s', (text, san) => {
      expect(resolve(text)).toBe(san);
    });

    it('accepts ordinals', () => {
      const [first, second] = options();
      expect(resolve('the first one')).toBe(first.san);
      expect(resolve('second')).toBe(second.san);
      expect(resolve('last')).toBe(second.san);
    });

    it('falls back to a fresh move via interpretTranscript when the answer is a different move', () => {
      const result = interpretTranscript('e3', game(), { pendingOptions: options() });
      expect(sanOf(result)).toBe('e3');
    });
  });
});

describe('matchMove — illegal moves', () => {
  it.each([
    ['e5', 'pawn cannot reach e5 from the start'],
    ['e2 e5', 'pawn cannot move three squares'],
    ['queen h5', 'queen is blocked in'],
    ['castle', 'castling is not yet possible'],
    ['castle queenside', 'castling is not yet possible'],
    ['king e2', 'square is occupied'],
    ['rook takes pawn', 'no rook capture exists'],
    ['e8', 'no piece can reach e8'],
  ])('%s is illegal (%s)', (text) => {
    expect(match(text, position()).status).toBe('illegal');
  });

  it('rejects a promotion to an invalid piece', () => {
    expect(match('e8 king', position(PROMOTION_FEN)).status).toBe('illegal');
  });

  it('returns nothing for text that is not a move', () => {
    expect(match('hello there', position()).status).toBe('unrecognized');
  });
});

describe('matchMove — misheard and sound-alike words', () => {
  it.each([
    ['pawn before', 'b4'],
    ['before', 'b4'],
    ['e to e four', 'e4'],
    ['e too e for', 'e4'],
    ['night to f three', 'Nf3'],
    ['nite f3', 'Nf3'],
    ['see four', 'c4'],
    ['echo four', 'e4'],
    ['horse see three', 'Nc3'],
    ['d for', 'd4'],
  ])('%s → %s', (text, san) => {
    expect(sanOf(match(text, position()))).toBe(san);
  });

  it('recovers from a single misheard rank with a fuzzy match', () => {
    // Knights can't reach c4, but c3 is one detail away.
    const result = match('knight c4', position());
    expect(result).toMatchObject({ status: 'matched', fuzzy: true });
    expect(result.move.san).toBe('Nc3');
  });

  it('never forgives a wrong piece name', () => {
    // No bishop can reach c4; the pawn can, but piece names are reliable, so don't guess.
    expect(match('bishop c4', position()).status).toBe('illegal');
  });

  it('does not guess when two fuzzy matches are equally close', () => {
    // e2-e3 and e2-e4 are both one detail away from e2-e5.
    expect(match('e2 e5', position()).status).toBe('illegal');
  });

  it('flags exact matches as not fuzzy', () => {
    expect(match('knight f3', position())).toMatchObject({ status: 'matched', fuzzy: false });
  });
});
