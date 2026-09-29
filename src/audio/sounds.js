/**
 * sounds.js — board sounds, synthesised with the Web Audio API.
 *
 * No audio files: every sound is a few milliseconds of shaped noise and
 * tone, so there's nothing to download or license. A "knock" is a burst of
 * band-passed noise (the click of wood) over a sine whose pitch drops fast
 * (the body of the piece landing).
 */

let context = null;
let enabled = true;

/** Browsers only allow audio after a user gesture; call this from one (any click or key press). */
export function unlockAudio() {
  if (typeof window === 'undefined' || !window.AudioContext) return;
  context ??= new AudioContext();
  if (context.state === 'suspended') context.resume();
}

export function setSoundsEnabled(value) {
  enabled = value;
}

/**
 * Which sound a move makes. Checks and the end of the game matter most, so
 * they win over captures and castling.
 * @param {import('chess.js').Move} move
 * @param {{ inCheck: boolean, gameOver: boolean }} after the position after the move
 * @returns {'end'|'check'|'promote'|'castle'|'capture'|'move'}
 */
export function soundForMove(move, { inCheck, gameOver }) {
  if (gameOver) return 'end';
  if (inCheck) return 'check';
  if (move.promotion) return 'promote';
  if (move.flags.includes('k') || move.flags.includes('q')) return 'castle';
  if (move.captured) return 'capture';
  return 'move';
}

/**
 * @param {'move'|'capture'|'castle'|'check'|'promote'|'end'|'listening'|'error'} name
 * @param {{ opponent?: boolean }} [options] the opponent's moves sound a touch lower, as on most chess sites
 */
export function playSound(name, { opponent = false } = {}) {
  if (!enabled || !context || context.state !== 'running') return;
  const t = context.currentTime + 0.01;
  const pitch = opponent ? 0.85 : 1;

  switch (name) {
    case 'move':
      knock(t, { pitch });
      break;
    case 'capture':
      knock(t, { pitch: pitch * 1.25, gain: 1.3, click: 2600 });
      knock(t + 0.035, { pitch: pitch * 0.9, gain: 0.8 });
      break;
    case 'castle':
      knock(t, { pitch });
      knock(t + 0.11, { pitch: pitch * 0.92 });
      break;
    case 'check':
      knock(t, { pitch, gain: 1.1 });
      tone(t + 0.02, 988, 0.16, 0.12);
      break;
    case 'promote':
      knock(t, { pitch });
      tone(t + 0.05, 660, 0.09, 0.1);
      tone(t + 0.13, 990, 0.14, 0.1);
      break;
    case 'end':
      knock(t, { pitch });
      [523, 659, 784].forEach((freq, i) => tone(t + 0.12 + i * 0.12, freq, 0.35, 0.1));
      break;
    case 'listening':
      tone(t, 660, 0.08, 0.12);
      tone(t + 0.09, 880, 0.12, 0.12);
      break;
    case 'error':
      tone(t, 330, 0.1, 0.1);
      tone(t + 0.12, 247, 0.16, 0.1);
      break;
  }
}

function knock(start, { pitch = 1, gain = 1, click = 1900 } = {}) {
  // The click: 40 ms of noise through a band-pass filter.
  const length = Math.floor(context.sampleRate * 0.04);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  const noise = context.createBufferSource();
  noise.buffer = buffer;
  const band = context.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = click * pitch;
  band.Q.value = 1.2;
  const noiseGain = context.createGain();
  noiseGain.gain.value = 0.55 * gain;
  noise.connect(band).connect(noiseGain).connect(context.destination);
  noise.start(start);

  // The body: a quick downward pitch sweep.
  const body = context.createOscillator();
  body.type = 'sine';
  body.frequency.setValueAtTime(300 * pitch, start);
  body.frequency.exponentialRampToValueAtTime(110 * pitch, start + 0.07);
  const bodyGain = context.createGain();
  bodyGain.gain.setValueAtTime(0.0001, start);
  bodyGain.gain.exponentialRampToValueAtTime(0.45 * gain, start + 0.004);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.1);
  body.connect(bodyGain).connect(context.destination);
  body.start(start);
  body.stop(start + 0.12);
}

function tone(start, frequency, duration, volume) {
  const osc = context.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = frequency;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(context.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}
