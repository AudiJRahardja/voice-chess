/**
 * prompts.js — what the app shows and says for each conversation outcome.
 * `text` goes on screen; `say` is the shorter version spoken aloud.
 */
import { describeGameStatus } from '../game/gameStatus.js';
import { describeMove, describeOptions } from './describeMove.js';

const ACTION_QUESTIONS = { undo: 'Take back your last move?', 'new-game': 'Start a new game?' };
const ACTION_DONE = { undo: 'Took back your last move.', 'new-game': 'New game started.' };

/** The yes/no question for a pending confirmation, e.g. "play Knight g1 to f3?" */
const question = ({ move, action }) => (action ? ACTION_QUESTIONS[action] : `Play ${describeMove(move)}?`);

/**
 * @param {import('./conversation.js').Outcome | { type: 'not-your-turn' } | { type: 'done', action: string }} outcome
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
      const which = describeOptions(outcome.options);
      return { kind: 'ambiguous', text: which, say: which };
    }
    case 'confirm-action':
      return { kind: 'confirm', text: question(outcome), say: question(outcome) };
    case 'done':
      return { kind: 'info', text: ACTION_DONE[outcome.action], say: ACTION_DONE[outcome.action] };
    case 'answer':
      return { kind: 'info', text: outcome.text, say: outcome.text };
    case 'unclear-answer':
      return { kind: 'confirm', text: `Please say yes or no: ${question(outcome)}`, say: 'Please say yes or no.' };
    case 'cancelled':
      if (outcome.action) return { kind: 'info', text: 'Okay, cancelled.', say: 'Okay.' };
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

/**
 * What to announce after a move — to screen readers, and aloud if enabled.
 * Stockfish's moves are always described; the player's own only when they
 * end the game (the player already heard their move confirmed).
 * @param {import('chess.js').Move} move
 * @param {import('chess.js').Chess} game the position after the move
 * @param {'w'|'b'} playerColor
 * @returns {string}
 */
export function announceMove(move, game, playerColor) {
  const status = describeGameStatus(game);
  const byEngine = move.color !== playerColor;
  const parts = [];
  if (byEngine) parts.push(`Stockfish played ${describeMove(move).toLowerCase()}.`);
  if (status.over) parts.push(describeResult(game, playerColor));
  else if (byEngine && game.inCheck()) parts.push('Check.');
  return parts.join(' ');
}

function describeResult(game, playerColor) {
  if (game.isCheckmate()) return game.turn() === playerColor ? 'Checkmate. Stockfish wins.' : 'Checkmate. You win!';
  return describeGameStatus(game).text;
}
