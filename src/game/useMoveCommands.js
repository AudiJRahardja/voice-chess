import { useCallback, useEffect, useState } from 'react';
import { describeMove, describeOptions } from '../voice/describeMove.js';
import { interpretTranscript } from '../voice/interpret.js';

/**
 * Glue between a transcript source (the text box now, the microphone later)
 * and the game. Keeps the "which one did you mean?" state between turns and
 * turns match results into user-facing feedback.
 *
 * @returns {{
 *   submit: (transcript: string) => void,
 *   choose: (move: import('chess.js').Move) => void,
 *   feedback: { kind: 'played'|'ambiguous'|'error', text: string } | null,
 *   options: import('chess.js').Move[],
 * }}
 */
export function useMoveCommands({ game, fen, isPlayerTurn, playMove }) {
  const [feedback, setFeedback] = useState(null);
  const [options, setOptions] = useState([]);

  // A pending "which one?" question only makes sense for the position it was asked in.
  useEffect(() => setOptions([]), [fen]);

  const play = useCallback(
    (move, note = '') => {
      const played = playMove({ from: move.from, to: move.to, promotion: move.promotion });
      setOptions([]);
      setFeedback(
        played
          ? { kind: 'played', text: `Played ${describeMove(played)}.${note}` }
          : { kind: 'error', text: 'That move is no longer possible.' },
      );
    },
    [playMove],
  );

  const submit = useCallback(
    (transcript) => {
      const heard = transcript.trim();
      if (!heard) return;
      if (!isPlayerTurn) {
        setFeedback({ kind: 'error', text: 'Please wait — it’s not your turn.' });
        return;
      }

      const result = interpretTranscript(heard, game, { pendingOptions: options });
      switch (result.status) {
        case 'matched':
          play(result.move, result.fuzzy ? ` (closest legal move to “${heard}”)` : '');
          break;
        case 'ambiguous':
          setOptions(result.options);
          setFeedback({ kind: 'ambiguous', text: describeOptions(result.options) });
          break;
        case 'illegal':
          setFeedback({ kind: 'error', text: `“${heard}” isn’t a legal move here. Please try again.` });
          break;
        default:
          setFeedback({
            kind: 'error',
            text: `Sorry, I didn’t understand “${heard}”. Try something like “knight f3” or “e2 to e4”.`,
          });
      }
    },
    [game, isPlayerTurn, options, play],
  );

  return { submit, choose: play, feedback, options };
}
