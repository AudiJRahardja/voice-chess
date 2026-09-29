/**
 * speechRecognition.js — thin adapter over the browser's Web Speech API.
 *
 * Listens for one utterance and hands back the recogniser's alternatives
 * (most likely first). Everything after that is plain strings, handled by
 * interpret.js exactly like typed input.
 */

/** The browser's SpeechRecognition constructor, or null where unsupported (e.g. Firefox). */
export function getSpeechRecognition() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

/** How many guesses to ask for per utterance; runners-up often rescue a misheard square. */
const MAX_ALTERNATIVES = 5;

/**
 * Starts listening for a single spoken command.
 *
 * @param {{
 *   lang?: string,
 *   onInterim?: (text: string) => void,
 *   onResult: (alternatives: string[]) => void,
 *   onError?: (code: string) => void,
 *   onEnd?: (gotResult: boolean) => void,
 * }} handlers
 * @returns {{ stop: () => void, abort: () => void }} stop() finishes and
 *   delivers what was heard so far; abort() discards it.
 */
export function listenOnce({ lang = 'en-US', onInterim, onResult, onError, onEnd }) {
  const Recognition = getSpeechRecognition();
  if (!Recognition) throw new Error('Speech recognition is not supported in this browser.');

  const recognition = new Recognition();
  recognition.lang = lang;
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = MAX_ALTERNATIVES;

  let gotResult = false;

  recognition.onresult = (event) => {
    const result = event.results[event.results.length - 1];
    if (result.isFinal) {
      gotResult = true;
      onResult(Array.from(result, (alternative) => alternative.transcript));
    } else {
      onInterim?.(Array.from(event.results, (r) => r[0].transcript).join(' '));
    }
  };
  recognition.onerror = (event) => onError?.(event.error);
  recognition.onend = () => onEnd?.(gotResult);

  recognition.start();
  return { stop: () => recognition.stop(), abort: () => recognition.abort() };
}

/**
 * Plain-English explanation of a SpeechRecognition error code, or null for
 * errors the user doesn't need to hear about.
 * @param {string} code SpeechRecognitionErrorEvent.error
 */
export function describeSpeechError(code) {
  switch (code) {
    case 'aborted':
      return null;
    case 'no-speech':
      return 'I didn’t hear anything. Press the microphone button and say your move.';
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone access is blocked. Allow it in your browser’s site settings, or type your move instead.';
    case 'audio-capture':
      return 'No microphone was found. Check that one is connected, or type your move instead.';
    case 'network':
      return 'Speech recognition needs an internet connection in this browser. You can still type your move.';
    case 'language-not-supported':
      return 'Speech recognition doesn’t support English in this browser.';
    default:
      return 'Speech recognition stopped unexpectedly. Please try again.';
  }
}
