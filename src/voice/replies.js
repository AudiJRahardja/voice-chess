/**
 * replies.js — recognises the short spoken replies that aren't moves: "yes",
 * "no", and the hands-free wake phrase ("make move").
 */

const words = (text) =>
  String(text ?? '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** Phrases (as word lists) that mean yes / no when the app has just asked "Play this move?". */
const YES = ['yes', 'yeah', 'yep', 'yup', 'yea', 'yah', 'correct', 'confirm', 'confirmed', 'sure', 'ok', 'okay',
  'affirmative', 'right', 'exactly', 'do it', 'play it', 'go ahead', 'thats it', 'thats right'].map(words);
const NO = ['no', 'nope', 'nah', 'know', 'cancel', 'wrong', 'incorrect', 'negative', 'not', 'dont', 'stop', 'undo',
  'never mind', 'nevermind'].map(words);

const startsAt = (list, phrase, at) => phrase.every((word, j) => list[at + j] === word);
const containsAny = (list, phrases) => list.some((_, i) => phrases.some((phrase) => startsAt(list, phrase, i)));

/**
 * Reads a reply to a yes/no question.
 *
 * "no" may be followed by a correction ("no, knight d2"); the words after
 * the leading no-words are returned as `rest`. Mixed replies ("yes… no")
 * are treated as unclear rather than guessed.
 *
 * @param {string} text
 * @returns {{ answer: 'yes' } | { answer: 'no', rest: string } | null}
 */
export function parseYesNo(text) {
  const list = words(text);
  if (!list.length) return null;
  const yes = containsAny(list, YES);
  const no = containsAny(list, NO);
  if (yes && !no) return { answer: 'yes' };
  if (no && !yes) {
    let start = 0;
    for (let phrase; (phrase = NO.find((p) => startsAt(list, p, start))); ) start += phrase.length;
    return { answer: 'no', rest: list.slice(start).join(' ') };
  }
  return null;
}

/**
 * What to say to wake hands-free mode. Ordinary words that rarely come up
 * together by accident, and that recognisers transcribe reliably. "Make
 * move" suits moves; "hey chess" reads more naturally before a question.
 */
export const WAKE_PHRASES = [
  'make move',
  'make a move',
  'make the move',
  'make my move',
  'make moves',
  'hey chess',
  'okay chess',
  'ok chess',
].map(words);
const LONGEST_FIRST = [...WAKE_PHRASES].sort((a, b) => b.length - a.length);

/**
 * Looks for the wake phrase anywhere in an utterance (recognisers often glue
 * earlier chatter onto it). Returns whatever was said after it — possibly a
 * whole move, as in "make move knight f3" — or null if it wasn't said.
 *
 * @param {string} text
 * @returns {{ rest: string } | null}
 */
export function findWakePhrase(text) {
  const list = words(text);
  for (let i = 0; i < list.length; i++) {
    // Longest phrase first, so "make a move" isn't read as "make" + "a move".
    const phrase = LONGEST_FIRST.find((p) => startsAt(list, p, i));
    if (phrase) return { rest: list.slice(i + phrase.length).join(' ') };
  }
  return null;
}
