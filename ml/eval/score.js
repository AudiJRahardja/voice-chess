/**
 * score.js — scores a recogniser's N-best output the way that matters for
 * Voice Chess: not just word error rate, but what the real app would *do*
 * with those guesses. Every clip goes through conversation.js `respond()` —
 * the same function the app calls — in the situation the utterance belongs to.
 *
 *   correct     the app does what the speaker meant
 *   wrongMove   the app proposes a different legal move (safety: the yes/no
 *               confirmation is the backstop, but this should be ~0)
 *   asked       the app asks "which one?" instead (not wrong, but slower)
 *   failed      anything else (not understood, illegal, wrong question…)
 */
import { Chess } from 'chess.js';
import { respond } from '../../src/voice/conversation.js';
import { parseQuery } from '../../src/voice/queries.js';

// ---------------------------------------------------------------------------
// Error rates
// ---------------------------------------------------------------------------

function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

const words = (text) => text.split(' ').filter(Boolean);

/** Corpus-level error rate: total edits / total reference units. */
export function errorRate(pairs, unit = words) {
  let edits = 0;
  let total = 0;
  for (const { ref, hyp } of pairs) {
    const r = unit(ref);
    edits += editDistance(r, unit(hyp));
    total += r.length;
  }
  return total ? edits / total : 0;
}

const chars = (text) => [...text.replace(/ /g, '')];

// ---------------------------------------------------------------------------
// What the app does
// ---------------------------------------------------------------------------

/** A legal move other than `san`, to stand in for "the move the app just proposed". */
function otherMove(game, san) {
  return game.moves({ verbose: true }).find((m) => m.san !== san) ?? game.moves({ verbose: true })[0];
}

/**
 * @param {{ kind: string, fen: string|null, expect: string, hyps: string[] }} row
 * @returns {'correct'|'wrongMove'|'asked'|'failed'}
 */
export function outcomeFor(row) {
  const game = new Chess(row.fen ?? undefined);
  const hyps = row.hyps.filter(Boolean);
  const proposal = (outcome) => {
    if (outcome.type === 'confirm' || outcome.type === 'play') {
      return outcome.move.san === row.expect ? 'correct' : 'wrongMove';
    }
    return outcome.type === 'choose' ? 'asked' : 'failed';
  };

  switch (row.kind) {
    case 'move':
      return proposal(respond(hyps, game));
    case 'wake+move':
      return proposal(respond(hyps, game, { needsWake: true }));
    case 'wake':
      return respond(hyps, game, { needsWake: true }).type === 'wake' ? 'correct' : 'failed';
    case 'query': {
      // The app answers the best guess that is a question (see respond()).
      const outcome = respond(hyps, game);
      if (!['answer', 'repeat', 'confirm-action'].includes(outcome.type)) return 'failed';
      const asked = hyps.map(parseQuery).find(Boolean);
      return asked?.type === row.expect ? 'correct' : 'failed';
    }
    case 'reply': {
      const pending = { kind: 'confirm', move: otherMove(game, null) };
      const outcome = respond(hyps, game, { pending });
      const meant = row.expect === 'yes' ? 'play' : 'cancelled';
      return outcome.type === meant ? 'correct' : outcome.type === 'play' ? 'wrongMove' : 'failed';
    }
    case 'correction': {
      const pending = { kind: 'confirm', move: otherMove(game, row.expect) };
      return proposal(respond(hyps, game, { pending }));
    }
    default:
      return null; // not a chess command (LibriSpeech, AN4, Speech Commands): error rates only
  }
}

/**
 * @param {object[]} rows one recogniser's output
 * @returns {Record<string, object>} metrics per evaluation set, plus per-kind accuracy
 */
export function score(rows) {
  const bySet = Object.groupBy(rows, (r) => r.set);
  const result = {};
  for (const [set, list] of Object.entries(bySet)) {
    const pairs = list.map((r) => ({ ref: r.text, hyp: r.hyps[0] ?? '' }));
    const metrics = { n: list.length, wer: errorRate(pairs), cer: errorRate(pairs, chars) };
    const commands = list.filter((r) => r.kind);
    if (commands.length) {
      const outcomes = commands.map((r) => ({ kind: r.kind, accent: r.accent, outcome: outcomeFor(r) }));
      const rate = (list, what) => list.filter((o) => o.outcome === what).length / list.length;
      Object.assign(metrics, {
        commandAccuracy: rate(outcomes, 'correct'),
        wrongMove: rate(outcomes, 'wrongMove'),
        asked: rate(outcomes, 'asked'),
        byKind: Object.fromEntries(
          Object.entries(Object.groupBy(outcomes, (o) => o.kind)).map(([kind, os]) => [kind, rate(os, 'correct')]),
        ),
        ...(outcomes.some((o) => o.accent) && {
          byAccent: Object.fromEntries(
            Object.entries(Object.groupBy(outcomes, (o) => o.accent ?? 'none')).map(([a, os]) => [a, rate(os, 'correct')]),
          ),
        }),
      });
    }
    result[set] = metrics;
  }
  return result;
}
