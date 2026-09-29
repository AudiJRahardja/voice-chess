import { useCallback, useEffect, useRef, useState } from 'react';
import { describeSpeechError, getSpeechRecognition, listenOnce } from '../voice/speechRecognition.js';

/**
 * Microphone as a transcript source: press to listen for one command, get
 * the recogniser's alternatives back through onResult.
 *
 * @param {{ onResult: (alternatives: string[]) => void }} options
 * @returns {{
 *   supported: boolean,
 *   listening: boolean,
 *   interim: string,
 *   error: string | null,
 *   start: () => void,
 *   stop: () => void,
 *   toggle: () => void,
 * }}
 */
export function useSpeechInput({ onResult }) {
  const [supported] = useState(() => getSpeechRecognition() !== null);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState(null);
  const session = useRef(null);

  // Results arrive after the render that started listening; always call the latest handler.
  const onResultRef = useRef(onResult);
  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  const start = useCallback(() => {
    if (!supported || session.current) return;
    setError(null);
    setInterim('');
    let errored = false;
    try {
      session.current = listenOnce({
        onInterim: setInterim,
        onResult: (alternatives) => {
          setInterim('');
          onResultRef.current(alternatives);
        },
        onError: (code) => {
          errored = true;
          setError(describeSpeechError(code));
        },
        onEnd: (gotResult) => {
          session.current = null;
          setListening(false);
          setInterim('');
          if (!gotResult && !errored) setError('I didn’t catch that. Please try again.');
        },
      });
      setListening(true);
    } catch {
      session.current = null;
      setError('Couldn’t start the microphone. Please try again, or type your move.');
    }
  }, [supported]);

  const stop = useCallback(() => session.current?.stop(), []);
  const toggle = useCallback(() => (session.current ? stop() : start()), [start, stop]);

  useEffect(() => () => session.current?.abort(), []);

  return { supported, listening, interim, error, start, stop, toggle };
}
