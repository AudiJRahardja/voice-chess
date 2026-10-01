// Targeted data for an observed failure: speakers who pronounce "three" as
// "tree" (common in many English accents — Indonesian, Indian, Irish, …).
// The synthetic voices only ever said "three", and every error the
// fine-tuned model made on real speech was a rank-3 square.
//
// Takes generated commands that mention a rank-3 square and has the TTS voice
// say "tree" (or "tri") instead of "three" most of the time. The label stays
// the same ("knight to a3"), so the model learns the pronunciation, not a new
// word.
//   node ml/text/accent.mjs --count 8000 --out ml/data/text/tree-commands.jsonl
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { createRng, generateCommands } from './commands.js';

const { values } = parseArgs({
  options: {
    count: { type: 'string', default: '8000' },
    seed: { type: 'string', default: '3' },
    share: { type: 'string', default: '0.7' },
    out: { type: 'string', default: 'ml/data/text/tree-commands.jsonl' },
  },
});

const count = Number(values.count);
const rng = createRng(Number(values.seed) + 1);
const out = [];
for (let batch = 0; out.length < count; batch++) {
  const commands = generateCommands({ count: 4000, seed: Number(values.seed) * 1000 + batch });
  for (const c of commands) {
    if (!/\b[a-h]3\b/.test(c.text) || out.length >= count) continue;
    const accented = rng.chance(Number(values.share));
    const tts = accented
      ? c.tts.replace(/\bthree\b/g, () => (rng.chance(0.8) ? 'tree' : 'tri'))
      : c.tts;
    out.push({ ...c, id: `tree-${String(out.length).padStart(5, '0')}`, tts, accent: accented ? 'tree' : 'three' });
  }
}

mkdirSync(dirname(values.out), { recursive: true });
writeFileSync(values.out, out.map((c) => JSON.stringify(c)).join('\n') + '\n');
const accented = out.filter((c) => c.accent === 'tree').length;
console.log(`Wrote ${out.length} rank-3 commands (${accented} spoken with "tree"/"tri") to ${values.out}`);
for (const c of out.slice(0, 5)) console.log(`  ${c.text.padEnd(28)} | ${c.tts}`);
