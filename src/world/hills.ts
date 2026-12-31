import { GROUND_SPHERE_RADIUS, PARK_GROWTH } from './parkSize';
import { TAU } from '../core/mathUtils';
import { TERRAIN_SEGMENTS_AROUND } from '../core/constants';
import { parkSeedAsked } from './parkSeedPool';
import { generationSeed, restartFor } from './parkRestart';

// ------------------------------------------------ the two numbers to tune
//
// Change one, then `pnpm run solve:parks`: the park is laid out
// again on the new hills, 18 minutes at today's numbers. Known to work, 90 m
// wide: 6 m and 10.3 m high. None found at 13 / 90 or 10.3 / 140 in 18 layouts
// each, and 16 / 90 is too steep for the railway: issue #1322 says why.

/**
 * **How high the hills are**, metres: from the lowest dip to the highest top of
 * the land the park is built on. (Levelling it for the buildings takes a metre
 * or two off that.)
 */
export const HILL_HEIGHT = 12.9;
/** **How wide the hills are**, metres: about how far it is from one top to the next. */
export const HILL_WIDTH = 90;

/**
 * **The hills on the ball: how high the ground stands above the bare sphere,
 * and the one owner of it.**
 *
 * Jim, 29 December 2026: *"the ground is currently totally flat, on a ball, I'd
 * like it to have gentle hills too, again on the same ball, with the larger
 * features built on landscaped flattened areas realistically built up with
 * banks if necessary. Train tracks etc can follow the gentle hills. Generate
 * fractal hills on top of the ball earth."*
 *
 * Three layers, each on the one before:
 *
 * 1. **The hills** ({@link hillsToward}): fractal noise read in three
 *    dimensions **on the ball itself**, by direction from its centre, so there
 *    is no plan it was flat in and no seam anywhere on the planet. Seeded from
 *    the park's seed.
 * 2. **Pads** ({@link GroundPad}): level ground — one distance from the
 *    planet's centre — under each big thing, blended into the hill round it by
 *    a bank. A pad takes the hill's own mean height over it, so it is cut in on
 *    one side by what it is built up on the other.
 * 3. **Beds** ({@link GroundBed}): the same along a line, for the railway: a
 *    strip whose height is the ground's own along it with the grade held down,
 *    so it runs in small cuttings and on small banks.
 *
 * ## Baked once, read as drawn
 *
 * The result is baked into a square lattice over the park ({@link LATTICE_PITCH}
 * apart) when the park's plan is known. The drawn terrain is made of that
 * lattice's own triangles (`Garden.buildTerrain`) and is her floor, so a read
 * here ({@link latticeHeight}) interpolates in the same triangle and gives **the
 * drawn height exactly**, for the price of three array reads. `terrain.ts`'s
 * `terrainHeight` is where everyone asks.
 */

const R = GROUND_SPHERE_RADIUS;

// ------------------------------------------------------------------ the hills

/** One octave: how far apart its hills are, in metres along the ground, and how high they may stand. */
interface Octave {
  readonly metres: number;
  readonly height: number;
}

/**
 * The fractal, as shares of {@link HILL_WIDTH} and {@link HILL_HEIGHT}: each
 * octave about half the size and well under half the height of the last, so the
 * small ones roughen the big ones without ever making a steep step of their own.
 * Noise of this kind has its tops a little further apart than its own cells
 * (counted over the whole ball: 90 m for cells of 78).
 */
const OCTAVES: readonly Octave[] = [
  { metres: 0.8667 * HILL_WIDTH, height: 1 },
  { metres: 0.4111 * HILL_WIDTH, height: 0.236 },
  { metres: 0.1889 * HILL_WIDTH, height: 0.038 },
];

/**
 * **The furthest the ground can stand above or below the sphere**, metres,
 * anywhere on the planet. A bound, not a measured hill: what may hide behind
 * the ground (`world/horizon.ts`) is judged with it.
 */
export const HILL_MAX = 0.777 * HILL_HEIGHT;

function seedOfPark(): number {
  const asked = parkSeedAsked();
  return generationSeed(asked, restartFor(asked));
}

