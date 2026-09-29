/**
 * Accuracy benchmark: transcripts as a speech recogniser might return them,
 * each paired with the move a human listener would understand.
 *
 * `setup` is a list of SAN moves from the starting position.
 * `expect` is the SAN of the intended move, or 'ambiguous' when a good
 * listener should ask "which one?", or 'illegal' when no legal move fits.
 *
 * Run with `npm run accuracy`. This is intentionally NOT part of the unit
 * test suite: it measures how often we're right, including phrasings the
 * parser was not specifically tuned for, rather than asserting 100%.
 */

const START = [];
const OPEN_GAME = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'];
const QGD = ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7'];
const TENSION = ['e4', 'd5', 'Nc3', 'Nf6', 'Bb5+', 'c6'];
const KNIGHTS_TO_D2 = ['d4', 'd5', 'Nf3', 'Nf6'];
const CASTLE_READY = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'd3', 'd6'];
const EN_PASSANT = ['e4', 'a6', 'e5', 'd5'];

export const PHRASINGS = [
  // --- Standard algebraic, typed or read out ---------------------------
  { setup: START, say: 'e4', expect: 'e4' },
  { setup: START, say: 'd4', expect: 'd4' },
  { setup: START, say: 'Nf3', expect: 'Nf3' },
  { setup: START, say: 'c4', expect: 'c4' },
  { setup: OPEN_GAME, say: 'O-O', expect: 'O-O' },
  { setup: TENSION, say: 'exd5', expect: 'exd5' },
  { setup: TENSION, say: 'Bxc6+', expect: 'Bxc6+' },
  { setup: KNIGHTS_TO_D2, say: 'Nbd2', expect: 'Nbd2' },

  // --- Spoken coordinates ----------------------------------------------
  { setup: START, say: 'e2 to e4', expect: 'e4' },
  { setup: START, say: 'e two to e four', expect: 'e4' },
  { setup: START, say: 'e 2 e 4', expect: 'e4' },
  { setup: START, say: 'g1 to f3', expect: 'Nf3' },
  { setup: START, say: 'from d2 to d4', expect: 'd4' },
  { setup: START, say: 'E4', expect: 'e4' },
  { setup: START, say: 'e4.', expect: 'e4' },

  // --- Piece + square ---------------------------------------------------
  { setup: START, say: 'knight to f3', expect: 'Nf3' },
  { setup: START, say: 'Knight f3', expect: 'Nf3' },
  { setup: START, say: 'knight c3', expect: 'Nc3' },
  { setup: START, say: 'pawn to e4', expect: 'e4' },
  { setup: START, say: 'move my pawn to d4', expect: 'd4' },
  { setup: START, say: 'I want to play knight f3', expect: 'Nf3' },
  { setup: OPEN_GAME, say: 'bishop to b5', expect: 'Bb5' },
  { setup: OPEN_GAME, say: 'queen e2', expect: 'Qe2' },
  { setup: OPEN_GAME, say: 'pawn c3', expect: 'c3' },
  { setup: QGD, say: 'pawn e3', expect: 'e3' },
  { setup: QGD, say: 'rook c1', expect: 'Rc1' },
  { setup: QGD, say: 'knight f3', expect: 'Nf3' },

  // --- Captures -----------------------------------------------------------
  { setup: TENSION, say: 'pawn takes pawn', expect: 'exd5' },
  { setup: TENSION, say: 'e takes d5', expect: 'exd5' },
  { setup: TENSION, say: 'bishop takes pawn', expect: 'Bxc6+' },
  { setup: TENSION, say: 'bishop takes c6', expect: 'Bxc6+' },
  { setup: TENSION, say: 'knight takes pawn', expect: 'Nxd5' },
  { setup: TENSION, say: 'knight takes d5', expect: 'Nxd5' },
  { setup: TENSION, say: 'takes on d5', expect: 'ambiguous' },
  { setup: QGD, say: 'bishop takes knight', expect: 'Bxf6' },
  { setup: QGD, say: 'pawn takes pawn', expect: 'cxd5' },
  { setup: QGD, say: 'c takes d5', expect: 'cxd5' },
  { setup: EN_PASSANT, say: 'e takes d6', expect: 'exd6' },
  { setup: EN_PASSANT, say: 'pawn takes pawn en passant', expect: 'exd6' },

  // --- Castling -----------------------------------------------------------
  { setup: CASTLE_READY, say: 'castle', expect: 'O-O' },
  { setup: CASTLE_READY, say: 'castle kingside', expect: 'O-O' },
  { setup: CASTLE_READY, say: 'castle king side', expect: 'O-O' },
  { setup: CASTLE_READY, say: 'castles short', expect: 'O-O' },
  { setup: CASTLE_READY, say: 'king to g1', expect: 'O-O' },
  { setup: CASTLE_READY, say: 'short castle', expect: 'O-O' },
  { setup: START, say: 'castle', expect: 'illegal' },

  // --- Sound-alikes and misrecognitions -----------------------------------
  { setup: START, say: 'before', expect: 'b4' },
  { setup: START, say: 'pawn before', expect: 'b4' },
  { setup: START, say: 'be four', expect: 'b4' },
  { setup: START, say: 'e to e four', expect: 'e4' },
  { setup: START, say: 'e for', expect: 'e4' },
  { setup: START, say: 'd for', expect: 'd4' },
  { setup: START, say: 'see four', expect: 'c4' },
  { setup: START, say: 'sea for', expect: 'c4' },
  { setup: START, say: 'night f3', expect: 'Nf3' },
  { setup: START, say: 'night to have three', expect: 'Nh3' },
  { setup: START, say: 'knights e3', expect: 'illegal' },
  { setup: START, say: 'horse to see three', expect: 'Nc3' },
  { setup: START, say: 'echo four', expect: 'e4' },
  { setup: START, say: 'if four', expect: 'f4' },
  { setup: START, say: 'f4', expect: 'f4' },
  { setup: START, say: 'gee four', expect: 'g4' },
  { setup: START, say: 'age three', expect: 'h3' },
  { setup: START, say: 'eat four', expect: 'e4' },
  { setup: START, say: 'he four', expect: 'e4' },
  { setup: START, say: 'dee four', expect: 'd4' },
  { setup: START, say: 'the four', expect: 'd4' },
  { setup: START, say: 'knight half three', expect: 'Nh3' },
  { setup: OPEN_GAME, say: 'castle king side please', expect: 'O-O' },
  { setup: OPEN_GAME, say: 'rock f1', expect: 'Rf1' },
  { setup: QGD, say: 'bishop tax knight', expect: 'Bxf6' },
  { setup: QGD, say: 'porn e3', expect: 'e3' },
  { setup: QGD, say: 'queen see two', expect: 'Qc2' },
  { setup: QGD, say: 'queen be three', expect: 'Qb3' },

  // --- Misheard rank, recovered by fuzzy matching (confirmed before playing) --
  { setup: START, say: 'knight c4', expect: 'Nc3' },
  { setup: START, say: 'knight to f4', expect: 'Nf3' },

  // --- Should ask, not guess ----------------------------------------------
  { setup: KNIGHTS_TO_D2, say: 'knight d2', expect: 'ambiguous' },
  { setup: KNIGHTS_TO_D2, say: 'knight to d2', expect: 'ambiguous' },
  { setup: START, say: 'knight', expect: 'ambiguous' },
  { setup: START, say: 'pawn', expect: 'ambiguous' },

  // --- Should refuse --------------------------------------------------------
  { setup: START, say: 'e5', expect: 'illegal' },
  { setup: START, say: 'queen h5', expect: 'illegal' },
  { setup: START, say: 'e2 e5', expect: 'illegal' },
  { setup: START, say: 'bishop c4', expect: 'illegal' },
];
