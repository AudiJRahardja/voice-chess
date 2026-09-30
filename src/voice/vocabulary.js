/**
 * Word tables used by the parser. Each spoken form maps to a canonical token.
 * Speech recognisers regularly return homophones ("night" for "knight",
 * "for" for "four"), so every entry here is something a recogniser has been
 * observed to produce, or a plausible near-miss.
 */

export const PIECE_WORDS = {
  p: ['pawn', 'pawns', 'porn', 'pond', 'paun', 'prawn', 'pon', 'pawned'],
  n: ['knight', 'knights', 'night', 'nights', 'nite', 'horse', 'kn'],
  b: ['bishop', 'bishops', 'bishup', 'bishopp'],
  r: ['rook', 'rooks', 'rock', 'rocks', 'ruck', 'brook', 'rooke', 'root'],
  q: ['queen', 'queens', 'quinn', 'queue'],
  k: ['king', 'kings', 'kink'],
};

export const CAPTURE_WORDS = ['takes', 'take', 'taking', 'took', 'captures', 'capture', 'capturing', 'x', 'tax', 'tacks', 'tak'];
export const TO_WORDS = ['to', 'too', 'towards', 'into', 'onto'];
export const FROM_WORDS = ['from'];
export const CASTLE_WORDS = ['castle', 'castles', 'castling', 'castled', 'cassel', 'castel'];
export const PROMOTE_WORDS = ['promote', 'promotes', 'promoted', 'promotion', 'promoting', 'equals', 'equal', 'becomes', 'become'];
export const KINGSIDE_WORDS = ['kingside', 'short'];
export const QUEENSIDE_WORDS = ['queenside', 'long'];

/**
 * File letters. `always` forms are safe to read as a file anywhere; `ifRankFollows`
 * forms are ordinary English words ("a", "see", "if") that only count as a
 * file when immediately followed by something that can be a rank.
 * `ifNumberFollows` forms are even more common words ("the", "have") that
 * need an unmistakable rank after them — "the four" is d4, but "have to" and
 * "the two" are plain English, never h2 or d2.
 */
export const FILE_WORDS = {
  a: { always: ['alpha', 'alfa'], ifRankFollows: ['a', 'ay', 'eh'], ifNumberFollows: [] },
  b: { always: ['b', 'bee', 'bravo'], ifRankFollows: ['be', 'bea'], ifNumberFollows: [] },
  c: { always: ['c', 'cee', 'charlie'], ifRankFollows: ['see', 'sea', 'si'], ifNumberFollows: [] },
  d: { always: ['d', 'dee', 'delta'], ifRankFollows: ['di'], ifNumberFollows: ['the'] },
  e: { always: ['e', 'ee', 'echo'], ifRankFollows: ['he'], ifNumberFollows: ['eat'] },
  f: { always: ['f', 'ef', 'eff', 'foxtrot'], ifRankFollows: ['if', 'of'], ifNumberFollows: [] },
  g: { always: ['g', 'gee', 'golf', 'jee'], ifRankFollows: ['ji', 'gi'], ifNumberFollows: [] },
  h: { always: ['h', 'aitch', 'hotel'], ifRankFollows: ['age', 'each', 'edge'], ifNumberFollows: ['have', 'half'] },
};

/**
 * Rank digits. `ifFileBefore` forms are words that are much more often
 * something else ("to", "for", "won") and only count as a rank straight after
 * a file letter — this is what lets "e to e four" parse as e2-e4 while
 * "knight to f3" keeps "to" as a preposition.
 */
export const RANK_WORDS = {
  1: { always: ['1', 'one'], ifFileBefore: ['won', 'juan'] },
  2: { always: ['2', 'two'], ifFileBefore: ['to', 'too'] },
  3: { always: ['3', 'three'], ifFileBefore: ['free', 'tree', 'thee'] },
  4: { always: ['4', 'four'], ifFileBefore: ['for', 'fore', 'far'] },
  5: { always: ['5', 'five'], ifFileBefore: ['fife', 'hive'] },
  6: { always: ['6', 'six'], ifFileBefore: ['sicks', 'sics', 'sex'] },
  7: { always: ['7', 'seven'], ifFileBefore: [] },
  8: { always: ['8', 'eight'], ifFileBefore: ['ate', 'hate'] },
};

/** Multi-word phrases rewritten before tokenising. */
export const PHRASES = [
  [/\bkings?'?s? side\b/g, 'kingside'],
  [/\bqueens?'?s? side\b/g, 'queenside'],
  [/\ben passant\b/g, ''],
  [/\bcheck ?mate\b/g, ''],
  // "the one on f3" when answering "which knight?" — "one" is not rank 1 here.
  [/\b(the|that|this) one\b/g, ''],
];
