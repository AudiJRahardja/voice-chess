import { describe, expect, it } from 'vitest';
import { parseTranscript } from './parser.js';

/** Compare only the fields a test cares about. */
const parsed = (text) => parseTranscript(text);
const squares = (c) => ({
  from: c.fromFile || c.fromRank ? `${c.fromFile ?? '?'}${c.fromRank ?? '?'}` : null,
  to: c.toFile || c.toRank ? `${c.toFile ?? '?'}${c.toRank ?? '?'}` : null,
});

describe('parseTranscript — standard algebraic notation', () => {
  it.each([
    ['e4', { piece: null, to: 'e4', from: null }],
    ['Nf3', { piece: 'n', to: 'f3', from: null }],
    ['Bb5', { piece: 'b', to: 'b5', from: null }],
    ['Nbd2', { piece: 'n', to: 'd2', from: 'b?' }],
    ['R1e2', { piece: 'r', to: 'e2', from: '?1' }],
    ['Qh4xe1', { piece: 'q', to: 'e1', from: 'h4' }],
    ['nf3', { piece: 'n', to: 'f3', from: null }],
  ])('%s', (text, expected) => {
    const c = parsed(text);
    expect(c.piece).toBe(expected.piece);
    expect(squares(c)).toEqual({ from: expected.from, to: expected.to });
  });

  it('reads captures, with the pawn file as origin', () => {
    const c = parsed('exd5');
    expect(c).toMatchObject({ piece: null, capture: true, fromFile: 'e', toFile: 'd', toRank: '5' });
  });

  it('treats a lowercase b as the b-file, not a bishop (as in SAN)', () => {
    expect(parsed('bxc3')).toMatchObject({ piece: null, fromFile: 'b', capture: true, toFile: 'c' });
    expect(parsed('Bxc3')).toMatchObject({ piece: 'b', fromFile: null, capture: true });
  });

  it('does not mistake a capitalised square at the start of a sentence for a bishop move', () => {
    expect(parsed('B4')).toMatchObject({ piece: null, toFile: 'b', toRank: '4' });
  });

  it('reads promotions', () => {
    expect(parsed('e8=Q')).toMatchObject({ toFile: 'e', toRank: '8', promotion: 'q' });
    expect(parsed('exf8=N+')).toMatchObject({ fromFile: 'e', capture: true, promotion: 'n' });
  });

  it('reads UCI coordinate notation', () => {
    expect(squares(parsed('e2e4'))).toEqual({ from: 'e2', to: 'e4' });
    expect(parsed('e7e8q')).toMatchObject({ promotion: 'q' });
  });

  it.each([
    ['O-O', 'k'],
    ['0-0', 'k'],
    ['O-O-O', 'q'],
    ['o-o-o', 'q'],
  ])('reads castling notation %s', (text, side) => {
    expect(parsed(text).castle).toBe(side);
  });
});

describe('parseTranscript — "X to Y" phrasing', () => {
  it.each([
    ['e2 to e4', 'e2', 'e4'],
    ['e2 e4', 'e2', 'e4'],
    ['from e2 to e4', 'e2', 'e4'],
    ['e 2 to e 4', 'e2', 'e4'],
    ['g1 f3', 'g1', 'f3'],
  ])('%s', (text, from, to) => {
    expect(squares(parsed(text))).toEqual({ from, to });
  });

  it('reads a piece with a destination', () => {
    const c = parsed('knight to f3');
    expect(c.piece).toBe('n');
    expect(squares(c)).toEqual({ from: null, to: 'f3' });
  });

  it('reads a piece with explicit origin and destination', () => {
    const c = parsed('knight from g1 to f3');
    expect(c.piece).toBe('n');
    expect(squares(c)).toEqual({ from: 'g1', to: 'f3' });
  });

  it('reads a disambiguating file before the destination', () => {
    expect(squares(parsed('knight b d2'))).toEqual({ from: 'b?', to: 'd2' });
  });

  it('reads a partial destination', () => {
    expect(parsed('rook to e')).toMatchObject({ piece: 'r', toFile: 'e', toRank: null });
  });

  it('ignores a leading "to" that is plain English', () => {
    const c = parsed('I want to play knight f3');
    expect(c).toMatchObject({ piece: 'n', promotion: null, toFile: 'f', toRank: '3' });
  });

  it('ignores filler words and punctuation', () => {
    const c = parsed('Um, please move my knight to f3.');
    expect(c.piece).toBe('n');
    expect(squares(c)).toEqual({ from: null, to: 'f3' });
  });
});

