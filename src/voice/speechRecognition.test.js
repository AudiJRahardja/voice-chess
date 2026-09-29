import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeSpeechError, getSpeechRecognition, listenContinuously, listenOnce } from './speechRecognition.js';

/** Minimal stand-in for the browser's SpeechRecognition. */
class FakeRecognition {
  static last = null;
  constructor() {
    FakeRecognition.last = this;
    this.start = vi.fn();
    this.stop = vi.fn();
    this.abort = vi.fn();
  }
}

/** A SpeechRecognitionEvent-like object: results is a list of lists of { transcript }. */
const resultEvent = (results) => ({
  results: results.map(({ alternatives, isFinal }) =>
    Object.assign(
      alternatives.map((transcript) => ({ transcript })),
      { isFinal },
    ),
  ),
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('getSpeechRecognition', () => {
  it('returns null when the browser has no speech recognition', () => {
    vi.stubGlobal('window', {});
    expect(getSpeechRecognition()).toBeNull();
  });

  it('finds the webkit-prefixed constructor', () => {
    vi.stubGlobal('window', { webkitSpeechRecognition: FakeRecognition });
    expect(getSpeechRecognition()).toBe(FakeRecognition);
  });
});

describe('listenOnce', () => {
  it('throws when unsupported', () => {
    vi.stubGlobal('window', {});
    expect(() => listenOnce({ onResult() {} })).toThrow(/not supported/);
  });

  it('configures a single-utterance recogniser with alternatives', () => {
    vi.stubGlobal('window', { SpeechRecognition: FakeRecognition });
    listenOnce({ onResult() {} });
    const r = FakeRecognition.last;
    expect(r).toMatchObject({ lang: 'en-US', continuous: false, interimResults: true, maxAlternatives: 5 });
    expect(r.start).toHaveBeenCalled();
  });

  it('reports interim text, then all final alternatives', () => {
    vi.stubGlobal('window', { SpeechRecognition: FakeRecognition });
    const onInterim = vi.fn();
    const onResult = vi.fn();
    const onEnd = vi.fn();
    listenOnce({ onInterim, onResult, onEnd });
    const r = FakeRecognition.last;

    r.onresult(resultEvent([{ alternatives: ['knight'], isFinal: false }]));
    expect(onInterim).toHaveBeenCalledWith('knight');
    expect(onResult).not.toHaveBeenCalled();

    r.onresult(resultEvent([{ alternatives: ['Knight at 3', 'knight f3'], isFinal: true }]));
    expect(onResult).toHaveBeenCalledWith(['Knight at 3', 'knight f3']);

    r.onend();
    expect(onEnd).toHaveBeenCalledWith(true);
  });

  it('tells onEnd when nothing was recognised', () => {
    vi.stubGlobal('window', { SpeechRecognition: FakeRecognition });
    const onEnd = vi.fn();
    const onError = vi.fn();
    listenOnce({ onResult() {}, onEnd, onError });
    FakeRecognition.last.onerror({ error: 'no-speech' });
    FakeRecognition.last.onend();
    expect(onError).toHaveBeenCalledWith('no-speech');
    expect(onEnd).toHaveBeenCalledWith(false);
  });

  it('exposes stop and abort', () => {
    vi.stubGlobal('window', { SpeechRecognition: FakeRecognition });
    const session = listenOnce({ onResult() {} });
    session.stop();
    session.abort();
    expect(FakeRecognition.last.stop).toHaveBeenCalled();
    expect(FakeRecognition.last.abort).toHaveBeenCalled();
  });
});

describe('listenContinuously', () => {
  const setup = () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', { SpeechRecognition: FakeRecognition });
    const handlers = { onResult: vi.fn(), onInterim: vi.fn(), onError: vi.fn() };
    const session = listenContinuously(handlers);
    return { session, handlers };
  };
  afterEach(() => vi.useRealTimers());

  it('delivers each finished utterance', () => {
    const { handlers } = setup();
    const r = FakeRecognition.last;
    expect(r.continuous).toBe(true);
    r.onresult({ resultIndex: 0, ...resultEvent([{ alternatives: ['make move'], isFinal: true }]) });
    r.onresult({
      resultIndex: 1,
      ...resultEvent([
        { alternatives: ['make move'], isFinal: true },
        { alternatives: ['knight'], isFinal: false },
      ]),
    });
    expect(handlers.onResult).toHaveBeenCalledTimes(1);
    expect(handlers.onResult).toHaveBeenCalledWith(['make move']);
    expect(handlers.onInterim).toHaveBeenLastCalledWith('knight');
  });

  it('restarts when the browser ends the session', () => {
    setup();
    const first = FakeRecognition.last;
    first.onend();
    vi.advanceTimersByTime(100);
    expect(FakeRecognition.last).not.toBe(first);
    expect(FakeRecognition.last.start).toHaveBeenCalled();
  });

  it('stays quiet while paused and picks up again on resume', () => {
    const { session, handlers } = setup();
    const first = FakeRecognition.last;
    session.pause();
    expect(first.abort).toHaveBeenCalled();
    first.onresult({ resultIndex: 0, ...resultEvent([{ alternatives: ['echo'], isFinal: true }]) });
    first.onend();
    vi.advanceTimersByTime(1000);
    expect(FakeRecognition.last).toBe(first);
    expect(handlers.onResult).not.toHaveBeenCalled();

    session.resume();
    expect(FakeRecognition.last).not.toBe(first);
  });

  it('gives up on a blocked microphone', () => {
    const { handlers } = setup();
    const first = FakeRecognition.last;
    first.onerror({ error: 'not-allowed' });
    first.onend();
    vi.advanceTimersByTime(10000);
    expect(handlers.onError).toHaveBeenCalledWith('not-allowed');
    expect(FakeRecognition.last).toBe(first);
  });

  it('gives up after repeated failures', () => {
    const { handlers } = setup();
    for (let i = 0; i < 5; i++) {
      FakeRecognition.last.onerror({ error: 'network' });
      FakeRecognition.last.onend();
      vi.advanceTimersByTime(60000);
    }
    expect(handlers.onError).toHaveBeenCalledWith('network');
  });

  it('stops for good', () => {
    const { session } = setup();
    const first = FakeRecognition.last;
    session.stop();
    first.onend();
    vi.advanceTimersByTime(1000);
    expect(FakeRecognition.last).toBe(first);
  });
});

describe('describeSpeechError', () => {
  it('stays silent for a deliberate abort', () => {
    expect(describeSpeechError('aborted')).toBeNull();
  });

  it.each(['no-speech', 'not-allowed', 'service-not-allowed', 'audio-capture', 'network', 'something-new'])(
    'explains %s',
    (code) => {
      expect(describeSpeechError(code)).toEqual(expect.any(String));
    },
  );
});
