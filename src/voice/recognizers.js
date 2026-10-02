/**
 * The two speech engines behind one interface (listenOnce / listenContinuously,
 * delivering transcripts as string[] alternatives), so everything after the
 * transcript — interpret.js, conversation.js — is the same for both.
 *
 *   'on-device'  v2: Voice Chess's own fine-tuned Whisper + wake-word model,
 *                running in the browser (ml/, src/voice/ondevice/)
 *   'browser'    v1: the browser's Web Speech API (in Chrome, Google's servers)
 */
import * as onDevice from './ondevice/onDeviceRecognizer.js';
import * as webSpeech from './speechRecognition.js';

export const ENGINES = {
  'on-device': {
    id: 'on-device',
    label: 'On-device (Voice Chess model)',
    supported: () => onDevice.isOnDeviceSupported(),
    listenOnce: onDevice.listenOnce,
    listenContinuously: onDevice.listenContinuously,
    /** Detects the wake word in the audio itself (see onDeviceRecognizer.js). */
    acousticWake: true,
  },
  browser: {
    id: 'browser',
    label: 'Browser (Web Speech API)',
    supported: () => webSpeech.getSpeechRecognition() !== null,
    listenOnce: webSpeech.listenOnce,
    listenContinuously: webSpeech.listenContinuously,
    acousticWake: false,
  },
};

/** The engine to use when the player hasn't chosen one: our own model wherever it can run. */
export function defaultEngine() {
  if (ENGINES['on-device'].supported()) return 'on-device';
  return 'browser';
}

/** The chosen engine, or the other one if the chosen one can't run here. */
export function resolveEngine(id) {
  const chosen = ENGINES[id] ?? ENGINES[defaultEngine()];
  if (chosen.supported()) return chosen;
  return Object.values(ENGINES).find((e) => e.supported()) ?? chosen;
}
