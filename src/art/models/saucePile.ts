import { Matrix4, Quaternion, Vector3 } from 'three';
import { CARTON, CHIP, CHIPS } from './chipsPlan';

/**
 * **Where sauce comes to lie on a carton of chips**: each squeeze is a rope
 * laid over the chips themselves and over the ropes before it, sagging into the
 * gaps, its tail down the side of the heap. The same whatever the sauces are,
 * so it is worked out once.
 *
 * A rope goes the way the one {@link LINES} before it did, on top of it: that
 * one is then hidden, and need not be drawn.
 */

/** Ways across the chips, points along each, and half a rope's thickness, metres. */
export const LINES = 7;
export const POINTS = 34;
export const ROPE = 0.0098;
/** Times round all the ways before the pile gets no higher. */
const ROUNDS = 3;
const HIGHEST = 0.034;
/** How steeply a rope sinks between two things it lies on. */
const SAG = 1.15;
/** The tops of the chips, from the middle. */
const HALF_X = 0.121;
const HALF_Z = 0.062;

const CELL = 0.004;
const WIDE = 80;
const DEEP = 56;
const cellOf = (x: number, z: number): number => {
  const i = Math.min(WIDE - 1, Math.max(0, Math.round(x / CELL + WIDE / 2)));
  const k = Math.min(DEEP - 1, Math.max(0, Math.round(z / CELL + DEEP / 2)));
  return k * WIDE + i;
};

export interface Rope {
  /** x, y, z of each point of its middle. */
  readonly at: Float32Array;
  /** Its heights with nothing between it and the chips. */
  readonly alone: Float32Array;
  /** The chip each lies on or hangs from. */
  readonly chip: Uint8Array;
}

const UPWARD = new Vector3(0, 1, 0); // flat-ok: the carton's own frame

/** The top of the chips over each cell, and whose. */
function chipTops(): { readonly high: Float32Array; readonly chip: Uint8Array } {
  const high = new Float32Array(WIDE * DEEP).fill(CARTON.high);
  const chip = new Uint8Array(WIDE * DEEP);
  const nearest = new Float32Array(WIDE * DEEP).fill(Infinity);
  const from = new Vector3();
  const way = new Vector3();
  const low = [-CHIP.thick / 2, 0, -CHIP.thick / 2] as const;
  const top = [CHIP.thick / 2, CHIP.long, CHIP.thick / 2] as const;
  CHIPS.forEach(({ at, to }, which) => {
    const end = new Vector3(...at);
    const inverse = new Matrix4().compose(end, new Quaternion().setFromUnitVectors(UPWARD, new Vector3(...to).sub(end).normalize()), new Vector3(1, 1, 1)).invert();
    for (let cell = 0; cell < high.length; cell += 1) {
      const x = ((cell % WIDE) - WIDE / 2) * CELL;
      const z = (Math.floor(cell / WIDE) - DEEP / 2) * CELL;
      const away = Math.hypot(x - at[0], z - at[2]); // flat-ok: the carton's own frame
      if (away < nearest[cell]! && high[cell] === CARTON.high) [nearest[cell], chip[cell]] = [away, which];
      // Straight down through it.
      from.set(x, 0.5, z).applyMatrix4(inverse);
      way.set(0, -1, 0).transformDirection(inverse); // flat-ok: the carton's own frame
      let into = -Infinity;
      let past = Infinity;
      for (let axis = 0; axis < 3; axis += 1) {
        const [a, b] = [(low[axis]! - from.getComponent(axis)) / way.getComponent(axis), (top[axis]! - from.getComponent(axis)) / way.getComponent(axis)];
        into = Math.max(into, Math.min(a, b));
        past = Math.min(past, Math.max(a, b));
      }
      if (into > past || 0.5 - into <= high[cell]!) continue;
      [high[cell], chip[cell]] = [0.5 - into, which];
    }
  });
  return { high, chip };
}

