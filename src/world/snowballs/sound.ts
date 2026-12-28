import { audioContext } from '../../core/audio';
import { noiseFor } from '../building/ballPitSound';

/** Snow's two sounds, both of soft noise: the crunch of a hand going into it, and the "pff" of a ball breaking on something. `volume` 0..1. */
export function playSnow(what: 'scoop' | 'splat', volume: number): void {
  if (volume < 0.01) return;
  const ctx = audioContext();
  if (!ctx) return;
  const { from, to, seconds, gain } = SOUNDS[what];
  const at = ctx.currentTime + 0.01;
  const source = ctx.createBufferSource();
  source.buffer = noiseFor(ctx);
  const muffle = ctx.createBiquadFilter();
  muffle.type = 'lowpass';
  muffle.frequency.setValueAtTime(from, at);
  muffle.frequency.exponentialRampToValueAtTime(to, at + seconds);
  const level = ctx.createGain();
  level.gain.setValueAtTime(0, at);
  level.gain.linearRampToValueAtTime(gain * volume, at + 0.008);
  level.gain.exponentialRampToValueAtTime(0.0005, at + seconds);
  source.connect(muffle).connect(level).connect(ctx.destination);
  source.start(at);
  source.stop(at + seconds);
}

const SOUNDS = {
  scoop: { from: 2600, to: 900, seconds: 0.16, gain: 0.03 },
  splat: { from: 1500, to: 220, seconds: 0.2, gain: 0.09 },
} as const;
