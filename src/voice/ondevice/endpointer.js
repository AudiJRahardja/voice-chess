/**
 * endpointer.js — finds where an utterance starts and ends in a stream of
 * microphone samples, by loudness against an adaptive noise floor.
 *
 * Whisper transcribes a finished clip, so the on-device engine needs to know
 * when the player has stopped talking. Chess commands are short and said
 * deliberately, so a simple energy detector is enough: speech starts when the
 * level rises well above the room's noise, and ends after a pause.
 *
 * Pure (no Web Audio), so it's tested with synthetic signals.
 */

const DEFAULTS = {
  sampleRate: 16000,
  frameMs: 20,
  /** Speech must be this many times louder than the noise floor (≈ +10 dB)… */
  ratio: 3.2,
  /** …and at least this loud, so a silent room's tiny floor doesn't make everything "speech". */
  minLevel: 0.008,
  /** Loud frames needed before it counts as speech (ignores clicks and taps). */
  startMs: 120,
  /** Quiet needed after speech to call the utterance finished. */
  endMs: 650,
  /** Audio kept from before the detected start, so the first consonant isn't cut. */
  prerollMs: 300,
  /** Give up waiting for speech after this long (push to talk only). */
  noSpeechMs: 6000,
  /** Hard cap on an utterance. */
  maxMs: 8000,
};

const rms = (frame) => {
  let sum = 0;
  for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
  return Math.sqrt(sum / Math.max(1, frame.length));
};

export class Endpointer {
  /** @param {Partial<typeof DEFAULTS> & { waitForever?: boolean }} [options] */
  constructor(options = {}) {
    this.o = { ...DEFAULTS, ...options };
    this.frameSize = Math.round((this.o.sampleRate * this.o.frameMs) / 1000);
    this.reset();
  }

  reset() {
    this.pending = new Float32Array(0);
    this.noise = null;
    this.state = 'waiting'; // waiting -> speaking -> done
    this.loudMs = 0;
    this.quietMs = 0;
    this.elapsedMs = 0;
    this.preroll = [];
    this.utterance = [];
  }

  /** Current level and noise floor, for a meter. */
  get levels() {
    return { noise: this.noise ?? 0, threshold: this.threshold };
  }

  get threshold() {
    return Math.max(this.o.minLevel, (this.noise ?? 0) * this.o.ratio);
  }

  /**
   * Feeds samples (any block size).
   * @returns {null | { type: 'start' } | { type: 'end', audio: Float32Array } | { type: 'no-speech' }}
   *   the first event in this block, if any
   */
  push(samples) {
    const joined = new Float32Array(this.pending.length + samples.length);
    joined.set(this.pending);
    joined.set(samples, this.pending.length);
    let event = null;
    let offset = 0;
    for (; offset + this.frameSize <= joined.length; offset += this.frameSize) {
      const e = this.frame(joined.slice(offset, offset + this.frameSize));
      if (e && !event) event = e;
      if (this.state === 'done') {
        offset += this.frameSize;
        break;
      }
    }
    this.pending = joined.slice(offset);
    return event;
  }

  frame(frame) {
    if (this.state === 'done') return null;
    const level = rms(frame);
    const { frameMs } = this.o;
    this.elapsedMs += frameMs;

    if (this.state === 'waiting') {
      const loud = this.noise !== null && level > this.threshold;
      // Track the room's noise only while nobody is talking: fast down, slow up.
      if (!loud) this.noise = this.noise === null ? level : level < this.noise ? level : this.noise * 0.98 + level * 0.02;
      this.preroll.push(frame);
      const keep = Math.ceil(this.o.prerollMs / frameMs) + Math.ceil(this.o.startMs / frameMs);
      if (this.preroll.length > keep) this.preroll.shift();
      this.loudMs = loud ? this.loudMs + frameMs : 0;
      if (this.loudMs >= this.o.startMs) {
        this.state = 'speaking';
        this.utterance = [...this.preroll];
        this.quietMs = 0;
        this.speechMs = this.loudMs;
        return { type: 'start' };
      }
      if (!this.o.waitForever && this.elapsedMs >= this.o.noSpeechMs) {
        this.state = 'done';
        return { type: 'no-speech' };
      }
      return null;
    }

    // speaking
    this.utterance.push(frame);
    this.speechMs += frameMs;
    this.quietMs = level > this.threshold ? 0 : this.quietMs + frameMs;
    if (this.quietMs >= this.o.endMs || this.speechMs >= this.o.maxMs) return this.finish();
    return null;
  }

  /** Ends the utterance now (push-to-talk button released). */
  finish() {
    if (this.state === 'done') return null;
    const wasSpeaking = this.state === 'speaking';
    this.state = 'done';
    if (!wasSpeaking) return { type: 'no-speech' };
    const total = this.utterance.reduce((n, f) => n + f.length, 0);
    const audio = new Float32Array(total);
    let at = 0;
    for (const f of this.utterance) {
      audio.set(f, at);
      at += f.length;
    }
    return { type: 'end', audio };
  }
}