describe('parseTranscript — "piece takes piece" phrasing', () => {
  it('reads the moving and captured piece', () => {
    expect(parsed('rook takes pawn')).toMatchObject({ piece: 'r', capture: true, captured: 'p', toFile: null });
  });

  it('reads a captured piece and a square', () => {
    expect(parsed('bishop takes knight on f6')).toMatchObject({
      piece: 'b',
      captured: 'n',
      toFile: 'f',
      toRank: '6',
    });
  });

  it.each(['queen captures rook', 'queen x rook', 'queen takes the rook'])('%s', (text) => {
    expect(parsed(text)).toMatchObject({ piece: 'q', capture: true, captured: 'r' });
  });

  it('reads a pawn capture by file', () => {
    expect(parsed('e takes d5')).toMatchObject({ piece: null, fromFile: 'e', capture: true, toFile: 'd', toRank: '5' });
  });

  it('reads "takes" with only a destination', () => {
    expect(parsed('takes on e5')).toMatchObject({ piece: null, capture: true, toFile: 'e', toRank: '5' });
  });
});

describe('parseTranscript — castling and promotion words', () => {
  it.each([
    ['castle kingside', 'k'],
    ['castle king side', 'k'],
    ["castle king's side", 'k'],
    ['castles short', 'k'],
    ['queen side castle', 'q'],
    ['castle long', 'q'],
    ['o o', 'k'],
    ['oh oh oh', 'q'],
    ['castle', 'any'],
  ])('%s', (text, side) => {
    expect(parsed(text).castle).toBe(side);
  });

  it.each([
    ['pawn to e8 queen', 'q'],
    ['e8 promote to knight', 'n'],
    ['e7 e8 rook', 'r'],
    ['e8 equals bishop', 'b'],
  ])('%s', (text, promotion) => {
    expect(parsed(text)).toMatchObject({ toFile: 'e', toRank: '8', promotion });
  });

  it('keeps a queen move a queen move', () => {
    expect(parsed('queen e8')).toMatchObject({ piece: 'q', promotion: null });
  });
});

describe('parseTranscript — misheard and sound-alike words', () => {
  it.each([
    ['before', 'b4'],
    ['pawn before', 'b4'],
    ['be four', 'b4'],
    ['bee for', 'b4'],
    ['see three', 'c3'],
    ['d for', 'd4'],
    ['echo four', 'e4'],
    ['if four', 'f4'],
    ['gee five', 'g5'],
    ['age six', 'h6'],
    ['alpha three', 'a3'],
    ['e too', 'e2'],
    ['c free', 'c3'],
    ['d ate', 'd8'],
    ['gate', 'g8'],
    ['done', 'd1'],
  ])('%s → %s', (text, square) => {
    expect(squares(parsed(text)).to).toBe(square);
  });

  it('reads "to" as the digit two only straight after a file letter', () => {
    expect(squares(parsed('e to e four'))).toEqual({ from: 'e2', to: 'e4' });
    expect(squares(parsed('knight to f3'))).toEqual({ from: null, to: 'f3' });
  });

  it('reads "for" as four only after a file letter', () => {
    expect(squares(parsed('e for'))).toEqual({ from: null, to: 'e4' });
    expect(parsed('for')).toEqual({ type: 'unknown', transcript: 'for' });
  });

  it('only treats "a" as a file when a rank follows', () => {
    expect(parsed('rook takes a pawn')).toMatchObject({ piece: 'r', captured: 'p', fromFile: null, toFile: null });
    expect(squares(parsed('a four'))).toEqual({ from: null, to: 'a4' });
  });

  it.each([
    ['the four', 'd4'],
    ['eat four', 'e4'],
    ['knight to have three', 'h3'],
    ['knight half three', 'h3'],
  ])('reads the common word in "%s" as a file before a spoken number', (text, to) => {
    expect(squares(parsed(text)).to).toBe(to);
  });

  it.each([
    ['I have to play knight f3', 'f'],
    ['the two knights', null],
    ['take the one on f3', 'f'],
    ['eat for', null],
  ])('does not read a file letter into "%s"', (text, toFile) => {
    const c = parsed(text);
    expect(c.fromFile ?? null).toBe(null);
    expect(c.toFile ?? null).toBe(toFile);
  });

  it.each([
    ['night f3', 'n'],
    ['nite to f three', 'n'],
    ['horse f3', 'n'],
    ['rock to d1', 'r'],
    ['bishup c4', 'b'],
    ['porn e4', 'p'],
    ['queens h5', 'q'],
  ])('%s → piece %s', (text, piece) => {
    expect(parsed(text).piece).toBe(piece);
  });

  it('reads a misheard capture word', () => {
    expect(parsed('knight tax e5')).toMatchObject({ piece: 'n', capture: true });
  });
});

describe('parseTranscript — nothing move-like', () => {
  it.each(['', '   ', 'hello there', 'what is going on', 'um', null, undefined])('%j → unknown', (text) => {
    expect(parsed(text).type).toBe('unknown');
  });
});
