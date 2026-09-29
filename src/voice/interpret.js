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

/**
 * How good an outcome is, best first. An exact match from any alternative
 * beats everything; asking "which one?" is safer than guessing, so an
 * ambiguous result beats a fuzzy match. Equal ranks fall back to the
 * recogniser's own ordering.
 */
const rank = (result) => {
  if (result.status === 'matched') return result.fuzzy ? 2 : 0;
  return { ambiguous: 1, illegal: 3 }[result.status] ?? 4;
};

/**
 * A speech recogniser returns several guesses for one utterance, most likely
 * first ("Knight at 3", "knight f3", …). Interpret each and keep the best
 * outcome, so a misheard top guess can be rescued by a runner-up.
 *
 * @param {string[]} alternatives transcripts, most likely first
 * @param {import('chess.js').Chess} game
 * @param {{ pendingOptions?: import('chess.js').Move[] }} [context]
 * @returns {ReturnType<typeof interpretTranscript> & { heard: string, alternativeIndex: number }}
 */
export function interpretAlternatives(alternatives, game, context) {
  const heard = alternatives.map((text) => String(text ?? '').trim()).filter(Boolean);
  if (!heard.length) return { status: 'unrecognized', candidate: parseTranscript(''), heard: '', alternativeIndex: -1 };

  let best = null;
  heard.forEach((text, index) => {
    const result = { ...interpretTranscript(text, game, context), heard: text, alternativeIndex: index };
    if (!best || rank(result) < rank(best)) best = result;
  });
  // A failure is reported in terms of what was most likely said, not a runner-up.
  if (rank(best) >= 3) return { ...interpretTranscript(heard[0], game, context), heard: heard[0], alternativeIndex: 0 };
  return best;
}