/** An integer hash of a lattice corner: the same on every machine. */
function hash(ix: number, iy: number, iz: number, salt: number): number {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ Math.imul(iz, 0x9e3779b1) ^ salt;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** The hashed corner's slope dotted with the way in from it: twelve edge directions, as Perlin's. */
function slope(h: number, x: number, y: number, z: number): number {
  switch (h % 12) {
    case 0: return x + y;
    case 1: return -x + y;
    case 2: return x - y;
    case 3: return -x - y;
    case 4: return x + z;
    case 5: return -x + z;
    case 6: return x - z;
    case 7: return -x - z;
    case 8: return y + z;
    case 9: return -y + z;
    case 10: return y - z;
    default: return -y - z;
  }
}

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Gradient noise in space, about -1..1, smooth to its second derivative. */
function noise(x: number, y: number, z: number, salt: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const u = fade(fx);
  const v = fade(fy);
  const w = fade(fz);
  const at = (a: number, b: number, c: number): number =>
    slope(hash(ix + a, iy + b, iz + c, salt), fx - a, fy - b, fz - c);
  const x00 = at(0, 0, 0) * (1 - u) + at(1, 0, 0) * u;
  const x10 = at(0, 1, 0) * (1 - u) + at(1, 1, 0) * u;
  const x01 = at(0, 0, 1) * (1 - u) + at(1, 0, 1) * u;
  const x11 = at(0, 1, 1) * (1 - u) + at(1, 1, 1) * u;
  return (x00 * (1 - v) + x10 * v) * (1 - w) + (x01 * (1 - v) + x11 * v) * w;
}

/**
 * **How high the natural hills stand above the sphere towards `(dx, dy, dz)`**,
 * a unit direction from the planet's centre, metres. No pads, no beds: what the
 * land was before anybody built on it, and what it is past the park.
 */
export function hillsToward(dx: number, dy: number, dz: number): number {
  const { middle, scale } = naturalHills();
  return eased((roughLand(dx, dy, dz) - middle) * scale);
}

/** Eased into the bound, so it can never be passed: straight near the middle. */
const eased = (height: number): number => height / Math.sqrt(1 + (height * height) / (HILL_MAX * HILL_MAX)) || 0;

/** The fractal itself, before it is made as high as {@link HILL_HEIGHT} says. */
function roughLand(dx: number, dy: number, dz: number): number {
  const seed = (hillSeed ??= seedOfPark());
  let sum = 0;
  for (let k = 0; k < OCTAVES.length; k += 1) {
    const { metres, height } = OCTAVES[k] as Octave;
    const scale = R / metres;
    sum += noise(dx * scale + 11.3, dy * scale + 5.7, dz * scale + 2.9, Math.imul(seed + 1, 0x2545f491) + k * 0x5bd1) * height;
  }
  return sum;
}
let hillSeed: number | undefined;

/** The natural hills at every corner of the lattice, kept for as long as the seed is the same: the ground is shaped again at each decision. */
interface NaturalHills {
  readonly seed: number;
  /**
   * The fractal's middle height over the park, and what it is multiplied by to
   * be {@link HILL_HEIGHT} from its lowest place there to its highest: one
   * seed's noise has higher tops than another's, and the number means the same
   * on them all.
   */
  readonly middle: number;
  readonly scale: number;
  readonly heights: Float64Array;
}
let naturalCorners: NaturalHills | null = null;
function naturalHills(): NaturalHills {
  const seed = (hillSeed ??= seedOfPark());
  if (naturalCorners?.seed === seed) return naturalCorners;
  const heights = new Float64Array(ACROSS * ACROSS);
  let low = Infinity;
  let high = -Infinity;
  for (let r = 0; r < ACROSS; r += 1) {
    for (let c = 0; c < ACROSS; c += 1) {
      const x = (c - LATTICE_HALF) * LATTICE_PITCH;
      const z = (r - LATTICE_HALF) * LATTICE_PITCH;
      const p = onSphere(x, z);
      const height = roughLand(p[0] / R, p[1] / R, p[2] / R);
      heights[r * ACROSS + c] = height;
      if (x * x + z * z > LATTICE_REACH * LATTICE_REACH) continue;
      low = Math.min(low, height);
      high = Math.max(high, height);
    }
  }
  // What `eased` brings down to half the height either side of the middle.
  const half = HILL_HEIGHT / 2;
  const middle = (low + high) / 2;
  const scale = half / Math.sqrt(1 - (half * half) / (HILL_MAX * HILL_MAX)) / ((high - low) / 2);
  for (let at = 0; at < heights.length; at += 1) heights[at] = eased(((heights[at] as number) - middle) * scale);
  naturalCorners = { seed, middle, scale, heights };
  return naturalCorners;
}

// ----------------------------------------------------------------------- pads

/**
 * Ground levelled for something big. Measured **on the planet**: `x`, `z` name
 * its middle, and its shape is laid out in the plane square to the up there.
 */
export interface GroundPad {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly shape:
    | { readonly kind: 'circle'; readonly radius: number }
    | { readonly kind: 'rect'; readonly halfX: number; readonly halfZ: number };
  /**
   * **When it is settled**: 0 with the layout, 1 with the railway, 2 with the
   * paths. What is settled stays: rides are planned to stand on it before the
   * next turn is taken, so each turn fits itself to the ones before.
   */
  readonly turn: 0 | 1 | 2;
  /** Places that must be on its level too — a doormat: world `(x, z)`, and how far round it is level. */
  readonly with?: readonly { readonly x: number; readonly z: number; readonly radius: number }[];
}

/** A strip of ground graded for something that runs along it. */
export interface GroundBed {
  readonly id: string;
  /** Its centre line, world `(x, z)`, no more than a couple of metres apart. */
  readonly points: readonly { readonly x: number; readonly z: number }[];
  readonly closed: boolean;
  /** Level this far either side of the line, metres. */
  readonly halfWidth: number;
  /** …and blended into the hill over this much more. */
  readonly bank: number;
  /** The steepest it may climb, as a fraction. */
  readonly grade: number;
  /** When it is settled, as {@link GroundPad.turn}. */
  readonly turn: 0 | 1 | 2;
  /** True where nothing may move it once it is graded: the railway, whose trains want it just so. */
  readonly firm?: boolean;
}

/**
 * **The steepest the ground may be from one corner of the lattice to the
 * next**, as a fraction: on paving, and anywhere else. A corner-wise hill is
 * √2 of it.
 */
const STEEPEST_PAVED = 0.085;
const STEEPEST_LAWN = 0.22;

/** How wide a pad's bank is, metres: enough for its cut to come out about as steep as a lawn may be, and never most of a hill. */
const BANK_LEAST = 8;
const BANK_MOST = Math.max(BANK_LEAST, 0.2 * HILL_WIDTH);
/** Metres of bank for each metre the pad is cut or built up. */
const BANK_RUN = 9;
/**
 * **How steeply the ground may run from one pad to the next**, as a fraction:
 * two pads nearer each other than their levels allow at this move towards each
 * other until they agree ({@link settleLevels}), as neighbouring gardens are
 * terraced together.
 */
const BETWEEN_PADS = 0.1;

interface LaidPad {
  readonly id: string;
  readonly turn: 0 | 1 | 2;
  readonly x: number;
  readonly z: number;
  level: number;
  bank: number;
  /** Its middle on the sphere, and two directions across the up there. */
  readonly at: readonly [number, number, number];
  readonly e1: readonly [number, number, number];
  readonly e2: readonly [number, number, number];
  reach: number;
  /** Points of the sphere over the whole of it, a step apart, and the hill's height at each. */
  readonly over: readonly { readonly p: readonly [number, number, number]; readonly hill: number }[];
  distance(u: number, v: number): number;
}

/** How far the point `p` of the sphere is from a pad's edge, metres; 0 on it. */
function fromPad(pad: LaidPad, p: readonly [number, number, number]): number {
  const dx = p[0] - pad.at[0];
  const dy = p[1] - pad.at[1];
  const dz = p[2] - pad.at[2];
  return pad.distance(dx * pad.e1[0] + dy * pad.e1[1] + dz * pad.e1[2], dx * pad.e2[0] + dy * pad.e2[1] + dz * pad.e2[2]);
}

/** The point of the sphere in column `(x, z)`: on its rim past the horizon. */
function onSphere(x: number, z: number): [number, number, number] {
  const above = R * R - x * x - z * z;
  if (above > 0) return [x, Math.sqrt(above), z];
  const out = R / Math.sqrt(x * x + z * z);
  return [x * out, 0, z * out];
}

function layPad(pad: GroundPad): LaidPad {
  const at = onSphere(pad.x, pad.z);
  const n = at.map((v) => v / R) as [number, number, number];
  const l = Math.sqrt(1 - n[0] * n[0]);
  const e1: [number, number, number] = [l, (-n[0] * n[1]) / l, (-n[0] * n[2]) / l];
  const e2: [number, number, number] = [0, -n[2] / l, n[1] / l]; // e1 × n turned to look along +z
  const local = (x: number, z: number): [number, number] => {
    const p = onSphere(x, z);
    const d = [p[0] - at[0], p[1] - at[1], p[2] - at[2]] as const;
    return [d[0] * e1[0] + d[1] * e1[1] + d[2] * e1[2], d[0] * e2[0] + d[1] * e2[1] + d[2] * e2[2]];
  };
  const spurs = (pad.with ?? []).map((spot) => {
    const [u, v] = local(spot.x, spot.z);
    return { u, v, radius: spot.radius, length: u * u + v * v };
  });
  const { shape } = pad;
  const distance = (u: number, v: number): number => {
    let d: number;
    if (shape.kind === 'circle') d = Math.sqrt(u * u + v * v) - shape.radius;
    else {
      const du = Math.max(0, Math.abs(u) - shape.halfX);
      const dv = Math.max(0, Math.abs(v) - shape.halfZ);
      d = Math.sqrt(du * du + dv * dv);
    }
    for (const spur of spurs) {
      const t = spur.length > 0 ? Math.max(0, Math.min(1, (u * spur.u + v * spur.v) / spur.length)) : 0;
      const du = u - spur.u * t;
      const dv = v - spur.v * t;
      d = Math.min(d, Math.sqrt(du * du + dv * dv) - spur.radius);
    }
    return Math.max(0, d);
  };
  const size = shape.kind === 'circle' ? shape.radius : Math.sqrt(shape.halfX * shape.halfX + shape.halfZ * shape.halfZ);
  const furthest = Math.max(size, ...spurs.map((s) => Math.sqrt(s.length) + s.radius));

  const over: { p: [number, number, number]; hill: number }[] = [];
  const step = Math.max(1, furthest / 10);
  for (let u = -furthest; u <= furthest; u += step) {
    for (let v = -furthest; v <= furthest; v += step) {
      if (distance(u, v) > 0) continue;
      const p = [0, 1, 2].map((k) => (at[k] as number) + (e1[k] as number) * u + (e2[k] as number) * v) as [number, number, number];
      const long = Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
      over.push({ p: p.map((k) => (k / long) * R) as [number, number, number], hill: hillsToward(p[0] / long, p[1] / long, p[2] / long) });
    }
  }
  // The hill's mean over it, so what is dug out one side builds up the other.
  const level = over.reduce((sum, o) => sum + o.hill, 0) / (over.length || 1);
  return { id: pad.id, turn: pad.turn, x: pad.x, z: pad.z, level, bank: 0, at, e1, e2, reach: furthest, over, distance };
}

/** One place whose level is settled with its neighbours': a pad, or a point of a bed. */
interface Settled {
  level: number;
  /** How much ground moves with it: the less, the further it moves. */
  weight: number;
  /** When it is decided ({@link GroundPad.turn}). */
  readonly turn: number;
}

/** How far a bed's point looks for others it must agree with, metres. */
const NEIGHBOURS_WITHIN = 14;

/**
 * **Settles everything's level**, a turn at a time ({@link GroundPad.turn}):
 * moves neighbours' levels towards each other, the smaller the further, until the ground between any two pads is
 * no steeper than {@link BETWEEN_PADS}, no bed climbs more than its grade from
 * one point to the next, and no lawn between a bed and what is beside it is
 * steeper than a lawn may be. Then gives each pad the bank its cut and fill ask
 * for, and gives back each bed's heights along its line.
 *
 * A bed knows what stands beside it, not only what it runs over: a railway
 * graded past a stall at its own best height leaves three metres of lawn to
 * make up the difference in.
 */
function settleLevels(pads: readonly LaidPad[], beds: readonly GroundBed[]): Float64Array[] {
  const pairs: { a: Settled; b: Settled; most: number }[] = [];
  const nodes = pads.map((pad): Settled => ({ level: pad.level, weight: pad.reach * pad.reach, turn: pad.turn }));
  const gaps: { i: number; j: number; gap: number }[] = [];
  const across: { readonly late: number; readonly early: number }[] = [];
  const join = (keeps: Settled, goes: Settled): void => {
    if (keeps === goes) return;
    keeps.level = (keeps.level * keeps.weight + goes.level * goes.weight) / (keeps.weight + goes.weight);
    keeps.weight += goes.weight;
    nodes.forEach((node, k) => node === goes && (nodes[k] = keeps));
  };
  for (let i = 0; i < pads.length; i += 1) {
    for (let j = i + 1; j < pads.length; j += 1) {
      const a = pads[i] as LaidPad;
      const b = pads[j] as LaidPad;
      const dx = a.at[0] - b.at[0];
      const dy = a.at[1] - b.at[1];
      const dz = a.at[2] - b.at[2];
      if (Math.sqrt(dx * dx + dy * dy + dz * dz) > a.reach + b.reach + 60) continue;
      let gap = Infinity;
      for (const o of a.over) gap = Math.min(gap, fromPad(b, o.p));
      for (const o of b.over) gap = Math.min(gap, fromPad(a, o.p));
      gaps.push({ i, j, gap });
      // Two that overlap are one piece of level ground.
      if (gap > 0) continue;
      if (a.turn === b.turn) join(nodes[i] as Settled, nodes[j] as Settled);
      else across.push(a.turn > b.turn ? { late: i, early: j } : { late: j, early: i });
    }
  }
  // One laid later lies level with what it reaches over, and moves nothing
  // that is settled: across two that stand at two levels it goes with the
  // first, and whoever put it there is told.
  for (const { late, early } of across) {
    const [goes, keeps] = [nodes[late] as Settled, nodes[early] as Settled];
    if (goes.turn > keeps.turn) nodes.forEach((node, k) => node === goes && (nodes[k] = keeps));
  }
  const beside: { readonly late: number; readonly early: number; readonly gap: number }[] = [];
  for (const { i, j, gap } of gaps) {
    const [late, early] = pads[i]!.turn > pads[j]!.turn ? [i, j] : [j, i];
    // Level with an earlier one it lies on, a later pad can neither move nor be moved.
    if (pads[late]!.turn > pads[early]!.turn && nodes[late]!.turn < pads[late]!.turn) beside.push({ late, early, gap });
    else if (nodes[i] !== nodes[j]) pairs.push({ a: nodes[i] as Settled, b: nodes[j] as Settled, most: gap * BETWEEN_PADS });
  }
  interface Along extends Settled {
    readonly p: readonly [number, number, number];
    readonly bed: number;
    readonly k: number;
    readonly half: number;
  }
  const all: Along[] = [];
  const lines = beds.map((bed, at) => {
    const line = bed.points.map(({ x, z }, k): Along => {
      const p = onSphere(x, z);
      return { level: hillsToward(p[0] / R, p[1] / R, p[2] / R), weight: 4 * bed.halfWidth, turn: bed.turn, p, bed: at, k, half: bed.halfWidth };
    });
    for (let k = 0; k < line.length; k += 1) {
      const a = line[k] as Along;
      const b = line[k + 1] ?? (bed.closed ? line[0] : undefined);
      if (b) pairs.push({ a, b, most: bed.grade * apart(a.p, b.p) });
      for (let i = 0; i < pads.length; i += 1) {
        const pad = pads[i] as LaidPad;
        if (apart(a.p, pad.at) > pad.reach + NEIGHBOURS_WITHIN) continue;
        pairs.push({ a, b: nodes[i] as Settled, most: Math.max(0, fromPad(pad, a.p) - a.half) * STEEPEST_LAWN });
      }
    }
    all.push(...line);
    return line;
  });
  for (let i = 0; i < all.length; i += 1) {
    const a = all[i] as Along;
    for (let j = i + 1; j < all.length; j += 1) {
      const b = all[j] as Along;
      if (Math.abs(a.p[0] - b.p[0]) > NEIGHBOURS_WITHIN || Math.abs(a.p[2] - b.p[2]) > NEIGHBOURS_WITHIN) continue;
      if (a.bed === b.bed && Math.abs(a.k - b.k) < NEIGHBOURS_WITHIN) continue; // the line itself, held by its own grade
      const d = apart(a.p, b.p);
      if (d < NEIGHBOURS_WITHIN) pairs.push({ a, b, most: Math.max(0.05 * d, (d - a.half - b.half) * STEEPEST_LAWN) });
    }
  }
  for (const turn of [0, 1, 2]) {
    const now = pairs.filter(({ a, b }) => Math.max(a.turn, b.turn) === turn);
    for (let pass = 0; pass < SETTLE_PASSES; pass += 1) {
      let worst = 0;
      for (let k = 0; k < now.length; k += 1) {
        // There and back again by turns, so a change is carried both ways alike.
        const { a, b, most } = now[pass % 2 === 0 ? k : now.length - 1 - k] as { a: Settled; b: Settled; most: number };
        const over = Math.abs(a.level - b.level) - most;
        if (over <= 0) continue;
        worst = Math.max(worst, over);
        const move = Math.sign(a.level - b.level) * over;
        const share = a.turn < turn ? 0 : b.turn < turn ? 1 : b.weight / (a.weight + b.weight);
        a.level -= move * share;
        b.level += move * (1 - share);
      }
      if (worst < 0.01) break;
    }
  }
  pads.forEach((pad, i) => (pad.level = (nodes[i] as Settled).level));
  torn = null;
  for (const { late, early, gap } of beside) {
    const [a, b] = [pads[late] as LaidPad, pads[early] as LaidPad];
    const by = Math.abs(a.level - b.level) - gap * STEEPEST_LAWN;
    if (by > LATTICE_PITCH * STEEPEST_PAVED && by > (torn?.by ?? 0)) torn = { late: a.id, early: b.id, by };
  }
  for (const pad of pads) {
    const most = pad.over.reduce((worst, o) => Math.max(worst, Math.abs(o.hill - pad.level)), 0);
    pad.bank = Math.max(BANK_LEAST, Math.min(BANK_MOST, most * BANK_RUN));
    pad.reach += pad.bank;
  }
  return lines.map((line) => Float64Array.from(line, (node) => node.level));
}

let torn: { readonly late: string; readonly early: string; readonly by: number } | null = null;

/** The pad, as the ground is shaped now, that lies level with one earlier pad and too far from another's level for the lawn between: `late` is `by` metres more than that off `early`. */
export function padAcrossTwoLevels(): typeof torn {
  return torn;
}

/** Rounds of {@link settleLevels}, at the most: what still disagrees then has no answer, and the generator refuses it by its slope. */
const SETTLE_PASSES = 1500;

const apart = (a: readonly [number, number, number], b: readonly [number, number, number]): number =>
  Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2]));

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10));

