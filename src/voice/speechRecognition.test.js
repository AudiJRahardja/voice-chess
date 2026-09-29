import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeSpeechError, getSpeechRecognition, listenOnce } from './speechRecognition.js';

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
