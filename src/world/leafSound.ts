import { audioContext } from '../core/audio';
import { noiseFor } from './building/ballPitSound';

/**
 * **Leaves brushed through**: a soft rustle, the ball pit's own scuff of noise
 * (`building/ballPitSound.ts`) heard higher and thinner, in two or three quick
 * strokes. Quieter than the scuff: she may walk through a lot of bushes.
 */
const RUSTLE_GAIN = 0.045;
/** Strokes in one rustle, seconds after its start, and how loud each is. */
const STROKES = [
  [0, 1],
  [0.055, 0.55],
  [0.12, 0.75],
] as const;

/** How many rustles have been played, for whoever measures. */
export const leafSounds = { rustles: 0 };

/** **A rustle, now**, `volume` 0..1. Silent where there is no Web Audio, or before her first tap. */
export function playRustle(volume: number): void {
  if (volume < 0.02) return;
  const ctx = audioContext();
  if (!ctx) return;
  scheduleRustle(ctx, ctx.destination, ctx.currentTime + 0.01, Math.min(1, volume), leafSounds.rustles);
  leafSounds.rustles += 1;
}

/** Lays one rustle into `ctx` from `at`; `turn` varies it, so a walk through leaves is not one sound over and over. Returns when it ends. */
export function scheduleRustle(ctx: BaseAudioContext, destination: AudioNode, at: number, volume: number, turn: number): number {
  const master = ctx.createGain();
  master.gain.value = RUSTLE_GAIN * volume;
  const leafy = ctx.createBiquadFilter();
  leafy.type = 'bandpass';
  leafy.frequency.value = 2600 + (turn % 5) * 320;
  leafy.Q.value = 0.7;
  leafy.connect(master);
  master.connect(destination);
  let end = at;
  STROKES.forEach(([after, loud], k) => {
    const from = at + after * (1 + ((turn + k) % 3) * 0.15);
    end = from + 0.11;
    const stroke = ctx.createBufferSource();
    stroke.buffer = noiseFor(ctx);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, from);
    gain.gain.linearRampToValueAtTime(loud, from + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.001, end);
    stroke.connect(gain);
    gain.connect(leafy);
    stroke.start(from, (turn * 0.031 + k * 0.04) % 0.12);
    stroke.stop(end);
  });
  return end;
}