/**
 * The ground in column `(x, z)` with the pads cut into it, metres above the
 * sphere. Between two pads whose banks meet, each has its say in proportion to
 * how near it is, so the ground runs from one level to the other and each is
 * still level right up to its own edge.
 */
function paddedHeight(x: number, z: number, pads: readonly LaidPad[], natural?: number): number {
  const p = onSphere(x, z);
  const hill = natural ?? hillsToward(p[0] / R, p[1] / R, p[2] / R);
  let left = 1;
  let weights = 0;
  let levels = 0;
  for (const pad of pads) {
    const dx = p[0] - pad.at[0];
    const dy = p[1] - pad.at[1];
    const dz = p[2] - pad.at[2];
    if (dx * dx + dy * dy + dz * dz > pad.reach * pad.reach * 1.02) continue;
    const d = fromPad(pad, p);
    if (d >= pad.bank) continue;
    if (d <= 0) return pad.level;
    const near = smooth(1 - d / pad.bank);
    left *= 1 - near;
    const weight = near / (d * d);
    weights += weight;
    levels += weight * pad.level;
  }
  return weights > 0 ? hill * left + (levels / weights) * (1 - left) : hill;
}

// -------------------------------------------------------------------- the bake

/** How far apart the lattice's corners are, metres in plan. */
export const LATTICE_PITCH = 2;
/** Corners each side of the middle: past the drawn terrain's rim, which the park's edge is chosen to keep within it (`boundary.ts`'s `widest`). */
export const LATTICE_HALF = Math.ceil((128 * PARK_GROWTH) / LATTICE_PITCH);
const ACROSS = 2 * LATTICE_HALF + 1;
/** How far from the middle a column may be and still be read off the lattice, metres. */
export const LATTICE_REACH = LATTICE_HALF * LATTICE_PITCH;

