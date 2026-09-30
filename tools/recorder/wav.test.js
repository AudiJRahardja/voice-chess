import { describe, expect, it } from 'vitest';
import { concat, encodeWav, trimSilence } from './wav.js';

describe('encodeWav', () => {
  it('writes a 16 kHz mono 16-bit PCM header and samples', () => {
    const view = new DataView(encodeWav(new Float32Array([0, 1, -1, 0.5]), 16000));
    const tag = (at) => String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(at + i)));
    expect(tag(0)).toBe('RIFF');
    expect(tag(8)).toBe('WAVE');
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(8);
    expect([0, 1, 2, 3].map((i) => view.getInt16(44 + i * 2, true))).toEqual([0, 32767, -32768, 16383]);
  });
});

describe('trimSilence', () => {
  const rate = 1000; // 10-sample frames
  const clip = concat([new Float32Array(500), new Float32Array(200).fill(0.5), new Float32Array(500)]);

  it('keeps the loud part plus padding', () => {
    const trimmed = trimSilence(clip, rate, { padSeconds: 0.1 });
    expect(trimmed.length).toBe(400);
    expect(trimmed[100]).toBe(0.5);
  });

  it('returns nothing for a silent clip', () => {
    expect(trimSilence(new Float32Array(1000), rate).length).toBe(0);
  });
});
