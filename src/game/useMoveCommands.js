import { useCallback, useEffect, useState } from 'react';
import { respond } from '../voice/conversation.js';
import { describeOutcome } from '../voice/prompts.js';

/** Outcomes that would change the board, so only make sense on the player's turn. */
const MOVE_OUTCOMES = new Set(['play', 'confirm', 'choose', 'illegal']);

/**
 * Glue between the transcript sources (text box, microphone, buttons,
 * keyboard) and the game. Holds what the app is waiting for — a yes/no, or a
 * "which one?" answer — and applies the conversation rules in
 * voice/conversation.js.
 *
 * @param {{
 *   game: import('chess.js').Chess,
 *   fen: string,
 *   isPlayerTurn: boolean,
 *   playerColor: 'w' | 'b',
 *   playMove: (move: object) => import('chess.js').Move | null,
 *   actions: { undo: () => void, 'new-game': () => void },
 * }} options
 * @returns {{
 *   handle: (alternatives: string | string[], context: { source: 'voice'|'typed', needsWake?: boolean })
 *     => { type: string, say?: string },
 *   confirm: () => void,
 *   reject: () => void,
 *   choose: (move: import('chess.js').Move) => void,
 *   pending: import('../voice/conversation.js').Pending,
 *   feedback: ReturnType<typeof describeOutcome>,
 * }}
 */
export function useMoveCommands({ game, fen, isPlayerTurn, playerColor, playMove, actions }) {
  const [pending, setPending] = useState(null);
  const [feedback, setFeedback] = useState(null);

  // A question only makes sense for the position it was asked in.
  useEffect(() => setPending(null), [fen]);

  const apply = useCallback(
    (outcome) => {
      switch (outcome.type) {
        case 'play': {
          const { from, to, promotion } = outcome.move;
          const played = playMove({ from, to, promotion });
          setPending(null);
          if (!played) {
            setFeedback({ kind: 'error', text: 'That move is no longer possible.', say: '' });
            return { type: 'error', say: '' };
          }
          outcome = { ...outcome, move: played };
          break;
        }
        case 'do':
          setPending(null);
          actions[outcome.action]();
          outcome = { type: 'done', action: outcome.action };
          break;
        case 'confirm':
          setPending({ kind: 'confirm', move: outcome.move });
          break;
        case 'confirm-action':
          setPending({ kind: 'confirm', action: outcome.action });
          break;
        case 'choose':
          setPending({ kind: 'choose', options: outcome.options });
          break;
        case 'answer':
        case 'repeat':
        case 'unclear-answer':
        case 'not-your-turn':
          break; // still waiting for the same answer, if any
        default:
          setPending(null);
      }

      const message = describeOutcome(outcome);
      if (message) setFeedback(message);
      return { ...outcome, say: message?.say ?? '' };
    },
    [playMove, actions],
  );

  const handle = useCallback(
    (alternatives, { source, needsWake = false }) => {
      const outcome = respond([].concat(alternatives), game, { pending, source, needsWake, playerColor });
      if (outcome.type === 'ignored') return outcome;
      if (MOVE_OUTCOMES.has(outcome.type) && !isPlayerTurn) return apply({ type: 'not-your-turn' });
      return apply(outcome);
    },
    [game, pending, isPlayerTurn, playerColor, apply],
  );

  const confirm = useCallback(() => {
    if (pending?.kind !== 'confirm') return;
    apply(pending.action ? { type: 'do', action: pending.action } : { type: 'play', move: pending.move });
  }, [pending, apply]);
  const reject = useCallback(() => apply({ type: 'cancelled', action: pending?.action }), [pending, apply]);
  // Clicking an option is unambiguous, so it plays at once.
  const choose = useCallback((move) => apply({ type: 'play', move }), [apply]);

  return { handle, confirm, reject, choose, pending, feedback };
}