let laidPads: readonly LaidPad[] = [];
let lattice: Float64Array | null = null;

/** World `y` in column `(x, z)` of a point `height` above the sphere: the column's own height, exactly. */
function columnY(x: number, z: number, height: number): number {
  const radius = R + height;
  const above = radius * radius - x * x - z * z;
  return above > 0 ? Math.sqrt(above) - R : -R;
}

let shapings = 0;

/** Which shaping of the ground this is: for whoever keeps something worked out from it. */
export function groundShaped(): number {
  return shapings;
}

/**
 * **Shapes the ground for a decided park**: its hills, levelled under `pads`,
 * graded along `beds`. Called when the layout is decided, before anything asks
 * for a height; what asked earlier was told of the hills with nothing built on
 * them.
 */
export function shapeGround(pads: readonly GroundPad[], beds: readonly GroundBed[], land: Land): void {
  // Asked again: a search may start the park over from another seed of its own.
  hillSeed = seedOfPark();
  if (Number.isFinite(land.rim) && land.rim > LATTICE_REACH - LATTICE_PITCH) {
    throw new Error(`hills.ts: the ground is drawn out to ${land.rim.toFixed(1)} m from the middle and laid out only to ${LATTICE_REACH} m`);
  }
  laidPads = pads.map(layPad);
  const along = settleLevels(laidPads, beds);
  lattice = bake(laidPads, beds, land, along);
  shapings += 1;
}

