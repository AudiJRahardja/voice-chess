import { useCallback, useEffect, useState } from 'react';
import { respond } from '../voice/conversation.js';
import { describeOutcome } from '../voice/prompts.js';

/**
 * Glue between the transcript sources (text box, microphone, confirmation
 * buttons) and the game. Holds what the app is waiting for — a yes/no, or a
 * "which one?" answer — and applies the conversation rules in
 * voice/conversation.js.
 *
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
export function useMoveCommands({ game, fen, isPlayerTurn, playMove }) {
  const [pending, setPending] = useState(null);
  const [feedback, setFeedback] = useState(null);

  // A question only makes sense for the position it was asked in.
  useEffect(() => setPending(null), [fen]);

  const apply = useCallback(
    (outcome) => {
      if (outcome.type === 'play') {
        const { from, to, promotion } = outcome.move;
        const played = playMove({ from, to, promotion });
        setPending(null);
        if (!played) {
          setFeedback({ kind: 'error', text: 'That move is no longer possible.', say: '' });
          return { type: 'error', say: '' };
        }
        outcome = { ...outcome, move: played };
      } else if (outcome.type === 'confirm') {
        setPending({ kind: 'confirm', move: outcome.move });
      } else if (outcome.type === 'choose') {
        setPending({ kind: 'choose', options: outcome.options });
      } else if (outcome.type !== 'unclear-answer' && outcome.type !== 'not-your-turn') {
        setPending(null);
      }

      const message = describeOutcome(outcome);
      if (message) setFeedback(message);
      return { ...outcome, say: message?.say ?? '' };
    },
    [playMove],
  );

  const handle = useCallback(
    (alternatives, { source, needsWake = false }) => {
      const outcome = respond([].concat(alternatives), game, { pending, source, needsWake });
      if (outcome.type === 'ignored') return outcome;
      if (!isPlayerTurn) return apply({ type: 'not-your-turn' });
      return apply(outcome);
    },
    [game, pending, isPlayerTurn, apply],
  );

  const confirm = useCallback(() => {
    if (pending?.kind === 'confirm') apply({ type: 'play', move: pending.move });
  }, [pending, apply]);
  const reject = useCallback(() => apply({ type: 'cancelled' }), [apply]);
  // Clicking an option is unambiguous, so it plays at once.
  const choose = useCallback((move) => apply({ type: 'play', move }), [apply]);

  return { handle, confirm, reject, choose, pending, feedback };
}
