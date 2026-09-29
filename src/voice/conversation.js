/**
 * conversation.js — the rules of the spoken back-and-forth, as a pure function.
 *
 * Given what was heard and what the app is waiting for, decide what happens
 * next. The golden rule: nothing spoken is ever played until the player says
 * yes. Typed moves are exact, so they play at once unless the matcher had to
 * guess (a fuzzy match).
 *
 *   waiting for a move ──"knight f3"──► confirm "Knight g1 to f3?" ──"yes"──► play
 *        ▲    │                              │  "no" / "no, knight d2" (new proposal)
 *        │    └──"knight d2" (two fit)──► choose "b1 or f3?" ──"b1"──► confirm
 *        └────────────── "no" / "cancel" ◄──┘
 *
 * In hands-free mode the microphone is always on, so a move request must
 * start with the wake phrase ("make move knight f3", or "make move", pause,
 * "knight f3"). Answers to a question the app just asked need no wake phrase.
 */
import { interpretAlternatives } from './interpret.js';
import { findWakePhrase, parseYesNo } from './replies.js';

/**
 * @typedef {import('chess.js').Move} Move
 * @typedef {null
 *   | { kind: 'confirm', move: Move }
 *   | { kind: 'choose', options: Move[] }} Pending  what the app last asked
 * @typedef {{ type: 'ignored' }                           hands-free chatter without the wake phrase
 *   | { type: 'wake' }                                   wake phrase alone: now listening for a move
 *   | { type: 'play', move: Move }                       play it now
 *   | { type: 'confirm', move: Move, heard: string, fuzzy: boolean }  ask "Play this?"
 *   | { type: 'choose', options: Move[], heard: string } ask "Which one?"
 *   | { type: 'cancelled' }                              player said no
 *   | { type: 'unclear-answer', move: Move }             neither yes, no, nor a move
 *   | { type: 'illegal', heard: string }
 *   | { type: 'unrecognized', heard: string }} Outcome
 */

/**
 * @param {string[]} alternatives what was heard (recogniser guesses, most likely first) or typed
 * @param {import('chess.js').Chess} game
 * @param {{ pending?: Pending, source?: 'voice' | 'typed', needsWake?: boolean }} [context]
 *   needsWake: hands-free mode, not currently expecting an answer
 * @returns {Outcome}
 */
export function respond(alternatives, game, { pending = null, source = 'voice', needsWake = false } = {}) {
  let heard = alternatives.map((text) => String(text ?? '').trim()).filter(Boolean);

  if (needsWake && !pending) {
    const woken = heard.map(findWakePhrase).filter(Boolean);
    if (!woken.length) return { type: 'ignored' };
    heard = woken.map((w) => w.rest).filter(Boolean);
    if (!heard.length) return { type: 'wake' };
  }
  if (!heard.length) return { type: 'unrecognized', heard: '' };

  if (pending?.kind === 'confirm') {
    const reply = heard.map(parseYesNo).find(Boolean);
    if (reply?.answer === 'yes') return { type: 'play', move: pending.move };
    if (reply?.answer === 'no') {
      // "No, knight d2" — a correction in the same breath.
      const correction = reply.rest && propose([reply.rest], game, source, null);
      return correction && isProposal(correction) ? correction : { type: 'cancelled' };
    }
    // Not a yes or no, but maybe a different move altogether.
    const proposal = propose(heard, game, source, null);
    return isProposal(proposal) ? proposal : { type: 'unclear-answer', move: pending.move };
  }

  if (pending?.kind === 'choose' && heard.map(parseYesNo).find(Boolean)?.answer === 'no') {
    return { type: 'cancelled' };
  }

  return propose(heard, game, source, pending?.kind === 'choose' ? pending.options : null);
}

const isProposal = (outcome) => ['confirm', 'choose', 'play'].includes(outcome.type);

function propose(heard, game, source, pendingOptions) {
  const result = interpretAlternatives(heard, game, { pendingOptions });
  switch (result.status) {
    case 'matched':
      if (source === 'typed' && !result.fuzzy) return { type: 'play', move: result.move };
      return { type: 'confirm', move: result.move, heard: result.heard, fuzzy: result.fuzzy };
    case 'ambiguous':
      return { type: 'choose', options: result.options, heard: result.heard };
    case 'illegal':
      return { type: 'illegal', heard: result.heard };
    default:
      return { type: 'unrecognized', heard: result.heard };
  }
}