/** What of the land the park lies on the hills are shaped to besides what is built there. */
export interface Land {
  /** Where somebody may walk, and so the ground must be drawn closely. */
  walkedOn(x: number, z: number): boolean;
  /** How far from the middle the drawn ground ends, on a round rim of {@link TERRAIN_SEGMENTS_AROUND} straight sides. */
  readonly rim: number;
}
const BARE_LAND: Land = { walkedOn: () => true, rim: Infinity };

/** How far in from the rim the hills run into its straight sides, metres. */
const RIM_EASED_OVER = 9;
/** …and are as straight as they are. */
const RIM_STRAIGHT = 4;

/**
 * The hills there are with nothing built on them, their fine bumps gone at the
 * rim: there the drawn ground is flat for each side of the rim's eight metres,
 * and a bump asked for between two of its corners would not be there.
 */
function hillsToTheRim(rim: number): Float64Array {
  const { heights } = naturalHills();
  if (!Number.isFinite(rim)) return heights;
  const read = (x: number, z: number): number => {
    const [c, r] = [x / LATTICE_PITCH + LATTICE_HALF, z / LATTICE_PITCH + LATTICE_HALF];
    const at = Math.floor(r) * ACROSS + Math.floor(c);
    const [u, v] = [c - Math.floor(c), r - Math.floor(r)];
    const [a, b, d, e] = [heights[at], heights[at + 1], heights[at + ACROSS], heights[at + ACROSS + 1]] as [number, number, number, number];
    return (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + e * u) * v;
  };
  const side = TAU / TERRAIN_SEGMENTS_AROUND;
  const corners = Array.from({ length: TERRAIN_SEGMENTS_AROUND }, (_unused, k) => read(Math.cos(k * side) * rim, Math.sin(k * side) * rim));
  const eased = heights.slice();
  // A straight side is under the ball's own round between its corners.
  const under = (side * rim) ** 2 / (2 * R);
  for (let r = 0; r < ACROSS; r += 1) {
    for (let c = 0; c < ACROSS; c += 1) {
      const x = (c - LATTICE_HALF) * LATTICE_PITCH;
      const z = (r - LATTICE_HALF) * LATTICE_PITCH;
      const share = smooth((Math.sqrt(x * x + z * z) - (rim - RIM_EASED_OVER)) / (RIM_EASED_OVER - RIM_STRAIGHT));
      if (share <= 0) continue;
      const along = ((Math.atan2(z, x) + TAU) % TAU) / side;
      const k = Math.floor(along) % TERRAIN_SEGMENTS_AROUND;
      const t = along - Math.floor(along);
      const straight = (corners[k] as number) * (1 - t) + (corners[(k + 1) % TERRAIN_SEGMENTS_AROUND] as number) * t - under * t * (1 - t);
      const at = r * ACROSS + c;
      eased[at] = (heights[at] as number) * (1 - share) + straight * share;
    }
  }
  return eased;
}

