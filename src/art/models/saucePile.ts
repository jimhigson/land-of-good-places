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

/** Sauce that is on no chip: on the carton itself. */
export const ON_THE_CARTON = 255;

export interface Rope {
  /** x, y, z of each point of its middle. */
  readonly at: Float32Array;
  /** The chip whose each is, the nearest, or {@link ON_THE_CARTON}. */
  readonly chip: Uint8Array;
}

/** Grains of salt in a shake, and shakes that are seen at once: after those the first goes again, on top. */
export const GRAINS = 16;
export const SHAKES = 6;
/** Is grain `i` of a shake on a chip's front? The rest are on top. */
export const onTheFront = (i: number): boolean => i % 2 === 1;
/** x, z of each: every other one on top of a chip, the rest caught on a chip's front. */
const grainAt = new Float32Array(GRAINS * SHAKES * 2);
/** …and the chip in front of which it is caught. */
const grainChip = new Uint8Array(GRAINS * SHAKES);
/** Whose is each with so many ropes there, as {@link grainOn}. */
const grainWhose = new Uint8Array((LINES * ROUNDS + 1) * GRAINS * SHAKES);
/** What is under each with so many ropes there: rope by rope, from none. */
const grainOn = new Float32Array((LINES * ROUNDS + 1) * GRAINS * SHAKES);

function strew(high: Float32Array): void {
  const from = new Vector3();
  for (let i = 0, tried = 0; i < GRAINS * SHAKES; tried += 1) {
    if (onTheFront(i)) {
      from.set((((tried * 0.618034) % 1) * 2 - 1) * HALF_X, CARTON.high + 0.012 + ((tried * 0.754878) % 1) * 0.1, 0.5);
      let near = Infinity;
      for (let one = 0; one < CHIPS.length; one += 1) {
        const away = struck(one, from, BACKWARD);
        if (away === null || away >= near) continue;
        near = away;
        grainChip[i] = one;
      }
      if (near === Infinity) continue;
      grainAt.set([from.x, 0.5 - near], i * 2);
      for (let ropes = 0; ropes <= LINES * ROUNDS; ropes += 1) grainOn[ropes * GRAINS * SHAKES + i] = from.y;
      i += 1;
      continue;
    }
    // Round and round, evenly: the same every time.
    const out = Math.sqrt((tried * 0.618034) % 1);
    const x = Math.cos(tried * 2.39996) * out * HALF_X;
    const z = Math.sin(tried * 2.39996) * out * HALF_Z;
    const cell = cellOf(x, z);
    if (high[cell]! <= CARTON.high + 0.02) continue;
    grainAt.set([x, z], i * 2);
    i += 1;
  }
}
const settle = (ropes: number, high: Float32Array): void => {
  for (let i = 0; i < GRAINS * SHAKES; i += 1) {
    const at = ropes * GRAINS * SHAKES + i;
    const [x, z] = [grainAt[i * 2]!, grainAt[i * 2 + 1]!];
    if (!onTheFront(i)) grainOn[at] = high[cellOf(x, z)]!;
    grainWhose[at] = onTheFront(i) ? grainChip[i]! : nearest(x, grainOn[at]!, z);
  }
};

const UPWARD = new Vector3(0, 1, 0); // flat-ok: the carton's own frame

const DOWNWARD = new Vector3(0, -1, 0); // flat-ok: the carton's own frame
const BACKWARD = new Vector3(0, 0, -1);
const inChip = /* @__PURE__ */ CHIPS.map(({ at, to }) => {
  const end = new Vector3(...at);
  return new Matrix4().compose(end, new Quaternion().setFromUnitVectors(UPWARD, new Vector3(...to).sub(end).normalize()), new Vector3(1, 1, 1)).invert();
});

const place = new Vector3();
/** How far from `start` along `way` this chip is, or null if that goes past it. */
function struck(chip: number, start: Readonly<Vector3>, way: Readonly<Vector3>): number | null {
  const from = start.clone().applyMatrix4(inChip[chip]!);
  const to = way.clone().transformDirection(inChip[chip]!);
  const half = CHIP.thick / 2;
  let into = -Infinity;
  let past = Infinity;
  for (const [axis, low, top] of [[0, -half, half], [1, 0, CHIP.long], [2, -half, half]] as const) {
    const [a, b] = [(low - from.getComponent(axis)) / to.getComponent(axis), (top - from.getComponent(axis)) / to.getComponent(axis)];
    into = Math.max(into, Math.min(a, b));
    past = Math.min(past, Math.max(a, b));
  }
  return into > past ? null : into;
}

/** The chip nearest to a place. */
function nearest(x: number, y: number, z: number): number {
  let [best, least] = [0, Infinity];
  inChip.forEach((to, chip) => {
    const { x: aside, y: down, z: off } = place.set(x, y, z).applyMatrix4(to);
    const away = Math.hypot(aside, off, Math.max(0, -down, down - CHIP.long));
    if (away < least) [best, least] = [chip, away];
  });
  return best;
}

/** The top of the chips over each cell. */
function chipTops(): Float32Array {
  const high = new Float32Array(WIDE * DEEP).fill(CARTON.high);
  const from = new Vector3();
  CHIPS.forEach((_, which) => {
    for (let cell = 0; cell < high.length; cell += 1) {
      const x = ((cell % WIDE) - WIDE / 2) * CELL;
      const z = (Math.floor(cell / WIDE) - DEEP / 2) * CELL;
      const into = struck(which, from.set(x, 0.5, z), DOWNWARD);
      if (into !== null) high[cell] = Math.max(high[cell]!, 0.5 - into);
    }
  });
  return high;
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
  const high = chipTops();
  const bare = high.slice();
  strew(high);
  settle(0, high);
  const ropes: Rope[] = [];
  const hold = new Float32Array(POINTS);
  for (let i = 0; i < LINES * ROUNDS; i += 1) {
    const at = new Float32Array(POINTS * 3);
    const on = new Uint8Array(POINTS);
    for (let j = 0; j < POINTS; j += 1) {
      const [x, z] = wayOf(i, j / (POINTS - 1));
      at[j * 3] = x;
      at[j * 3 + 2] = z;
      // What is under it, right across.
      let y = -Infinity;
      for (const [dx, dz] of [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]] as const) {
        const cell = cellOf(x + dx * ROPE, z + dz * ROPE);
        y = Math.max(y, high[cell]!);
      }
      hold[j] = y + ROPE * 0.55;
    }
    const y = sagged(at, hold);
    for (let j = 0; j < POINTS; j += 1) at[j * 3 + 1] = y[j]!;
    for (let j = 0; j < POINTS; j += 1) on[j] = y[j]! < CARTON.high + ROPE * 2 ? ON_THE_CARTON : nearest(at[j * 3]!, y[j]!, at[j * 3 + 2]!);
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
    settle(i + 1, high);
    ropes.push({ at, chip: on });
  }
  return ropes;
})();

/** The rope of the squeeze numbered `i`. */
export const ropeOf = (i: number): Rope => pile[i < pile.length ? i : pile.length - LINES + (i % LINES)]!;

/** Where grain `i` of shake `shake` comes to lie, made after `ropes` of sauce. Returns whose it is. */
export function grainOf(shake: number, i: number, ropes: number, into: Vector3): number {
  const which = (shake % SHAKES) * GRAINS + i;
  into.set(grainAt[which * 2]!, grainOn[Math.min(ropes, LINES * ROUNDS) * GRAINS * SHAKES + which]!, grainAt[which * 2 + 1]!);
  return grainWhose[Math.min(ropes, LINES * ROUNDS) * GRAINS * SHAKES + which]!;
}
