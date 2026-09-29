import { useCallback, useEffect, useRef, useState } from 'react';
import { playSound } from '../audio/sounds.js';
import { speak, stopSpeaking } from '../voice/speechOutput.js';
import {
  describeSpeechError,
  getSpeechRecognition,
  listenContinuously,
  listenOnce,
} from '../voice/speechRecognition.js';

/** After "make move", how long the app listens for the move without needing the wake phrase again. */
const AWAKE_MS = 10000;

/** Outcomes that ask the player something, so the app should listen for the answer. */
const QUESTIONS = new Set(['confirm', 'choose', 'unclear-answer', 'cancelled']);
const FAILURES = new Set(['illegal', 'unrecognized', 'not-your-turn', 'error']);

/**
 * The microphone, the speaker, and the turn-taking between them.
 *
 * Two ways to listen:
 *  - push to talk: press the button, say one thing. When the app asks a
 *    question it listens for the answer by itself, so a whole move is one press.
 *  - hands-free: always listening. Say "make move" (with or without the move
 *    in the same breath); answers to the app's questions need no wake phrase.
 *
 * Whenever the app speaks, the microphone pauses, so it never hears itself.
 *
 * @param {{
 *   commands: ReturnType<typeof import('./useMoveCommands.js').useMoveCommands>,
 *   handsFree: boolean,
 *   speakPrompts: boolean,
 *   onHandsFreeFailed: () => void,
 * }} options
 */
export function useVoiceControl({ commands, handsFree, speakPrompts, onHandsFreeFailed }) {
  const [supported] = useState(() => getSpeechRecognition() !== null);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState(null);
  const [awake, setAwake] = useState(false);

  const once = useRef(null);
  const listenAgain = useRef(false);
  const continuous = useRef(null);
  const sayToken = useRef(0);
  const awakeRef = useRef(false);
  const awakeTimer = useRef(null);

  const setAwakeFor = useCallback((on) => {
    clearTimeout(awakeTimer.current);
    awakeRef.current = on;
    setAwake(on);
    if (on) awakeTimer.current = setTimeout(() => setAwakeFor(false), AWAKE_MS);
  }, []);

  // Results arrive in callbacks created earlier; route them to the latest render's handler.
  const onUtterance = useRef(null);

  const listen = useCallback(() => {
    if (!supported) return;
    // The previous session is still closing; the browser allows only one at a time.
    if (once.current) {
      listenAgain.current = true;
      return;
    }
    setError(null);
    setInterim('');
    let failed = false;
    let aborted = false;
    try {
      const session = listenOnce({
        onInterim: setInterim,
        onResult: (alternatives) => {
          setInterim('');
          onUtterance.current(alternatives);
        },
        onError: (code) => {
          failed = true;
          if (!aborted) setError(describeSpeechError(code));
        },
        onEnd: (gotResult) => {
          if (once.current === handle) once.current = null;
          setListening(false);
          setInterim('');
          if (!gotResult && !failed && !aborted) setError('I didn’t catch that. Please try again.');
          if (listenAgain.current) {
            listenAgain.current = false;
            listenRef.current();
          }
        },
      });
      const handle = {
        stop: session.stop,
        abort: () => {
          aborted = true;
          session.abort();
        },
      };
      once.current = handle;
      setListening(true);
    } catch {
      once.current = null;
      setError('Couldn’t start the microphone. Please try again, or type your move.');
    }
  }, [supported]);

  const listenRef = useRef(listen);
  listenRef.current = listen;

  const stopListening = useCallback(() => once.current?.stop(), []);

  /** Says text with the microphone paused, then runs `then` (unless something newer was said meanwhile). */
  const say = useCallback(
    async (text, then) => {
      const token = ++sayToken.current;
      if (speakPrompts && text) {
        continuous.current?.pause();
        once.current?.abort();
        await speak(text);
        if (token !== sayToken.current) return;
        continuous.current?.resume();
      }
      then?.();
    },
    [speakPrompts],
  );

  onUtterance.current = (alternatives) => {
    const outcome = commands.handle(alternatives, { source: 'voice', needsWake: handsFree && !awakeRef.current });
    if (outcome.type === 'ignored') return;
    if (outcome.type === 'wake') {
      playSound('listening');
      setAwakeFor(true);
      return;
    }
    setAwakeFor(false);
    if (FAILURES.has(outcome.type)) playSound('error');

    say(outcome.say, () => {
      if (handsFree) {
        // Let the player retry without repeating the wake phrase. (Questions don't need it anyway.)
        if (outcome.type === 'cancelled' || FAILURES.has(outcome.type)) setAwakeFor(true);
      } else if (QUESTIONS.has(outcome.type)) {
        listen();
      }
    });
  };

  // Hands-free: one long-running session for as long as the mode is on.
  useEffect(() => {
    if (!supported || !handsFree) return undefined;
    setError(null);
    once.current?.abort();
    const session = listenContinuously({
      onInterim: setInterim,
      onResult: (alternatives) => onUtterance.current(alternatives),
      onError: (code) => {
        setError(describeSpeechError(code));
        onHandsFreeFailed();
      },
    });
    continuous.current = session;
    return () => {
      session.stop();
      continuous.current = null;
      setInterim('');
      setAwakeFor(false);
    };
  }, [supported, handsFree, onHandsFreeFailed, setAwakeFor]);

  // Leaving the page (or hot reload): release the microphone and stop talking.
  useEffect(
    () => () => {
      once.current?.abort();
      stopSpeaking();
      clearTimeout(awakeTimer.current);
    },
    [],
  );

  /** A button was clicked instead of answering by voice: stop talking and listening. */
  const interrupt = useCallback(() => {
    sayToken.current++;
    listenAgain.current = false;
    stopSpeaking();
    once.current?.abort();
    continuous.current?.resume();
  }, []);

  return {
    supported,
    listening,
    interim,
    error,
    awake,
    listen,
    stopListening,
    toggle: () => (once.current ? stopListening() : listen()),
    interrupt,
  };
}
