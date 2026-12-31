import { audioContext } from '../../core/audio';
import { noiseFor } from '../building/ballPitSound';

/** The Penguin House's sounds, each a small quiet one. */
export function playPenguinSplash(hard: number): void {
  const ctx = audioContext();
  if (!ctx || hard < 0.05) return;
  const at = ctx.currentTime + 0.01;
  const long = 0.12 + hard * 0.12;
  const source = ctx.createBufferSource();
  source.buffer = noiseFor(ctx);
  const tone = ctx.createBiquadFilter();
  tone.type = 'bandpass';
  tone.Q.value = 0.8;
  tone.frequency.setValueAtTime(1500, at);
  tone.frequency.exponentialRampToValueAtTime(380, at + long);
  const level = ctx.createGain();
  level.gain.setValueAtTime(0.0001, at);
  level.gain.linearRampToValueAtTime(0.05 * hard, at + 0.012);
  level.gain.exponentialRampToValueAtTime(0.0004, at + long);
  source.connect(tone).connect(level).connect(ctx.destination);
  source.start(at);
  source.stop(at + long);
}

function chirp(from: number, to: number, after: number, long: number, gain: number, type: OscillatorType = 'triangle'): void {
  const ctx = audioContext();
  if (!ctx) return;
  const at = ctx.currentTime + 0.01 + after;
  const voice = ctx.createOscillator();
  voice.type = type;
  voice.frequency.setValueAtTime(from, at);
  voice.frequency.exponentialRampToValueAtTime(to, at + long);
  const level = ctx.createGain();
  level.gain.setValueAtTime(0.0001, at);
  level.gain.linearRampToValueAtTime(gain, at + 0.015);
  level.gain.exponentialRampToValueAtTime(0.0004, at + long);
  voice.connect(level).connect(ctx.destination);
  voice.start(at);
  voice.stop(at + long + 0.02);
}

/** "Meep!": a small one is higher. */
export function playMeep(tall: number): void {
  const note = 620 / tall;
  chirp(note, note * 1.35, 0, 0.09, 0.03);
  chirp(note * 1.2, note * 0.95, 0.1, 0.12, 0.028);
}

/** The bell that says it is feeding time. */
export function playFeedingBell(): void {
  for (const [i, note] of [784, 988, 784].entries()) chirp(note, note * 0.995, i * 0.28, 0.5, 0.035, 'sine');
}

/** A drop lands. */
export function playPlink(near: number, own: number): void {
  chirp(1150 + own * 700, 1700 + own * 900, 0, 0.07, 0.011 * near, 'sine');
}

/** The snow machine lets go a puff. */
export function playPuff(near: number): void {
  const ctx = audioContext();
  if (!ctx) return;
  const at = ctx.currentTime + 0.01;
  const source = ctx.createBufferSource();
  source.buffer = noiseFor(ctx);
  source.loop = true;
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.setValueAtTime(900, at);
  tone.frequency.exponentialRampToValueAtTime(420, at + 1.4);
  const level = ctx.createGain();
  level.gain.setValueAtTime(0.0001, at);
  level.gain.linearRampToValueAtTime(0.03 * near, at + 0.12);
  level.gain.exponentialRampToValueAtTime(0.0004, at + 1.5);
  source.connect(tone).connect(level).connect(ctx.destination);
  source.start(at);
  source.stop(at + 1.55);
}