function bake(pads: readonly LaidPad[], beds: readonly GroundBed[], land: Land, along: readonly Float64Array[] = []): Float64Array {
  const natural = hillsToTheRim(land.rim);
  const heights = new Float64Array(ACROSS * ACROSS);
  for (let r = 0; r < ACROSS; r += 1) {
    for (let c = 0; c < ACROSS; c += 1) {
      const at = r * ACROSS + c;
      heights[at] = paddedHeight((c - LATTICE_HALF) * LATTICE_PITCH, (r - LATTICE_HALF) * LATTICE_PITCH, pads, natural[at]);
    }
  }
  const taken = takenByPads(pads);
  const held = Uint8Array.from(taken, (say) => (say > 0.9 ? HELD : LAWN));
  beds.forEach((bed, k) => grade(heights, taken, held, bed, along[k] as Float64Array));
  easeSteepPlaces(heights, held);
  for (let r = 0; r < ACROSS; r += 1) {
    for (let c = 0; c < ACROSS; c += 1) {
      const at = r * ACROSS + c;
      heights[at] = columnY((c - LATTICE_HALF) * LATTICE_PITCH, (r - LATTICE_HALF) * LATTICE_PITCH, heights[at] as number);
    }
  }
  // …and closely by the rim, where a road and trees stand on the join.
  flattenBlocks(heights, (x, z) => land.walkedOn(x, z) || Math.sqrt(x * x + z * z) > land.rim - RIM_EASED_OVER);
  return heights;
}

/**
 * **How many triangles the ground is to be drawn in**, about, whatever its
 * hills: a square of two cells by two that is nearly flat is made truly flat,
 * and two triangles draw it ({@link wholeBlock}), flattest first until so few
 * are left.
 */
const GROUND_TRIANGLES = 18_400;
/** …but none that moves the ground by more than this, metres: where she walks, and past the wall, where she only looks. */
const FLAT_ENOUGH = 0.05;
const FLAT_ENOUGH_AFAR = 0.3;
/** Squares made whole for each of the triangles saved: six each, less what their smaller neighbours need along the sides they share. */
const SAVED_BY_ONE = 5;
/** Two-by-two squares of the lattice, each way. */
const BLOCKS_ACROSS = LATTICE_HALF;
let wholeBlocks = new Uint8Array(0);

/**
 * **Is the square of four cells whose low corner is lattice corner `(c, r)`
 * one flat pair of triangles?** `c`, `r` count from the lattice's middle, as
 * its corners do; false for a corner no such square starts at.
 */
export function wholeBlock(c: number, r: number): boolean {
  const i = c + LATTICE_HALF;
  const j = r + LATTICE_HALF;
  if (i < 0 || j < 0 || i % 2 !== 0 || j % 2 !== 0 || i >= ACROSS - 1 || j >= ACROSS - 1) return false;
  return wholeBlocks[(j / 2) * BLOCKS_ACROSS + i / 2] === 1;
}

/** Finds the {@link wholeBlock}s, and puts the corners in the middle and along the sides of each on its two triangles. */
function flattenBlocks(ys: Float64Array, closely: (x: number, z: number) => boolean): void {
  wholeBlocks = new Uint8Array(BLOCKS_ACROSS * BLOCKS_ACROSS);
  // Each middle corner, and the two of the square's own corners it lies halfway between.
  const middles = [
    [1, 0, 2],
    [ACROSS, 0, 2 * ACROSS],
    [ACROSS + 1, 2, 2 * ACROSS],
    [ACROSS + 2, 2, 2 * ACROSS + 2],
    [2 * ACROSS + 1, 2 * ACROSS, 2 * ACROSS + 2],
  ] as const;
  const flat = (at: number, [middle, a, b]: (typeof middles)[number]): number => ((ys[at + a] as number) + (ys[at + b] as number)) / 2 - (ys[at + middle] as number);
  const flats: { readonly at: number; readonly block: number; readonly off: number }[] = [];
  let drawn = 0;
  for (let j = 0; j < BLOCKS_ACROSS; j += 1) {
    for (let i = 0; i < BLOCKS_ACROSS; i += 1) {
      const x = (2 * i + 1 - LATTICE_HALF) * LATTICE_PITCH;
      const z = (2 * j + 1 - LATTICE_HALF) * LATTICE_PITCH;
      if (x * x + z * z > LATTICE_REACH * LATTICE_REACH) continue;
      drawn += 8;
      const at = 2 * j * ACROSS + 2 * i;
      // As a share of what it may be moved.
      const off = Math.max(...middles.map((middle) => Math.abs(flat(at, middle)))) / (closely(x, z) ? FLAT_ENOUGH : FLAT_ENOUGH_AFAR);
      if (off <= 1) flats.push({ at, block: j * BLOCKS_ACROSS + i, off });
    }
  }
  flats.sort((a, b) => a.off - b.off || a.at - b.at);
  const starts: number[] = [];
  for (const { at, block, off } of flats) {
    // What is flat already costs nothing to make whole.
    if (off > 1e-3 && drawn - starts.length * SAVED_BY_ONE <= GROUND_TRIANGLES) break;
    wholeBlocks[block] = 1;
    starts.push(at);
  }
  // Only once all are found: a side is shared, and its ends never move.
  for (const at of starts) for (const middle of middles) ys[at + middle[0]] = (ys[at + middle[0]] as number) + flat(at, middle);
}

