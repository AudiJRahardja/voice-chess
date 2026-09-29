/**
 * speechOutput.js — speaks prompts aloud with the browser's speech synthesis.
 * Works offline and in every major browser; degrades to silence where absent.
 */

const synth = () => (typeof window !== 'undefined' ? window.speechSynthesis : undefined);

// Chrome can garbage-collect an utterance mid-sentence and never fire 'end'; holding a reference prevents that.
const speaking = new Set();

/**
 * Speaks text, cancelling anything already being said. Resolves when
 * speaking is finished — the caller turns the microphone back on then, so
 * the app doesn't hear itself.
 * @param {string} text
 * @returns {Promise<void>}
 */
export function speak(text) {
  const speech = synth();
  if (!speech || !text) return Promise.resolve();
  speech.cancel();

  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = 1.1;
    speaking.add(utterance);

    // Safety net in case 'end' never fires: roughly the time it takes to say the words, plus a margin.
    const fallback = setTimeout(done, 1500 + text.length * 90);
    function done() {
      clearTimeout(fallback);
      speaking.delete(utterance);
      resolve();
    }
    utterance.onend = done;
    utterance.onerror = done;
    speech.speak(utterance);
  });
}

export function stopSpeaking() {
  synth()?.cancel();
}
