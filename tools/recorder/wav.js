/** Mono 16-bit PCM WAV encoding for the recorder — the format the training pipeline reads. */

/**
 * @param {Float32Array} samples in [-1, 1]
 * @param {number} sampleRate
 * @returns {ArrayBuffer}
 */
export function encodeWav(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (offset, s) => [...s].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => {
    const clamped = Math.max(-1, Math.min(1, s));
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  });
  return buffer;
}

/** Joins recorded chunks into one buffer. */
export function concat(chunks) {
  const out = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/**
 * Trims leading/trailing silence, keeping `padSeconds` either side, so clips
 * don't carry the key press. Silence = below `threshold` peak in 10 ms frames.
 */
export function trimSilence(samples, sampleRate, { threshold = 0.02, padSeconds = 0.25 } = {}) {
  const frame = Math.round(sampleRate / 100);
  const loud = (i) => {
    let peak = 0;
    for (let j = i; j < Math.min(i + frame, samples.length); j++) peak = Math.max(peak, Math.abs(samples[j]));
    return peak >= threshold;
  };
  let start = 0;
  while (start < samples.length && !loud(start)) start += frame;
  if (start >= samples.length) return samples.subarray(0, 0);
  let end = samples.length - frame;
  while (end > start && !loud(end)) end -= frame;
  const pad = Math.round(padSeconds * sampleRate);
  return samples.subarray(Math.max(0, start - pad), Math.min(samples.length, end + frame + pad));
}