/** Rounds of {@link easeSteepPlaces}, at the most: what is still steep then is between two things neither of which may move. */
const EASE_PASSES = 400;
/** Metres over the limit that are let be. */
const EASE_NEAR = 0.004;

/** What a corner of the lattice is, to {@link easeSteepPlaces}. */
const LAWN = 0;
const PAVED = 1;
const HELD = 2;

/**
 * **No ground is steeper than it may be**: every side of the lattice that is
 * has its two ends moved together, cut as much as bank, until none is. Pads and
 * the railway stay where they are and the ground comes to meet them, so a slope
 * squeezed between two of them is spread over all the ground there is.
 */
function easeSteepPlaces(heights: Float64Array, held: Uint8Array): void {
  const pull = (a: number, b: number): number => {
    const most = (held[a] !== LAWN && held[b] !== LAWN ? STEEPEST_PAVED : STEEPEST_LAWN) * LATTICE_PITCH;
    const rise = (heights[b] as number) - (heights[a] as number);
    const over = Math.abs(rise) - most;
    // Not moved at all, or many moves too small to look again after would add up to a step.
    if (over <= EASE_NEAR) return 0;
    const aStays = held[a] === HELD;
    const bStays = held[b] === HELD;
    if (aStays && bStays) return 0;
    // Paving moves less than lawn does: it is the bank that gives way to the path.
    const share = aStays ? 0 : bStays ? 1 : held[a] === held[b] ? 0.5 : held[a] === PAVED ? 0.2 : 0.8;
    const move = Math.sign(rise) * over;
    heights[a] = (heights[a] as number) + move * share;
    heights[b] = (heights[b] as number) - move * (1 - share);
    return over;
  };
  // Only what is steep, and then only what moving it made steep: most of the
  // park never is, and is looked at once.
  let look: number[] = Array.from(heights, (_unused, at) => at);
  const nextUp = new Uint8Array(heights.length);
  for (let pass = 0; pass < EASE_PASSES && look.length > 0; pass += 1) {
    const next: number[] = [];
    const moved = (at: number): void => {
      for (const near of [at, at - 1, at - ACROSS]) {
        if (near < 0 || nextUp[near]) continue;
        nextUp[near] = 1;
        next.push(near);
      }
    };
    for (const at of look) {
      if (at % ACROSS < ACROSS - 1 && pull(at, at + 1) > 0) moved(at), moved(at + 1);
      if (at + ACROSS < heights.length && pull(at, at + ACROSS) > 0) moved(at), moved(at + ACROSS);
    }
    for (const at of next) nextUp[at] = 0;
    // There and back again by turns, so a change is carried both ways alike.
    look = next.sort(pass % 2 === 0 ? (a, b) => b - a : (a, b) => a - b);
  }
}

/** How much of each corner is spoken for, 0 to 1: a pad's level ground wholly, and what is within a cell of it partly. */
function takenByPads(pads: readonly LaidPad[]): Float64Array {
  const taken = new Float64Array(ACROSS * ACROSS);
  for (const pad of pads) {
    const reach = pad.reach - pad.bank + LATTICE_PITCH * 1.5;
    const each = (at: number, x: number, z: number): void => {
      const d = fromPad(pad, onSphere(x, z));
      taken[at] = Math.max(taken[at] as number, 1 - smooth(d / (LATTICE_PITCH * 1.5)));
    };
    cornersWithin(pad.x - reach, pad.x + reach, pad.z - reach, pad.z + reach, each);
  }
  return taken;
}

function cornersWithin(x0: number, x1: number, z0: number, z1: number, each: (at: number, x: number, z: number) => void): void {
  const low = (v: number): number => Math.max(-LATTICE_HALF, Math.floor(v / LATTICE_PITCH));
  const high = (v: number): number => Math.min(LATTICE_HALF, Math.ceil(v / LATTICE_PITCH));
  for (let r = low(z0); r <= high(z1); r += 1) {
    for (let c = low(x0); c <= high(x1); c += 1) {
      each((r + LATTICE_HALF) * ACROSS + c + LATTICE_HALF, c * LATTICE_PITCH, r * LATTICE_PITCH);
    }
  }
}

/**
 * The height a bed runs at, along its own line: what was settled for it, no
 * steeper than its grade, and eased. Where the ground is already spoken for — a pad, a bed
 * graded before it — it is what that says, and the line comes to meet it.
 */