/** The way the rope goes, seen from above: to and fro over the chips, each way its own. */
function wayOf(i: number, t: number): readonly [number, number] {
  const slot = i % LINES;
  // The first few beside one another, the rest across them.
  const turn = [0.12, -0.2, 0.3, Math.PI / 2, -0.42, 1.25, 0.55][slot]!;
  const aside = [-0.45, 0.45, 0, 0.35, -0.1, -0.4, 0.2][slot]!;
  const along = (t - 0.5) * 1.86;
  const wave = aside + Math.sin(t * Math.PI * 6 + slot * 1.9) * 0.42;
  let x = Math.cos(turn) * along - Math.sin(turn) * wave;
  let z = Math.sin(turn) * along + Math.cos(turn) * wave;
  const out = Math.hypot(x, z); // flat-ok: the carton's own frame
  if (out > 1) [x, z] = [x / out, z / out];
  return [x * HALF_X, z * HALF_Z];
}

/** The heights of a rope over what holds it at each point: down into the gaps, and round. */
function sagged(at: Float32Array, hold: Float32Array): Float32Array {
  const apart = (j: number): number => Math.hypot(at[j * 3 + 3]! - at[j * 3]!, at[j * 3 + 5]! - at[j * 3 + 2]!); // flat-ok: the carton's own frame
  const y = hold.slice();
  for (let j = 1; j < POINTS; j += 1) y[j] = Math.max(y[j]!, y[j - 1]! - apart(j - 1) * SAG);
  for (let j = POINTS - 2; j >= 0; j -= 1) y[j] = Math.max(y[j]!, y[j + 1]! - apart(j) * SAG);
  for (let round = 0; round < 3; round += 1) for (let j = 1; j + 1 < POINTS; j += 1) y[j] = Math.max(hold[j]!, (y[j - 1]! + y[j]! * 2 + y[j + 1]!) / 4);
  return y;
}

const pile = /* @__PURE__ */ ((): readonly Rope[] => {
  const { high, chip } = chipTops();
  const bare = high.slice();
  const ropes: Rope[] = [];
  const hold = new Float32Array(POINTS);
  const chipOnly = new Float32Array(POINTS);
  for (let i = 0; i < LINES * ROUNDS; i += 1) {
    const at = new Float32Array(POINTS * 3);
    const on = new Uint8Array(POINTS);
    for (let j = 0; j < POINTS; j += 1) {
      const [x, z] = wayOf(i, j / (POINTS - 1));
      at[j * 3] = x;
      at[j * 3 + 2] = z;
      // What is under it, right across.
      let y = -Infinity;
      let least = -Infinity;
      for (const [dx, dz] of [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]] as const) {
        const cell = cellOf(x + dx * ROPE, z + dz * ROPE);
        y = Math.max(y, high[cell]!);
        if (bare[cell]! <= least) continue;
        least = bare[cell]!;
        on[j] = chip[cell]!;
      }
      hold[j] = y + ROPE * 0.55;
      chipOnly[j] = least + ROPE * 0.55;
    }
    const y = sagged(at, hold);
    for (let j = 0; j < POINTS; j += 1) at[j * 3 + 1] = y[j]!;
    // And the next lies on this one.
    for (let j = 0; j + 1 < POINTS; j += 1) {
      for (let step = 0; step < 1; step += 0.34) {
        const mid = (k: number): number => at[j * 3 + k]! * (1 - step) + at[j * 3 + 3 + k]! * step;
        for (let dx = -2; dx <= 2; dx += 1) {
          for (let dz = -2; dz <= 2; dz += 1) {
            const off = Math.hypot(dx, dz) * CELL; // flat-ok: the carton's own frame
            if (off >= ROPE) continue;
            const cell = cellOf(mid(0) + dx * CELL, mid(2) + dz * CELL);
            high[cell] = Math.max(high[cell]!, Math.min(mid(1) + Math.sqrt(ROPE * ROPE - off * off) * 0.8, Math.max(bare[cell]!, CARTON.high + 0.08) + HIGHEST));
          }
        }
      }
    }
    ropes.push({ at, alone: sagged(at, chipOnly), chip: on });
  }
  return ropes;
})();

/** The rope of the squeeze numbered `i`. */
export const ropeOf = (i: number): Rope => pile[i < pile.length ? i : pile.length - LINES + (i % LINES)]!;
