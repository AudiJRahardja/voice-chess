// Runs the transcript accuracy benchmark in src/voice/accuracy/phrasings.js
// through the real parser + matcher and prints the match rate and misses.
//   npm run accuracy
import { Chess } from 'chess.js';
import { PHRASINGS } from '../src/voice/accuracy/phrasings.js';
import { interpretTranscript } from '../src/voice/interpret.js';

const outcome = (result) => (result.status === 'matched' ? result.move.san : result.status);

const misses = [];
let fuzzyHits = 0;
for (const { setup, say, expect } of PHRASINGS) {
  const game = new Chess();
  for (const san of setup) game.move(san);
  const result = interpretTranscript(say, game);
  const got = outcome(result);
  if (got === expect) {
    if (result.fuzzy) fuzzyHits++;
  } else {
    misses.push({ say, expected: expect, got: result.fuzzy ? `${got} (fuzzy)` : got });
  }
}

const total = PHRASINGS.length;
const correct = total - misses.length;
console.log(`\nTranscript accuracy: ${correct}/${total} (${((correct / total) * 100).toFixed(1)}%)`);
console.log(`  of which recovered by fuzzy matching: ${fuzzyHits}`);
if (misses.length) {
  console.log('\nMisses:');
  console.table(misses);
}
