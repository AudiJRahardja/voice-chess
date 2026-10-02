import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { playSound } from '../audio/sounds.js';
import { speak, stopSpeaking } from '../voice/speechOutput.js';
import { onModelStatus, preloadOnDevice } from '../voice/ondevice/onDeviceRecognizer.js';
import { resolveEngine } from '../voice/recognizers.js';
import { describeSpeechError } from '../voice/speechRecognition.js';

/** After "make move", how long the app listens for the move without needing the wake phrase again. */
const AWAKE_MS = 10000;

/** Outcomes that ask the player something, so the app should listen for the answer. */
const QUESTIONS = new Set(['confirm', 'choose', 'unclear-answer', 'cancelled', 'confirm-action']);
const FAILURES = new Set(['illegal', 'unrecognized', 'not-your-turn', 'error']);
/** Outcomes after which the player will likely say something else straight away. */
const FOLLOW_UPS = new Set(['answer', 'repeat', ...FAILURES]);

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
 * Two engines (see recognizers.js): the on-device Voice Chess model (v2) or
 * the browser's Web Speech API (v1). With the on-device engine, the wake word
 * is detected in the audio, and speech is only transcribed when it's
 * addressed to the app.
 *
 * @param {{
 *   commands: ReturnType<typeof import('./useMoveCommands.js').useMoveCommands>,
 *   handsFree: boolean,
 *   speakPrompts: boolean,
 *   announceMoves: boolean,
 *   onHandsFreeFailed: () => void,
 *   engine?: 'on-device' | 'browser',
 * }} options
 */
export function useVoiceControl({ commands, handsFree, speakPrompts, announceMoves, onHandsFreeFailed, engine }) {
  const recognizer = useMemo(() => resolveEngine(engine), [engine]);
  const supported = recognizer.supported();
  const [model, setModel] = useState(null);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState(null);
  const [awake, setAwake] = useState(false);

  const once = useRef(null);
  const listenAgain = useRef(false);
  const continuous = useRef(null);
  const sayToken = useRef(0);
  const lastMessage = useRef('');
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
      const session = recognizer.listenOnce({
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
  }, [supported, recognizer]);

  const listenRef = useRef(listen);
  listenRef.current = listen;

  const stopListening = useCallback(() => once.current?.stop(), []);

  /**
   * Says text with the microphone paused, then runs `then` (unless something
   * newer was said meanwhile). With nothing to say, runs `then` at once.
   */
  const say = useCallback(async (text, then) => {
    const token = ++sayToken.current;
    if (text) {
      continuous.current?.pause();
      once.current?.abort();
      await speak(text);
      if (token !== sayToken.current) return;
      continuous.current?.resume();
    }
    then?.();
  }, []);

  /** Runs an utterance (or typed/keyboard request) through the conversation, and speaks the reply. */
  const process = (alternatives, { source, needsWake = false }) => {
    const outcome = commands.handle(alternatives, { source, needsWake });
    if (outcome.type === 'ignored') return;
    if (outcome.type === 'wake') {
      playSound('listening');
      setAwakeFor(true);
      return;
    }
    setAwakeFor(false);
    if (FAILURES.has(outcome.type)) playSound('error');

    // "Repeat" is an explicit request, so it's spoken even with spoken prompts off.
    const text = outcome.type === 'repeat' ? lastMessage.current || 'There’s nothing to repeat yet.' : outcome.say;
    if (outcome.type !== 'repeat' && text) lastMessage.current = text;
    const spoken = outcome.type === 'repeat' || speakPrompts ? text : '';

    say(spoken, () => {
      // A reply to a side question leaves the earlier question (if any) still open.
      const stillAsking = QUESTIONS.has(outcome.type) || (FOLLOW_UPS.has(outcome.type) && Boolean(commands.pending));
      if (handsFree) {
        // Let the player follow up or retry without repeating the wake phrase. (Answers never need it.)
        if (!stillAsking && (FOLLOW_UPS.has(outcome.type) || outcome.type === 'cancelled')) setAwakeFor(true);
      } else if (source === 'voice' && stillAsking) {
        listen();
      }
    });
  };

  onUtterance.current = (alternatives) => process(alternatives, { source: 'voice', needsWake: handsFree && !awakeRef.current });

  /** Reads out something that happened on the board (Stockfish's move, the result), if enabled. */
  const announce = useCallback(
    (text) => {
      if (!text) return;
      lastMessage.current = text;
      if (announceMoves) say(text);
    },
    [announceMoves, say],
  );

  // Hands-free: one long-running session for as long as the mode is on.
  useEffect(() => {
    if (!supported || !handsFree) return undefined;
    setError(null);
    once.current?.abort();
    const session = recognizer.listenContinuously({
      onInterim: setInterim,
      onResult: (alternatives) => onUtterance.current(alternatives),
      // On-device: the wake-word model heard "make move" — respond at once, before any transcript.
      onWake: () => {
        playSound('listening');
        setAwakeFor(true);
      },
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
  }, [supported, recognizer, handsFree, onHandsFreeFailed, setAwakeFor]);

  // On-device hands-free only transcribes speech meant for the app: after the wake word, or answers.
  const expectingSpeech = awake || Boolean(commands.pending);
  useEffect(() => {
    continuous.current?.setActive?.(expectingSpeech);
  }, [expectingSpeech, handsFree, recognizer]);

  // On-device: fetch the model in the background, and report its progress.
  useEffect(() => {
    if (recognizer.id !== 'on-device' || !supported) {
      setModel(null);
      return undefined;
    }
    const unsubscribe = onModelStatus(setModel);
    const timer = setTimeout(() => preloadOnDevice({ wake: handsFree }), 1000);
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [recognizer, supported, handsFree]);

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
    engine: recognizer.id,
    /** On-device model status ({ asr, wake, progress, error }), or null for the browser engine. */
    model,
    listening,
    interim,
    error,
    awake,
    listen,
    stopListening,
    toggle: () => (once.current ? stopListening() : listen()),
    interrupt,
    announce,
    /** Keyboard shortcut for the microphone: push to talk, or in hands-free mode, the same as saying "make move". */
    activate: () => {
      if (!handsFree) return once.current ? stopListening() : listen();
      playSound('listening');
      setAwakeFor(true);
    },
    /** Asks something as if typed, but speaks the reply — for keyboard shortcuts. */
    ask: (text) => process([text], { source: 'typed' }),
  };
}
