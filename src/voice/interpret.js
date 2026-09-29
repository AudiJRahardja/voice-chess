/**
 * interpret.js — the voice core's single entry point: transcript in, decision out.
 *
 * Composes parser → matcher and handles the follow-up turn of a
 * disambiguation. Pure and synchronous, so the whole voice pipeline can be
 * tested with strings and a chess.js instance — no microphone required.
 */
import { matchMove, resolveAmbiguity } from './matcher.js';
import { parseTranscript } from './parser.js';

/**
 * @param {string} transcript what was heard (or typed)
 * @param {import('chess.js').Chess} game current position
 * @param {{ pendingOptions?: import('chess.js').Move[] }} [context]
 *   pendingOptions: the moves offered by a previous 'ambiguous' result, if
 *   the user is answering a "which one did you mean?" question.
 * @returns {import('./matcher.js').MatchResult & { candidate: object }}
 */
export function interpretTranscript(transcript, game, { pendingOptions } = {}) {
  const candidate = parseTranscript(transcript);

  if (pendingOptions?.length) {
    const followUp = resolveAmbiguity(candidate, pendingOptions, transcript);
    if (followUp.status === 'matched' || followUp.status === 'ambiguous') return { ...followUp, candidate };
    // Not an answer to the question — treat it as a brand-new move instead.
  }

  return { ...matchMove(candidate, game), candidate };
}
