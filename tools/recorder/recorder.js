/**
 * Speech recorder for the v2 dataset (dev tool; `npm run record`).
 *
 * Shows a prompt from the same generator as the synthetic data, records a
 * 16 kHz mono clip, and at the same time runs the browser's own recogniser
 * (Web Speech) on the microphone, so every clip also carries the v1
 * baseline's transcript. Clips go straight into a folder on disk via the
 * File System Access API:
 *
 *   <folder>/clips/<id>.wav
 *   <folder>/manifest.jsonl   one line per clip (see `entry` below)
 */
import { Chess } from 'chess.js';
import { generateCommands, meansCommand } from '../../ml/text/commands.js';
import { describeMove } from '../../src/voice/describeMove.js';
import { getSpeechRecognition } from '../../src/voice/speechRecognition.js';
import { concat, encodeWav, trimSilence } from './wav.js';

const SAMPLE_RATE = 16000;
/**
 * The fixed test script: the same 150 prompts for every speaker, so results
 * are comparable. Every 4th move prompt is "say it your own way".
 */
const TEST_SEED = 20260930;
const TEST_SIZE = 150;
const $ = (id) => document.getElementById(id);

const state = {
  folder: null,
  manifest: [],
  prompts: [],
  index: 0,
  seed: Date.now() % 1e9,
  stream: null,
  context: null,
  recording: false,
  chunks: [],
  startedAt: 0,
  clip: null, // { samples, heard: string[] }
  recognition: null,
  heard: [],
};

// ---------------------------------------------------------------------------
// Folder + manifest
// ---------------------------------------------------------------------------

$('pick-folder').addEventListener('click', async () => {
  if (!window.showDirectoryPicker) {
    $('folder-status').textContent = 'This browser can’t write to folders — use Chrome or Edge.';
    return;
  }
  state.folder = await window.showDirectoryPicker({ id: 'voice-chess-recordings', mode: 'readwrite' });
  state.manifest = await readManifest();
  $('folder-status').textContent = `Saving to “${state.folder.name}” — ${state.manifest.length} clips already there.`;
  loadPrompts();
  await ensureMicrophone();
  $('record').disabled = false;
  $('skip').disabled = false;
  showPrompt();
  updateStats();
});

const isTestSet = () => $('mode').value === 'test';

function loadPrompts() {
  if (isTestSet()) {
    const speaker = $('speaker').value.trim();
    const done = new Set(state.manifest.filter((e) => e.set === 'test' && e.speaker === speaker).map((e) => e.promptId));
    state.prompts = generateCommands({ count: TEST_SIZE, seed: TEST_SEED })
      .map((command, i) => ({ ...command, free: i % 4 === 3 }))
      .filter((command) => !done.has(command.id));
  } else {
    state.prompts = generateCommands({ count: 500, seed: state.seed });
  }
  state.index = 0;
}

