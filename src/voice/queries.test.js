import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { answerQuery, describeBoard, parseQuery } from './queries.js';

const position = (sans = [], fen) => {
  const game = new Chess(fen);
  for (const san of sans) game.move(san);
  return game;
};
const ask = (text, game = position(), playerColor = 'w') => answerQuery(parseQuery(text), game, { playerColor });

describe('parseQuery — recognising questions', () => {
  it.each([
    ['help', 'help'],
    ['What can I say?', 'help'],
    ['repeat that', 'repeat'],
    ['say that again', 'repeat'],
    ['take back', 'undo'],
    ['takeback', 'undo'],
    ['undo', 'undo'],
    ['new game', 'new-game'],
    ['start over', 'new-game'],
    ['what was the last move', 'last-move'],
    ['What did you play?', 'last-move'],
    ['whose turn is it', 'turn'],
    ['am I in check', 'turn'],
    ['material', 'material'],
    ['who’s winning', 'material'],
    ['describe the board', 'board'],
    ['read me the position', 'board'],
    ['where can my knight go', 'moves'],
    ['what are my legal moves for the bishop', 'moves'],
    ['where is my queen', 'where'],
    ['where’s the black king', 'where'],
    ['what’s on e4', 'square'],
    ['what is on e four', 'square'],
  ])('%s → %s', (text, type) => {
    expect(parseQuery(text)?.type).toBe(type);
  });

  it.each(['knight f3', 'e4', 'castle kingside', 'bishop takes pawn', 'yes', 'no', ''])(
    'leaves moves and answers alone: %s',
    (text) => {
      expect(parseQuery(text)).toBeNull();
    },
  );

  it('reads the piece, square and side, homophones included', () => {
    expect(parseQuery('where are my nights')).toMatchObject({ piece: 'n', side: 'mine' });
    expect(parseQuery('where is the white queen')).toMatchObject({ piece: 'q', side: 'w' });
    expect(parseQuery('where are your rooks')).toMatchObject({ piece: 'r', side: 'theirs' });
    expect(parseQuery('what’s on e four')).toMatchObject({ square: 'e4' });
    expect(parseQuery('where can the knight on g one go')).toMatchObject({ piece: 'n', square: 'g1' });
  });

  it('tells a question about Stockfish’s move from a general one', () => {
    expect(parseQuery('what did you play')).toEqual({ type: 'last-move', whose: 'engine' });
    expect(parseQuery('what was the last move')).toEqual({ type: 'last-move', whose: 'any' });
  });
});

describe('answerQuery', () => {
  it('finds pieces', () => {
    expect(ask('where is my queen')).toBe('Your queen is on d1.');
    expect(ask('where are my knights')).toBe('Your knights are on b1 and g1.');
    expect(ask('where are your bishops')).toBe('Stockfish’s bishops are on c8 and f8.');
    expect(ask('where are the kings')).toBe('Your king is on e1. Stockfish’s king is on e8.');
  });

  it('answers from Black’s point of view too', () => {
    expect(ask('where is my queen', position(), 'b')).toBe('Your queen is on d8.');
  });

  it('says when a piece is gone', () => {
    expect(ask('where are my knights', position([], '4k3/8/8/8/8/8/8/1N2K3 w - - 0 1'))).toBe('Your knight is on b1.');
    expect(ask('where are my queens', position([], '4k3/8/8/8/8/8/8/4K3 w - - 0 1'))).toBe('Your queens: none left.');
  });

  it('reads a square', () => {
    const game = position(['e4', 'Nf6']);
    expect(ask('what’s on e four', game)).toBe('Your pawn is on e4.');
    expect(ask('what is on f6', game)).toBe('Stockfish’s knight is on f6.');
    expect(ask('what’s on e5', game)).toBe('e5 is empty.');
  });

  it('lists legal moves for a piece or a square', () => {
    expect(ask('where can my knights go')).toBe('Knight b1 can go to a3 or c3. Knight g1 can go to f3 or h3.');
    expect(ask('where can the piece on e2 go')).toBe('Pawn e2 can go to e3 or e4.');
    expect(ask('where can my bishop go')).toBe('None of your bishops can move.');
    expect(ask('where can the piece on e7 go')).toBe('You don’t have a piece on e7.');
  });

  it('mentions captures among legal moves', () => {
    expect(ask('where can the pawn on e4 go', position(['e4', 'd5']))).toBe(
      'Pawn e4 can go to e5 or d5, taking a pawn.',
    );
  });

  it('won’t list moves on Stockfish’s turn', () => {
    expect(ask('where can my knight go', position(['e4']))).toBe('It’s Stockfish’s turn right now.');
  });

  it('tells the last move', () => {
    const game = position(['e4', 'Nf6']);
    expect(ask('what did you play', game)).toBe('Stockfish’s last move was knight g8 to f6.');
    expect(ask('last move', position(['e4']))).toBe('Your last move was pawn e2 to e4.');
    expect(ask('last move')).toBe('No moves have been played yet.');
  });

  it('whose turn', () => {
    expect(ask('whose turn is it')).toBe('It’s your turn.');
    expect(ask('whose turn is it', position(['e4']))).toBe('It’s Stockfish’s turn.');
    expect(ask('am i in check', position([], '4k3/8/8/8/8/8/8/r3K3 w - - 0 1'))).toBe(
      'It’s your turn, and you’re in check.',
    );
  });

  it('counts material', () => {
    expect(ask('material')).toBe('You have 39 points of material, Stockfish has 39. Material is equal.');
    expect(ask('who’s winning', position(['e4', 'd5', 'exd5']))).toBe(
      'You have 39 points of material, Stockfish has 38. You’re ahead by 1 point.',
    );
  });

  it('describes the board', () => {
    const game = position([], '4k3/8/8/8/8/8/3PP3/R3K2R w KQ - 0 1');
    expect(describeBoard(game, 'w')).toBe(
      'Your pieces: king e1; rooks a1 and h1; pawns d2 and e2. Stockfish’s pieces: king e8.',
    );
  });

  it('has help', () => {
    expect(ask('help')).toMatch(/Say a move/);
  });
});
