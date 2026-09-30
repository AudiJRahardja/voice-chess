// Writes the text side of the speech dataset as JSON Lines.
//   node ml/text/generate.mjs --count 50000 --seed 1 --out ml/data/text/commands.jsonl
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { generateCommands } from './commands.js';

const { values } = parseArgs({
  options: {
    count: { type: 'string', default: '50000' },
    seed: { type: 'string', default: '1' },
    out: { type: 'string', default: 'ml/data/text/commands.jsonl' },
  },
});

const commands = generateCommands({ count: Number(values.count), seed: Number(values.seed) });
mkdirSync(dirname(values.out), { recursive: true });
writeFileSync(values.out, commands.map((c) => JSON.stringify(c)).join('\n') + '\n');

const byKind = Object.groupBy(commands, (c) => c.kind);
const unique = new Set(commands.map((c) => c.text)).size;
console.log(`Wrote ${commands.length} commands (${unique} distinct transcripts) to ${values.out}`);
console.table(Object.fromEntries(Object.entries(byKind).map(([kind, list]) => [kind, list.length])));
