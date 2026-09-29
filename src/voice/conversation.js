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
 * Questions ("where is my queen?") are answered at any point without
 * disturbing a pending question. Game commands ("take back", "new game")
 * are confirmed with a yes, just like moves.
 *
 * In hands-free mode the microphone is always on, so a request must start
 * with the wake phrase ("make move knight f3", or "make move", pause,
 * "knight f3"). Answers to a question the app just asked need no wake phrase.
 */
import { interpretAlternatives } from './interpret.js';
import { answerQuery, parseQuery } from './queries.js';
import { findWakePhrase, parseYesNo } from './replies.js';

/**
 * @typedef {import('chess.js').Move} Move
 * @typedef {'undo'|'new-game'} Action
 * @typedef {null
 *   | { kind: 'confirm', move: Move }
 *   | { kind: 'confirm', action: Action }
 *   | { kind: 'choose', options: Move[] }} Pending  what the app last asked
 * @typedef {{ type: 'ignored' }                           hands-free chatter without the wake phrase
 *   | { type: 'wake' }                                   wake phrase alone: now listening
 *   | { type: 'play', move: Move }                       play it now
 *   | { type: 'confirm', move: Move, heard: string, fuzzy: boolean }  ask "Play this?"
 *   | { type: 'choose', options: Move[], heard: string } ask "Which one?"
 *   | { type: 'confirm-action', action: Action }         ask "Take back your last move?"
 *   | { type: 'do', action: Action }                     perform it now
 *   | { type: 'answer', text: string }                   reply to a question
 *   | { type: 'repeat' }                                 say the last message again
 *   | { type: 'cancelled', action?: Action }             player said no
 *   | { type: 'unclear-answer', move?: Move, action?: Action }  neither yes, no, nor anything else
 *   | { type: 'illegal', heard: string }
 *   | { type: 'unrecognized', heard: string }} Outcome
 */

/**
 * @param {string[]} alternatives what was heard (recogniser guesses, most likely first) or typed
 * @param {import('chess.js').Chess} game
 * @param {{
 *   pending?: Pending,
 *   source?: 'voice' | 'typed',
 *   needsWake?: boolean,   hands-free mode, not currently expecting an answer
 *   playerColor?: 'w' | 'b',
 * }} [context]
 * @returns {Outcome}
 */
export function respond(alternatives, game, { pending = null, source = 'voice', needsWake = false, playerColor = 'w' } = {}) {
  let heard = alternatives.map((text) => String(text ?? '').trim()).filter(Boolean);

  if (needsWake && !pending) {
    const woken = heard.map(findWakePhrase).filter(Boolean);
    if (!woken.length) return { type: 'ignored' };
    heard = woken.map((w) => w.rest).filter(Boolean);
    if (!heard.length) return { type: 'wake' };
  }
  if (!heard.length) return { type: 'unrecognized', heard: '' };

  const ask = (query) => command(query, game, playerColor);

  if (pending?.kind === 'confirm') {
    const reply = heard.map(parseYesNo).find(Boolean);
    if (reply?.answer === 'yes') {
      return pending.action ? { type: 'do', action: pending.action } : { type: 'play', move: pending.move };
    }
    if (reply?.answer === 'no') {
      // "No, knight d2" — a correction in the same breath.
      const correction = reply.rest && propose([reply.rest], game, source, null);
      if (correction && isProposal(correction)) return correction;
      return pending.action ? { type: 'cancelled', action: pending.action } : { type: 'cancelled' };
    }
    // Not a yes or no: a question, or maybe a different move altogether.
    const query = parseQuery(heard[0]);
    if (query) return ask(query);
    const proposal = propose(heard, game, source, null);
    if (isProposal(proposal)) return proposal;
    return { type: 'unclear-answer', move: pending.move, action: pending.action };
  }

  if (pending?.kind === 'choose' && heard.map(parseYesNo).find(Boolean)?.answer === 'no') {
    return { type: 'cancelled' };
  }

  // A question wins if it's the recogniser's best guess…
  const query = parseQuery(heard[0]);
  if (query) return ask(query);
  const proposal = propose(heard, game, source, pending?.kind === 'choose' ? pending.options : null);
  if (isProposal(proposal)) return proposal;
  // …or if no guess made sense as a move.
  const fallback = heard.slice(1).map(parseQuery).find(Boolean);
  return fallback ? ask(fallback) : proposal;
}

const isProposal = (outcome) => ['confirm', 'choose', 'play'].includes(outcome.type);

function command(query, game, playerColor) {
  switch (query.type) {
    case 'repeat':
      return { type: 'repeat' };
    case 'undo':
      if (!game.history({ verbose: true }).some((m) => m.color === playerColor)) {
        return { type: 'answer', text: 'There’s nothing to take back yet.' };
      }
      return { type: 'confirm-action', action: 'undo' };
    case 'new-game':
      return { type: 'confirm-action', action: 'new-game' };
    default:
      return { type: 'answer', text: answerQuery(query, game, { playerColor }) };
  }
}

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
