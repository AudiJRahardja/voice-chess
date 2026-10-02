/**
 * onDeviceRecognizer.js — the v2 speech engine: the same interface as the
 * Web Speech adapter (speechRecognition.js), but every model runs in this
 * browser. No audio leaves the device, and it works offline once loaded.
 *
 *   microphone ─► AudioWorklet (16 kHz) ─► Endpointer (start/end of speech)
 *                                      └─► wake-word model every 100 ms (hands-free)
 *   finished utterance ─► worker: fine-tuned Whisper ─► onResult([transcript])
 *
 * Hands-free differs from Web Speech in one way: the wake word is detected in
 * the audio itself, so utterances are only transcribed when they matter —
 * after the wake word, or while the app is waiting for an answer
 * (setActive(true)). Everything else is dropped without being transcribed.
 */
import { findWakePhrase } from '../replies.js';
import { Endpointer } from './endpointer.js';

const SAMPLE_RATE = 16000;

/** True where the on-device engine can run (it doesn't need the Web Speech API). */
export function isOnDeviceSupported() {
  return (
    typeof window !== 'undefined' &&
    typeof WebAssembly === 'object' &&
    typeof AudioWorkletNode !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

// ---------------------------------------------------------------------------
// The worker, shared by every session; model status is broadcast to listeners.
// ---------------------------------------------------------------------------

let worker = null;
let nextId = 0;
const waiting = new Map();
const statusListeners = new Set();
let status = { asr: 'idle', wake: 'idle', progress: 0, error: null, threads: 1 };
let wakeConfig = null;

function setStatus(changes) {
  status = { ...status, ...changes };
  for (const listener of statusListeners) listener(status);
}

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./speech.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.type === 'progress') setStatus({ asr: 'loading', progress: data.total ? data.loaded / data.total : 0 });
    else if (data.type === 'ready' && data.model === 'asr') setStatus({ asr: 'ready', progress: 1, threads: data.threads });
    else if (data.type === 'ready' && data.model === 'wake') {
      wakeConfig = data.config;
      setStatus({ wake: 'ready' });
    } else if (data.type === 'error' && data.id === undefined) {
      setStatus({ [data.model]: 'error', error: data.message });
    }
    if (data.id !== undefined && waiting.has(data.id)) {
      const { resolve, reject } = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.type === 'error') reject(new Error(data.message));
      else resolve(data);
    }
  };
  return worker;
}

function request(message, transfer = []) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    getWorker().postMessage({ ...message, id }, transfer);
  });
}

/** Model status: { asr: 'idle'|'loading'|'ready'|'error', wake, progress (0-1), error }. */
export function onModelStatus(listener) {
  statusListeners.add(listener);
  listener(status);
  return () => statusListeners.delete(listener);
}

/** Starts downloading the recogniser now, so the first command isn't slowed by it. */
export function preloadOnDevice({ wake = false } = {}) {
  if (status.asr === 'idle' || status.asr === 'error') {
    setStatus({ asr: 'loading', error: null });
    getWorker().postMessage({ type: 'load-asr' });
  }
  if (wake && (status.wake === 'idle' || status.wake === 'error')) {
    setStatus({ wake: 'loading' });
    getWorker().postMessage({ type: 'load-wake' });
  }
}

async function transcribe(audio) {
  const { text } = await request({ type: 'transcribe', audio }, [audio.buffer]);
  return text;
}

// ---------------------------------------------------------------------------
// Microphone
// ---------------------------------------------------------------------------

function micError(error) {
  if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') return 'not-allowed';
  if (error?.name === 'NotFoundError' || error?.name === 'OverconstrainedError') return 'audio-capture';
  return 'start-failed';
}

async function openMic(onSamples) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  await context.audioWorklet.addModule(new URL('./capture-worklet.js', import.meta.url));
  const source = context.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(context, 'voice-chess-capture');
  node.port.onmessage = ({ data }) => onSamples(data);
  source.connect(node);
  await context.resume();
  return {
    close() {
      node.port.onmessage = null;
      source.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      context.close();
    },
  };
}

// ---------------------------------------------------------------------------
// Push to talk: one utterance
// ---------------------------------------------------------------------------

/**
 * @param {{ onInterim?, onResult: (alternatives: string[]) => void, onError?, onEnd? }} handlers
 * @returns {{ stop: () => void, abort: () => void }}
 */
