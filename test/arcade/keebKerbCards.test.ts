import { describe, expect, it } from 'vitest';
import { MAX_FRAME_DELTA } from '../../src/core/constants';
import { crossed, KEEB_MAX_FRAME } from '../../src/minigames/keebKerb/phaseClock';
import { TUNING } from '../../src/minigames/keebKerb/tuning';

/** A small seeded random, the same one `clawGame.test.ts` uses. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Frames {
  readonly hz: number;
  /** What the browser coarsens its stamps to, in milliseconds (0.1 ms, or 5 µs). */
  readonly grain: number;
  /** The share of vsyncs a busy device misses. */
  readonly missed: number;
  /** The share of frames that repeat the last stamp (dt = 0). */
  readonly repeats: number;
  /** One stall this long, in seconds, partway through: the loop clamps it to 1/12 s. */
  readonly stall: number;
}

/**
 * One "Hooray!" phase as `KeebKerb.update` runs it: the loop's `dt` (`core/Loop.ts`: stamps
 * differenced, in seconds, clamped to 0..`MAX_FRAME_DELTA`), clamped again to the game's
 * `KEEB_MAX_FRAME`, added to the phase's clock from zero; the card's moment is
 * `TUNING.clearPause`. How many frames found it crossed (it must be exactly one), and the
 * clock on the frame that did.
 */
function phaseOn(frames: Frames, seed: number): { crossings: number; at: number } {
  const random = seeded(seed);
  const phase = 1000 + random() * 50_000;
  let vsync = Math.floor(random() * 10_000);
  const stamp = (n: number): number => Math.round((phase + (n * 1000) / frames.hz) / frames.grain) * frames.grain;
  let last = stamp(vsync);
  let before = 0;
  let now = 0;
  let crossings = 0;
  let at = Number.NaN;
  const stallAt = frames.stall > 0 ? 3 + Math.floor(random() * 20) : -1;
  for (let i = 0; i < 400 && now < TUNING.clearPause + 1; i += 1) {
    if (random() >= frames.repeats) {
      vsync += 1;
      while (random() < frames.missed) vsync += 1;
      if (i === stallAt) vsync += Math.round(frames.stall * frames.hz);
    }
    const stamped = stamp(vsync);
    const dt = Math.min(Math.min(Math.max((stamped - last) / 1000, 0), MAX_FRAME_DELTA), KEEB_MAX_FRAME);
    last = stamped;
    before = now;
    now += dt;
    if (crossed(before, now, TUNING.clearPause)) {
      crossings += 1;
      at = now;
    }
  }
  return { crossings, at };
}

/**
 * **"Hooray!" and "You did it!" come up on every clear, whatever the frame times (#855).**
 * Each card comes up on the frame the phase's clock reaches `TUNING.clearPause`. That crossing
 * used to be found by taking the frame's `dt` back off the clock, which in floating point is not
 * always the clock's previous value: on browser-shaped frames the clock lands within a rounding
 * of 0.6 s often enough that no frame "crossed", and the card Jim asked to be held never came
 * (31% of phases at 60 Hz with 5 µs stamps, as the reviewer measured). The claw machine's
 * capsule had the same fault (#851).
 */
describe("Keeb-Kerb's cards come up exactly once, whatever the frame times (#855)", () => {
  it('crosses the card moment on exactly one frame, at 60 and 120 Hz, coarse and fine stamps, missed and repeated frames, and a stall', () => {
    const shapes: Frames[] = [];
    for (const hz of [60, 120]) {
      for (const grain of [0.1, 0.005]) {
        shapes.push({ hz, grain, missed: 0, repeats: 0, stall: 0 });
        shapes.push({ hz, grain, missed: 0.25, repeats: 0, stall: 0 });
        shapes.push({ hz, grain, missed: 0, repeats: 0.2, stall: 0 });
        shapes.push({ hz, grain, missed: 0.1, repeats: 0.1, stall: 0.5 });
      }
    }
    let phases = 0;
    const wrong: string[] = [];
    for (const shape of shapes) {
      for (let seed = 1; seed <= 250; seed += 1) {
        const { crossings, at } = phaseOn(shape, seed);
        phases += 1;
        if (crossings !== 1 || !(at >= TUNING.clearPause) || at > TUNING.clearPause + KEEB_MAX_FRAME) {
          wrong.push(`${shape.hz} Hz, ${shape.grain} ms stamps, ${shape.missed * 100}% missed, ${shape.repeats * 100}% repeated, stall ${shape.stall} s, seed ${seed}: ${crossings} crossing(s), at ${at}`);
        }
      }
    }
    process.stderr.write(`keebKerbCards: ${phases} phases on browser-shaped frames, ${phases - wrong.length} brought the card up on exactly one frame\n`);
    expect(wrong.slice(0, 5), `${wrong.length} of ${phases} phases did not bring the card up exactly once`).toEqual([]);
  });

  it('never crosses on a frame of no time, nor twice on the frames after', () => {
    expect(crossed(0.6, 0.6, 0.6)).toBe(false);
    expect(crossed(0.59, 0.6, 0.6)).toBe(true);
    expect(crossed(0.6, 0.7, 0.6)).toBe(false);
  });
});