function bedProfile(bed: GroundBed, heights: Float64Array, taken: Float64Array, settled: Float64Array): Float64Array {
  const n = bed.points.length;
  const held = new Float64Array(n);
  const run = new Float64Array(n);
  const fixed = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    const p = bed.points[i] as { x: number; z: number };
    fixed[i] = between(taken, p.x, p.z) > 0.9 ? 1 : 0;
    held[i] = fixed[i] ? between(heights, p.x, p.z) : (settled[i] as number);
    const q = bed.points[(i + 1) % n] as { x: number; z: number };
    const a = onSphere(p.x, p.z);
    const b = onSphere(q.x, q.z);
    run[i] = Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2]));
  }
  const wrap = (i: number): number => (bed.closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i)));
  const pieces = bed.closed ? n : n - 1;
  // Held to the grade by moving the two ends of every too-steep piece alike: cut as much as bank.
  const hold = (passes: number): void => {
    for (let pass = 0; pass < passes; pass += 1) {
      let worst = 0;
      for (let k = 0; k < pieces; k += 1) {
        const i = pass % 2 === 0 ? k : pieces - 1 - k;
        const j = wrap(i + 1);
        if (fixed[i] && fixed[j]) continue;
        const rise = (held[j] as number) - (held[i] as number);
        const over = Math.abs(rise) - bed.grade * (run[i] as number);
        if (over <= 0) continue;
        const move = Math.sign(rise) * over;
        const share = fixed[i] ? 0 : fixed[j] ? 1 : 0.5;
        held[i] = (held[i] as number) + move * share;
        held[j] = (held[j] as number) - move * (1 - share);
        worst = Math.max(worst, over);
      }
      if (worst < 1e-3) break;
    }
  };
  hold(300);
  // Eased, so the grade itself changes gently: two running means some ten metres long.
  const out = new Float64Array(n);
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < n; i += 1) {
      let sum = 0;
      for (let k = -2; k <= 2; k += 1) sum += held[wrap(i + k)] as number;
      out[i] = fixed[i] ? (held[i] as number) : sum / 5;
    }
    held.set(out);
  }
  hold(60);
  return held;
}

function grade(heights: Float64Array, taken: Float64Array, held: Uint8Array, bed: GroundBed, settled: Float64Array): void {
  const profile = bedProfile(bed, heights, taken, settled);
  const reach = bed.halfWidth + bed.bank;
  const nearest = new Map<number, { d: number; level: number }>();
  const n = bed.points.length;
  for (let i = 0; i < (bed.closed ? n : n - 1); i += 1) {
    const j = (i + 1) % n;
    const p = bed.points[i] as { x: number; z: number };
    const q = bed.points[j] as { x: number; z: number };
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    const long = dx * dx + dz * dz || 1;
    cornersWithin(Math.min(p.x, q.x) - reach, Math.max(p.x, q.x) + reach, Math.min(p.z, q.z) - reach, Math.max(p.z, q.z) + reach, (at, x, z) => {
      const t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / long));
      const px = x - p.x - dx * t;
      const pz = z - p.z - dz * t;
      const d = Math.sqrt(px * px + pz * pz);
      if (d >= (nearest.get(at)?.d ?? reach)) return;
      nearest.set(at, { d, level: (profile[i] as number) * (1 - t) + (profile[j] as number) * t });
    });
  }
  for (const [at, { d, level }] of nearest) {
    const near = smooth(1 - (d - bed.halfWidth) / bed.bank);
    const say = near * (1 - (taken[at] as number));
    heights[at] = (heights[at] as number) * (1 - say) + level * say;
    taken[at] = Math.max(taken[at] as number, near);
    if (d <= bed.halfWidth && held[at] !== HELD) held[at] = bed.firm ? HELD : PAVED;
  }
}

/** `values` between the lattice's corners at `(x, z)`, in the drawn triangle it lies in. */
function between(values: Float64Array, x: number, z: number): number {
  const u = x / LATTICE_PITCH + LATTICE_HALF;
  const v = z / LATTICE_PITCH + LATTICE_HALF;
  const c = Math.floor(u);
  const r = Math.floor(v);
  const fu = u - c;
  const fv = v - r;
  const at = r * ACROSS + c;
  const right = values[at + 1] as number;
  const down = values[at + ACROSS] as number;
  if (fu + fv <= 1) {
    const corner = values[at] as number;
    return corner + (right - corner) * fu + (down - corner) * fv;
  }
  const corner = values[at + ACROSS + 1] as number;
  return corner + (down - corner) * (1 - fu) + (right - corner) * (1 - fv);
}

/**
 * **The ground's world `y` in column `(x, z)`**: off the lattice's own
 * triangles inside its reach — the drawn terrain, to the bit — and the hills
 * themselves past it.
 *
 * Each cell is cut from its low-x, high-z corner to its high-x, low-z one;
 * `Garden.buildTerrain` cuts the same way.
 */
export function latticeHeight(x: number, z: number): number {
  if (!(Math.abs(x) < LATTICE_REACH && Math.abs(z) < LATTICE_REACH)) {
    if (x * x + z * z >= R * R) return -R;
    return columnY(x, z, paddedHeight(x, z, laidPads));
  }
  return between((lattice ??= bake(laidPads, [], BARE_LAND)), x, z);
}

/**
 * **The ground without its creases**, world `y`: the drawn ground is flat
 * triangles, and what is bent to it in small pieces — a bridge's masonry —
 * would have a piece spanning a crease turned over. This rounds each crease off
 * over a cell of the lattice, and is within a centimetre or two of what is drawn.
 */
export function smoothGroundHeight(x: number, z: number): number {
  const reach = LATTICE_REACH - 2 * LATTICE_PITCH;
  if (!(Math.abs(x) < reach && Math.abs(z) < reach)) return latticeHeight(x, z);
  const values = (lattice ??= bake(laidPads, [], BARE_LAND));
  const u = x / LATTICE_PITCH + LATTICE_HALF;
  const v = z / LATTICE_PITCH + LATTICE_HALF;
  const c = Math.round(u);
  const r = Math.round(v);
  const du = u - c;
  const dv = v - r;
  let sum = 0;
  for (let j = -1; j <= 1; j += 1) {
    const say = j === 0 ? 0.75 - dv * dv : 0.5 * (0.5 + j * dv) * (0.5 + j * dv);
    const row = (r + j) * ACROSS + c;
    sum += say * (0.5 * (0.5 - du) * (0.5 - du) * (values[row - 1] as number) + (0.75 - du * du) * (values[row] as number) + 0.5 * (0.5 + du) * (0.5 + du) * (values[row + 1] as number));
  }
  return sum;
}

/** The pads as laid, for a measure to print. */
export function laidGroundPads(): readonly { readonly id: string; readonly level: number; readonly bank: number }[] {
  return laidPads;
}