async function readManifest() {
  try {
    const file = await (await state.folder.getFileHandle('manifest.jsonl')).getFile();
    return (await file.text())
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}

async function writeFile(dir, name, data) {
  const handle = await dir.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  await writable.write(data);
  await writable.close();
}

// ---------------------------------------------------------------------------
// Microphone: one AudioContext at 16 kHz, samples collected by a worklet
// ---------------------------------------------------------------------------

async function ensureMicrophone() {
  if (state.stream) return;
  // The browser's default processing (echo cancellation, noise suppression,
  // gain) is on — the same microphone path the app will use at runtime.
  state.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  state.context = new AudioContext({ sampleRate: SAMPLE_RATE });
  await state.context.audioWorklet.addModule(new URL('./capture-worklet.js', import.meta.url));
  const source = state.context.createMediaStreamSource(state.stream);
  const node = new AudioWorkletNode(state.context, 'capture');
  node.port.onmessage = ({ data }) => {
    let peak = 0;
    for (const s of data) peak = Math.max(peak, Math.abs(s));
    $('level').style.width = `${Math.min(100, peak * 140)}%`;
    if (state.recording) {
      state.chunks.push(data);
      $('timer').textContent = `${((performance.now() - state.startedAt) / 1000).toFixed(1)} s`;
    }
  };
  source.connect(node);
  const track = state.stream.getAudioTracks()[0];
  $('condition').title = track.label;
}

function startRecording() {
  state.chunks = [];
  state.heard = [];
  state.recording = true;
  state.startedAt = performance.now();
  $('record').classList.add('recording');
  $('record').innerHTML = '■ Stop <kbd>Space</kbd>';
  $('review').hidden = true;
  state.context.resume();

  const Recognition = getSpeechRecognition();
  if (Recognition) {
    const recognition = new Recognition();
    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.maxAlternatives = 5;
    recognition.onresult = (event) => {
      state.heard = Array.from(event.results, (result) => Array.from(result, (alt) => alt.transcript.trim()));
    };
    state.recognition = new Promise((resolve) => {
      recognition.onend = resolve;
      recognition.onerror = resolve;
    });
    state.recognitionHandle = recognition;
    recognition.start();
  } else {
    state.recognition = Promise.resolve();
  }
}

async function stopRecording() {
  state.recording = false;
  $('record').classList.remove('recording');
  $('record').innerHTML = '● Record <kbd>Space</kbd>';
  // Let the recogniser finish the utterance (it lags the audio slightly).
  await new Promise((r) => setTimeout(r, 300));
  state.recognitionHandle?.stop();
  await Promise.race([state.recognition, new Promise((r) => setTimeout(r, 3000))]);

  const samples = trimSilence(concat(state.chunks), SAMPLE_RATE);
  // One result: its alternatives are the N-best. Several: join the top guesses.
  const alternatives =
    state.heard.length === 1 ? state.heard[0] : state.heard.length ? [state.heard.map((r) => r[0]).join(' ')] : [];
  state.clip = { samples, heard: alternatives };
  showReview();
}

// ---------------------------------------------------------------------------
// Prompts and review
// ---------------------------------------------------------------------------

const KIND_LABELS = {
  move: 'Move',
  'wake+move': 'Hands-free move',
  query: 'Question',
  reply: 'Answer to “play this move?”',
  correction: 'Correction',
  wake: 'Wake phrase',
};

const current = () => state.prompts[state.index];
const isFree = () =>
  ['move', 'wake+move'].includes(current()?.kind) && (isTestSet() ? current().free : $('mode').value === 'free');

function showPrompt() {
  const command = current();
  if (!command) {
    $('prompt-kind').textContent = 'Test script';
    $('prompt').textContent = 'All done — thank you!';
    $('prompt-hint').textContent = 'Every prompt in the test script is recorded for this speaker.';
    $('record').disabled = true;
    return;
  }
  $('record').disabled = false;
  const progress = isTestSet() ? ` · ${TEST_SIZE - state.prompts.length + state.index + 1} of ${TEST_SIZE}` : '';
  $('prompt-kind').textContent = KIND_LABELS[command.kind] + progress;
  if (isFree()) {
    const move = new Chess(command.fen).move(command.expect);
    const wake = command.kind === 'wake+move' ? 'Say the wake phrase, then: ' : '';
    $('prompt').textContent = `${wake}${describeMove(move)}`;
    $('prompt-hint').textContent = 'Say this move however you naturally would.';
  } else {
    $('prompt').textContent = command.text;
    $('prompt-hint').textContent = command.kind === 'reply' ? 'Say it as if answering the app.' : '';
  }
  $('review').hidden = true;
  $('timer').textContent = '0.0 s';
}

const normalize = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** An example of how the prompted move could be said, for the placeholder: "e6 to b8". */
function exampleFor(command) {
  const move = new Chess(command.fen).move(command.expect);
  const example = `${move.from} to ${move.to}`;
  return command.kind === 'wake+move' ? `make move ${example}` : example;
}

function showReview() {
  const { samples, heard } = state.clip;
  $('review').hidden = false;
  $('heard').textContent = heard[0] ?? '(nothing)';
  $('playback').src = URL.createObjectURL(new Blob([encodeWav(samples, SAMPLE_RATE)], { type: 'audio/wav' }));
  if (isFree()) {
    // Chrome's guess is a head start only if the app can read it; otherwise start empty.
    const guess = normalize(heard[0] ?? '');
    $('label').value = meansCommand(current(), guess) ? guess : '';
    $('label').placeholder = `Type what you said, e.g. “${exampleFor(current())}”`;
  } else {
    $('label').value = current().text;
    $('label').placeholder = '';
  }
  checkLabel();
  if (isFree()) $('label').focus();
}

function checkLabel() {
  const text = normalize($('label').value);
  const ok = meansCommand(current(), text);
  const tooShort = state.clip.samples.length < SAMPLE_RATE * 0.3;
  $('label-check').className = ok && !tooShort ? 'check-ok' : 'check-bad';
  let message;
  if (tooShort) message = '✗ The clip is (almost) silent — check the microphone and redo.';
  else if (ok) message = '✓ The app reads this transcript as intended. Press Enter to save.';
  else if (isFree() && !text) {
    message = 'Chrome misheard you — that’s fine, it’s saved as the v1 baseline. Type exactly what you said above.';
  } else {
    message = '✗ The app doesn’t read this as the prompted move — check the spelling of the squares (e.g. “e6 to b8”), or press R to redo.';
  }
  $('label-check').textContent = message;
  $('save').disabled = tooShort || !ok;
}
$('label').addEventListener('input', checkLabel);

async function save() {
  if ($('save').disabled) return;
  const command = current();
  const id = `${$('speaker').value.trim() || 'speaker'}-${Date.now().toString(36)}`;
  const clips = await state.folder.getDirectoryHandle('clips', { create: true });
  await writeFile(clips, `${id}.wav`, encodeWav(state.clip.samples, SAMPLE_RATE));
  const entry = {
    id,
    audio: `clips/${id}.wav`,
    text: normalize($('label').value),
    kind: command.kind,
    expect: command.expect,
    fen: command.fen,
    mode: isFree() ? 'free' : 'read',
    set: isTestSet() ? 'test' : 'extra',
    prompt: $('prompt').textContent,
    speaker: $('speaker').value.trim(),
    condition: $('condition').value.trim(),
    device: state.stream.getAudioTracks()[0].label,
    duration: +(state.clip.samples.length / SAMPLE_RATE).toFixed(2),
    webspeech: state.clip.heard,
    promptId: command.id,
    recordedAt: new Date().toISOString(),
  };
  state.manifest.push(entry);
  await writeFile(state.folder, 'manifest.jsonl', state.manifest.map((e) => JSON.stringify(e)).join('\n') + '\n');
  next();
  updateStats();
}

function next() {
  state.index += 1;
  if (state.index >= state.prompts.length && !isTestSet()) {
    state.seed += 1;
    state.prompts = generateCommands({ count: 500, seed: state.seed });
    state.index = 0;
  }
  state.clip = null;
  showPrompt();
}

function updateStats() {
  const mine = state.manifest.filter((e) => e.speaker === $('speaker').value.trim());
  const minutes = mine.reduce((sum, e) => sum + e.duration, 0) / 60;
  $('stats').textContent = `${mine.length} clips from this speaker (${minutes.toFixed(1)} min), ${state.manifest.length} in total.`;
}

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

const toggleRecording = () => (state.recording ? stopRecording() : startRecording());
$('record').addEventListener('click', toggleRecording);
$('save').addEventListener('click', save);
$('redo').addEventListener('click', () => {
  state.clip = null;
  $('review').hidden = true;
});
$('skip').addEventListener('click', next);
const reload = () => {
  if (!state.folder) return;
  loadPrompts();
  showPrompt();
  updateStats();
};
$('mode').addEventListener('change', reload);
$('speaker').addEventListener('change', reload);

window.addEventListener('keydown', (event) => {
  if (!state.folder || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  const typing = event.target instanceof HTMLInputElement;
  if (event.key === 'Enter' && state.clip && !state.recording) {
    event.preventDefault();
    save();
  } else if (typing) {
    return;
  } else if (event.key === ' ') {
    event.preventDefault();
    toggleRecording();
  } else if (event.key.toLowerCase() === 'r' && state.clip) {
    state.clip = null;
    $('review').hidden = true;
  } else if (event.key.toLowerCase() === 's' && !state.recording) {
    next();
  }
});
