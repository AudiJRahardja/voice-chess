/**
 * speech.worker.js — runs the Voice Chess speech models off the main thread.
 *
 *   recogniser  Whisper-base fine-tuned on chess commands (ml/), 8-bit ONNX,
 *               via transformers.js on WebAssembly
 *   wake word   the 21k-parameter detector trained from scratch (ml/), via
 *               onnxruntime-web; loaded only for hands-free mode
 *
 * Messages in:  { type: 'load-asr' } | { type: 'load-wake' }
 *               | { type: 'transcribe', id, audio: Float32Array }
 *               | { type: 'wake', id, audio: Float32Array }   one 1.5 s window
 * Messages out: { type: 'progress', model, loaded, total } | { type: 'ready', model }
 *               | { type: 'error', model?, id?, message }
 *               | { type: 'transcript', id, text, ms } | { type: 'wake-score', id, probability }
 */
import { env, pipeline } from '@huggingface/transformers';
// The plain WebAssembly build: the wake word doesn't need the WebGPU one (half the download).
import * as ort from 'onnxruntime-web/wasm';
import { ASR_MODEL, MODEL_BASE, REMOTE_MODELS, WAKE_MODEL_URL } from './models.js';

env.allowLocalModels = !REMOTE_MODELS;
env.allowRemoteModels = REMOTE_MODELS;
if (!REMOTE_MODELS) env.localModelPath = MODEL_BASE;
// Threads need cross-origin isolation (SharedArrayBuffer); without it, one thread still works.
const threads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
env.backends.onnx.wasm.numThreads = threads;
ort.env.wasm.numThreads = 1; // the wake word is tiny

let asr = null;
let wake = null;

async function loadAsr() {
  if (asr) return asr;
  const files = new Map();
  asr = pipeline('automatic-speech-recognition', ASR_MODEL, {
    device: 'wasm',
    dtype: 'q8',
    progress_callback: (p) => {
      if (p.status !== 'progress' && p.status !== 'done') return;
      files.set(p.file, { loaded: p.loaded ?? p.total ?? 0, total: p.total ?? p.loaded ?? 0 });
      let loaded = 0;
      let total = 0;
      for (const f of files.values()) {
        loaded += f.loaded;
        total += f.total;
      }
      self.postMessage({ type: 'progress', model: 'asr', loaded, total });
    },
  });
  try {
    await asr;
    self.postMessage({ type: 'ready', model: 'asr', threads });
  } catch (error) {
    asr = null;
    throw error;
  }
  return asr;
}

async function loadWake() {
  if (wake) return wake;
  wake = (async () => {
    const [session, config] = await Promise.all([
      ort.InferenceSession.create(WAKE_MODEL_URL, { executionProviders: ['wasm'] }),
      fetch(WAKE_MODEL_URL.replace(/\.onnx$/, '.json')).then((r) => r.json()),
    ]);
    return { session, config };
  })();
  try {
    const { config } = await wake;
    self.postMessage({ type: 'ready', model: 'wake', config });
  } catch (error) {
    wake = null;
    throw error;
  }
  return wake;
}

const normalize = (text) =>
  text
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load-asr') await loadAsr();
    else if (data.type === 'load-wake') await loadWake();
    else if (data.type === 'transcribe') {
      const transcriber = await loadAsr();
      const started = performance.now();
      const out = await transcriber(data.audio, { language: 'english', task: 'transcribe', max_new_tokens: 48 });
      self.postMessage({ type: 'transcript', id: data.id, text: normalize(out.text), ms: performance.now() - started });
    } else if (data.type === 'wake') {
      const { session } = await loadWake();
      const input = new ort.Tensor('float32', data.audio, [1, data.audio.length]);
      const out = await session.run({ audio: input });
      self.postMessage({ type: 'wake-score', id: data.id, probability: out.probability.data[0] });
    }
  } catch (error) {
    self.postMessage({ type: 'error', model: data.type.replace('load-', ''), id: data.id, message: String(error?.message ?? error) });
  }
};
