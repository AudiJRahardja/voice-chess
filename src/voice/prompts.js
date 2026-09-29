/**
 * prompts.js — what the app shows and says for each conversation outcome.
 * `text` goes on screen; `say` is the shorter version spoken aloud.
 */
import { describeMove, describeOptions } from './describeMove.js';

/**
 * @param {import('./conversation.js').Outcome | { type: 'not-your-turn' }} outcome
 * @returns {{ kind: 'played'|'confirm'|'ambiguous'|'error'|'info', text: string, say: string } | null}
 */
export function describeOutcome(outcome) {
  switch (outcome.type) {
    case 'play':
      return { kind: 'played', text: `Played ${describeMove(outcome.move)}.`, say: '' };
    case 'confirm': {
      const move = describeMove(outcome.move);
      const note = outcome.fuzzy ? ` (closest legal move to “${outcome.heard}”)` : '';
      return { kind: 'confirm', text: `Play ${move}?${note}`, say: `${move}, correct?` };
    }
    case 'choose': {
      const question = describeOptions(outcome.options);
      return { kind: 'ambiguous', text: question, say: question };
    }
    case 'unclear-answer':
      return {
        kind: 'confirm',
        text: `Please say yes or no: play ${describeMove(outcome.move)}?`,
        say: 'Please say yes or no.',
      };
    case 'cancelled':
      return { kind: 'info', text: 'Okay, not played. Say your move again.', say: 'Okay. Say your move.' };
    case 'illegal':
      return {
        kind: 'error',
        text: `“${outcome.heard}” isn’t a legal move here. Please try again.`,
        say: 'That’s not a legal move.',
      };
    case 'unrecognized':
      return {
        kind: 'error',
        text: outcome.heard
          ? `Sorry, I didn’t understand “${outcome.heard}”. Try something like “knight f3” or “e2 to e4”.`
          : 'Sorry, I didn’t catch that.',
        say: 'Sorry, I didn’t catch that.',
      };
    case 'not-your-turn':
      return { kind: 'error', text: 'Please wait — it’s not your turn.', say: 'Please wait, it’s not your turn.' };
    default:
      return null;
  }
}
