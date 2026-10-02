// Transcribes evaluation clips with the *browser* build of the model — the
// exported ONNX files, loaded by transformers.js exactly as the app loads
// them — so the reported accuracy is the accuracy that ships (8-bit weights,
// greedy decoding: transformers.js has no beam search, so one guess per clip).
//
//   node ml/eval/web-transcribe.mjs --name web-q8 [--dtype q8|fp32] [--sets recorded,tree,...]
//
// Writes ml/results/hyps/<name>.jsonl for score.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { env, pipeline } from '@huggingface/transformers';

const { values } = parseArgs({
  options: {
    name: { type: 'string', default: 'web-q8' },
    dtype: { type: 'string', default: 'q8' },
    model: { type: 'string', default: 'voice-chess-whisper' },
    sets: { type: 'string', default: 'recorded,tree,synthetic,unseen-alan' },
    limit: { type: 'string', default: '300' },
  },
});

const DATA = 'ml/data';
const SETS = {
  recorded: [`${DATA}/recordings/clips.jsonl`, 'test'],
  tree: [`${DATA}/synthetic-tree/manifest.jsonl`, 'test'],
  synthetic: [`${DATA}/synthetic/manifest.jsonl`, 'test'],
  'unseen-alan': [`${DATA}/synthetic-unseen/en_GB-alan-medium/manifest.jsonl`, 'test'],
  'unseen-amy': [`${DATA}/synthetic-unseen/en_US-amy-medium/manifest.jsonl`, 'test'],
  'unseen-ryan': [`${DATA}/synthetic-unseen/en_US-ryan-medium/manifest.jsonl`, 'test'],
};

/** 16-bit PCM mono WAV -> Float32Array (all clips in the pipeline are written that way). */
export function readWav(path) {
  const buf = readFileSync(path);
  let offset = 12;
  while (offset < buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === 'data') {
      const samples = new Float32Array(size / 2);
      for (let i = 0; i < samples.length; i++) samples[i] = buf.readInt16LE(offset + 8 + i * 2) / 32768;
      return samples;
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error(`no data chunk in ${path}`);
}

const normalize = (text) =>
  text
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

env.allowRemoteModels = false;
env.localModelPath = resolve('public/models');
const asr = await pipeline('automatic-speech-recognition', values.model, { dtype: values.dtype });

const rows = [];
const started = performance.now();
let audioSeconds = 0;
for (const set of values.sets.split(',')) {
  const [manifest, split] = SETS[set];
  const clips = readFileSync(manifest, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((c) => c.split === split)
    .slice(0, Number(values.limit));
  for (const clip of clips) {
    const samples = readWav(join(dirname(manifest), clip.audio));
    audioSeconds += samples.length / 16000;
    const out = await asr(samples, { language: 'english', task: 'transcribe', max_new_tokens: 48 });
    rows.push({
      id: clip.id, set, source: clip.source, speaker: clip.speaker, text: clip.text, kind: clip.kind,
      fen: clip.fen, expect: clip.expect, mode: clip.mode, accent: clip.accent, hyps: [normalize(out.text)],
    });
  }
  console.log(`${set}: ${clips.length} clips`);
}
const seconds = (performance.now() - started) / 1000;
writeFileSync(`ml/results/hyps/${values.name}.jsonl`, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
console.log(
  `${rows.length} clips -> ml/results/hyps/${values.name}.jsonl in ${seconds.toFixed(0)} s ` +
    `(${(seconds / rows.length).toFixed(2)} s per clip, ${(audioSeconds / seconds).toFixed(1)}x real time, CPU)`,
);
