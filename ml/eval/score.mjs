// Scores recogniser outputs (ml/results/hyps/<name>.jsonl) and updates the results table.
//   node ml/eval/score.mjs whisper-base ft-base-synth webspeech
//   node ml/eval/score.mjs --all
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { score } from './score.js';

const RESULTS = 'ml/results';
const HYPS = join(RESULTS, 'hyps');
const SUMMARY = join(RESULTS, 'summary.json');

const args = process.argv.slice(2);
const names = args.includes('--all')
  ? readdirSync(HYPS).filter((f) => f.endsWith('.jsonl')).map((f) => f.slice(0, -6))
  : args;
if (!names.length) {
  console.error('usage: node ml/eval/score.mjs <name>… | --all');
  process.exit(1);
}

const summary = existsSync(SUMMARY) ? JSON.parse(readFileSync(SUMMARY, 'utf8')) : {};
for (const name of names) {
  const rows = readFileSync(join(HYPS, `${name}.jsonl`), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  summary[name] = score(rows);
}
writeFileSync(SUMMARY, JSON.stringify(summary, null, 2) + '\n');

const pct = (x) => (x === undefined ? '' : `${(x * 100).toFixed(1)}%`);
const table = [];
for (const name of names) {
  for (const [set, m] of Object.entries(summary[name])) {
    table.push({
      model: name,
      set,
      n: m.n,
      WER: pct(m.wer),
      CER: pct(m.cer),
      'command acc.': pct(m.commandAccuracy),
      'wrong move': pct(m.wrongMove),
      asked: pct(m.asked),
    });
  }
}
console.table(table);
console.log(`Summary written to ${SUMMARY}`);
