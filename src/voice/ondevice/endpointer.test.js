import { describe, expect, it } from 'vitest';
import { Endpointer } from './endpointer.js';

const RATE = 16000;
const seconds = (s) => Math.round(s * RATE);
/** Low hiss at `noise`, with a 440 Hz "voice" of amplitude `voice` between `from` and `to` seconds. */
function signal({ total, from = null, to = null, noise = 0.002, voice = 0.2, seed = 1 }) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const out = new Float32Array(seconds(total));
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    out[i] = rand() * noise + (from !== null && t >= from && t < to ? Math.sin(2 * Math.PI * 440 * t) * voice : 0);
  }
  return out;
}

/** Feeds a signal in 128-sample blocks (the AudioWorklet block size) and collects events. */
function run(endpointer, samples) {
  const events = [];
  for (let i = 0; i < samples.length; i += 128) {
    const e = endpointer.push(samples.subarray(i, i + 128));
    if (e) events.push(e);
  }
  return events;
}

describe('Endpointer', () => {
  it('finds an utterance between silences, keeping a little audio before it', () => {
    const events = run(new Endpointer(), signal({ total: 3, from: 1, to: 1.8 }));
    expect(events.map((e) => e.type)).toEqual(['start', 'end']);
    const { audio } = events[1];
    // ~0.8 s of speech + up to ~0.4 s before it + the 0.65 s pause that ended it
    expect(audio.length / RATE).toBeGreaterThan(1.3);
    expect(audio.length / RATE).toBeLessThan(2.0);
  });

  it('adapts to a noisy room', () => {
    const events = run(new Endpointer(), signal({ total: 3, from: 1, to: 1.6, noise: 0.03, voice: 0.3 }));
    expect(events.map((e) => e.type)).toEqual(['start', 'end']);
  });

  it('ignores a click shorter than the start time', () => {
    const events = run(new Endpointer(), signal({ total: 2, from: 1, to: 1.05 }));
    expect(events).toEqual([]);
  });

  it('gives up when nobody speaks, unless told to wait', () => {
    const quiet = signal({ total: 7 });
    expect(run(new Endpointer(), quiet).map((e) => e.type)).toEqual(['no-speech']);
    expect(run(new Endpointer({ waitForever: true }), quiet)).toEqual([]);
  });

  it('cuts off an utterance that never pauses', () => {
    const events = run(new Endpointer({ maxMs: 2000 }), signal({ total: 4, from: 0.5, to: 4 }));
    expect(events.map((e) => e.type)).toEqual(['start', 'end']);
    expect(events[1].audio.length / RATE).toBeLessThan(2.6);
  });

  it('finish() ends early: with the audio if speech started, otherwise no-speech', () => {
    const talking = new Endpointer();
    run(talking, signal({ total: 1.5, from: 0.8, to: 1.5 }));
    expect(talking.finish().type).toBe('end');
    const silent = new Endpointer();
    run(silent, signal({ total: 1 }));
    expect(silent.finish()).toEqual({ type: 'no-speech' });
  });
});