export function listenOnce({ onInterim, onResult, onError, onEnd }) {
  preloadOnDevice();
  const endpointer = new Endpointer();
  let mic = null;
  let finished = false;
  let aborted = false;

  const end = async (event) => {
    if (finished) return;
    finished = true;
    mic?.close();
    if (aborted) return onEnd?.(false);
    if (!event || event.type === 'no-speech') {
      onError?.('no-speech');
      return onEnd?.(false);
    }
    onInterim?.('…');
    try {
      const text = await transcribe(event.audio);
      onInterim?.('');
      if (aborted) return onEnd?.(false);
      if (text) onResult([text]);
      onEnd?.(Boolean(text));
    } catch {
      onInterim?.('');
      onError?.('model-failed');
      onEnd?.(false);
    }
  };

  openMic((samples) => {
    if (finished) return;
    const event = endpointer.push(samples);
    if (event?.type === 'end' || event?.type === 'no-speech') end(event);
  })
    .then((opened) => {
      if (finished) opened.close();
      else mic = opened;
    })
    .catch((error) => {
      finished = true;
      onError?.(micError(error));
      onEnd?.(false);
    });

  return {
    stop: () => end(endpointer.finish()),
    abort: () => {
      aborted = true;
      end(null);
    },
  };
}

// ---------------------------------------------------------------------------
// Hands-free: continuous, with the wake-word model
// ---------------------------------------------------------------------------

/**
 * @param {{
 *   onInterim?, onResult: (alternatives: string[]) => void,
 *   onWake?: () => void, called the moment the wake phrase is heard
 *   onError?: (code: string) => void, called once when listening gives up
 * }} handlers
 * @returns {{ pause, resume, stop, setActive: (active: boolean) => void }}
 */
export function listenContinuously({ onInterim, onResult, onWake, onError }) {
  preloadOnDevice({ wake: true });
  let endpointer = new Endpointer({ waitForever: true });
  let mic = null;
  let stopped = false;
  let paused = false;
  let active = false;
  let wokenThisUtterance = false;

  // Wake word: score the latest 1.5 s every 100 ms, one request in flight at a time.
  const wakeWindow = new Float32Array(Math.round(1.5 * SAMPLE_RATE));
  let filled = 0;
  let sinceCheck = 0;
  let checking = false;
  let lastWake = -Infinity;

  const checkWake = async () => {
    if (checking || status.wake !== 'ready' || filled < wakeWindow.length) return;
    checking = true;
    try {
      const { probability } = await request({ type: 'wake', audio: wakeWindow.slice() });
      const threshold = wakeConfig?.threshold ?? 0.8;
      if (!stopped && !paused && probability >= threshold && performance.now() - lastWake > 1500) {
        lastWake = performance.now();
        wokenThisUtterance = true;
        onWake?.();
      }
    } catch {
      // A failed check is just skipped; the next one is 100 ms away.
    } finally {
      checking = false;
    }
  };

  const handleUtterance = async (audio) => {
    const woken = wokenThisUtterance;
    wokenThisUtterance = false;
    if (!active && !woken) return; // not addressed to the app: never transcribed
    onInterim?.('…');
    try {
      let text = await transcribe(audio);
      onInterim?.('');
      if (stopped || paused) return;
      if (woken) {
        // "make move knight f3": the wake phrase was already acted on; keep the rest.
        const wake = findWakePhrase(text);
        if (wake) text = wake.rest;
      }
      if (text) onResult([text]);
    } catch {
      onInterim?.('');
    }
  };

  const onSamples = (samples) => {
    if (stopped || paused) return;
    // Slide the wake window.
    if (samples.length >= wakeWindow.length) wakeWindow.set(samples.subarray(samples.length - wakeWindow.length));
    else {
      wakeWindow.copyWithin(0, samples.length);
      wakeWindow.set(samples, wakeWindow.length - samples.length);
    }
    filled = Math.min(wakeWindow.length, filled + samples.length);
    sinceCheck += samples.length;
    if (sinceCheck >= SAMPLE_RATE / 10) {
      sinceCheck = 0;
      checkWake();
    }
    const event = endpointer.push(samples);
    if (event?.type === 'end') {
      endpointer = new Endpointer({ waitForever: true });
      handleUtterance(event.audio);
    }
  };

  openMic(onSamples)
    .then((opened) => {
      if (stopped) opened.close();
      else mic = opened;
    })
    .catch((error) => {
      stopped = true;
      onError?.(micError(error));
    });

  const unsubscribe = onModelStatus((s) => {
    if (s.wake === 'error' && !stopped) {
      stopped = true;
      mic?.close();
      onError?.('model-failed');
    }
  });

  return {
    pause() {
      paused = true;
      endpointer = new Endpointer({ waitForever: true });
      filled = 0;
      wokenThisUtterance = false;
    },
    resume() {
      paused = false;
    },
    stop() {
      stopped = true;
      unsubscribe();
      mic?.close();
    },
    /** True while the app expects speech (after the wake word, or awaiting an answer). */
    setActive(on) {
      active = on;
    },
  };
}
