import type { PavedDisc } from './pathCamber';

/**
 * **All the paving as one shape.** Jim, 2 Jan 2027: *"junctions should have rounded kerbs and paths that move seamlessly
 * from one to the next, for any number of paths that meet there"*. Every path, disc and stall's stand is a piece of it;
 * in every corner where two of them meet, and in every scrap of lawn too small to be one, the paving is filled out to a
 * curve: nowhere at its outside does a wheel of {@link ROUND} metres not fit. Nothing is said of junctions, so any
 * number of paths may meet anywhere.
 */

/** The curve in a corner between two paths, metres; the lesser ones are for where there is no room for it. */
const ROUND = 1.6;
const ROUNDS = [ROUND, 1, 0.6, 0.3] as const;
/** How finely the outside is looked along for corners, metres. */
const LOOK = 0.15;
/** The side of the squares the paving is cut in, metres: the ground's own folds fall on their sides. */
export const SQUARE = 0.5;
/** How far the outside may be from the curve it stands for, metres. */
const TRUE_TO = 0.006;

/** A length of a path, `half` metres either side at its start and `halfB` at its end, square or round at either end; or a disc, with both its ends in one place. */
export interface Strip {
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
  readonly half: number;
  readonly halfB: number;
  readonly squareA: boolean;
  readonly squareB: boolean;
  /** Lengths of one path are not a corner with one another unless it turns. */
  readonly owner: number;
}
export const discStrip = ({ x, z, radius }: PavedDisc, owner: number): Strip => ({ ax: x, az: z, bx: x, bz: z, half: radius, halfB: radius, squareA: false, squareB: false, owner });

type Spot = readonly [x: number, z: number];

/** How far (x, z) is in from a strip's side, metres, less than nothing outside it; and its nearest point, for one outside. */
function inside({ ax, az, bx, bz, half: halfA, halfB, squareA, squareB }: Strip, x: number, z: number): { readonly by: number; readonly at: Spot } {
  const long = Math.hypot(bx - ax, bz - az);
  if (long < 1e-9) {
    const half = halfA;
    const off = Math.hypot(x - ax, z - az) || 1e-9;
    return { by: half - off, at: [ax + ((x - ax) * half) / off, az + ((z - az) * half) / off] };
  }
  const [dx, dz] = [(bx - ax) / long, (bz - az) / long];
  const along = (x - ax) * dx + (z - az) * dz;
  const across = (x - ax) * -dz + (z - az) * dx;
  const t = Math.max(0, Math.min(long, along));
  const half = halfA + ((halfB - halfA) * t) / long;
  if (along < 0 ? squareA : along > long && squareB) {
    const past = along < 0 ? -along : along - long;
    const wide = Math.max(-half, Math.min(half, across));
    const end = along < 0 ? 0 : long;
    return { by: -Math.hypot(past, across - wide), at: [ax + dx * end - dz * wide, az + dz * end + dx * wide] };
  }
  const [mx, mz] = [ax + dx * t, az + dz * t];
  const off = Math.hypot(x - mx, z - mz) || 1e-9;
  let by = half - off;
  if (by > 0) by = Math.min(by, squareA ? along : Infinity, squareB ? long - along : Infinity);
  return { by, at: [mx + ((x - mx) * half) / off, mz + ((z - mz) * half) / off] };
}

const CELL = 2;
const keyOf = (i: number, j: number): number => (i + 32768) * 65536 + j + 32768;
class Cells<T> {
  private readonly held = new Map<number, T[]>();
  add(thing: T, xs: readonly number[], zs: readonly number[], reach: number): void {
    for (let i = Math.floor((Math.min(...xs) - reach) / CELL); i <= Math.floor((Math.max(...xs) + reach) / CELL); i += 1)
      for (let j = Math.floor((Math.min(...zs) - reach) / CELL); j <= Math.floor((Math.max(...zs) + reach) / CELL); j += 1) {
        const list = this.held.get(keyOf(i, j));
        if (list) list.push(thing);
        else this.held.set(keyOf(i, j), [thing]);
      }
  }
  at(x: number, z: number): readonly T[] {
    return this.held.get(keyOf(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [];
  }
}

/** Where a wheel rolled along the outside is stopped by a second piece of the paving: it touches both, and nothing past it. */
interface Stop {
  readonly x: number;
  readonly z: number;
  /** There is room to pave what is past it. */
  readonly open: boolean;
}
/** How near to its size a wheel must fit, metres. */
const FITS = 0.002;
/** A stop is asked about as far off as this, metres. What has none nearer is the thin end of a wedge, or a scrap with room for no wheel. */
const STOP_REACH = 5;
const turned = (a: Spot, b: Spot, x: number, z: number): number => (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]);
const within = (plan: readonly Spot[], x: number, z: number): boolean => {
  const way = plan.map((a, i) => turned(a, plan[(i + 1) % plan.length]!, x, z));
  return way.every((w) => w >= -1e-9) || way.every((w) => w <= 1e-9);
};

/** Past this, metres, nothing is asked of a strip: a place this far off is lawn. */
const REACH = 2 * ROUND + 0.5;

export class PavedShape {
  private readonly near = new Cells<Strip>();
  /** By {@link ROUNDS}: where a wheel of that size is stopped. */
  private readonly stops: readonly Cells<Stop>[];
  private readonly strips: readonly Strip[];
  private readonly mayPave: (x: number, z: number) => boolean;

  constructor(strips: readonly Strip[], mayPave: (x: number, z: number) => boolean) {
    this.strips = strips;
    this.mayPave = mayPave;
    for (const s of strips) this.near.add(s, [s.ax, s.bx], [s.az, s.bz], Math.max(s.half, s.halfB) + REACH);
    this.stops = ROUNDS.map((round) => this.stopsOf(round));
  }

  /** The paving before its corners are filled: how far in, and the nearest of its outside to a place on the lawn. */
  private bare(x: number, z: number): { readonly by: number; readonly at: Spot } {
    let most: { readonly by: number; readonly at: Spot } = { by: -REACH, at: [x, z] };
    for (const strip of this.near.at(x, z)) {
      const is = inside(strip, x, z);
      if (is.by > most.by) most = is;
    }
    return most;
  }

  /** How far in from the outside of the paving (x, z) is, metres; less than nothing on the lawn, and no less than {@link REACH} of it. */
  within(x: number, z: number): number {
    const { by, at } = this.bare(x, z);
    if (by >= 0 || by <= -ROUND) return by;
    const off = -by || 1e-9;
    for (let level = 0; level < ROUNDS.length; level += 1) {
      const round = ROUNDS[level]!;
      // A wheel of this size on the outside here covers it, or it is further out than the wheel is wide: lawn.
      if (off >= 2 * round) return by;
      const [wx, wz] = [at[0] + ((x - at[0]) * round) / off, at[1] + ((z - at[1]) * round) / off];
      if (this.bare(wx, wz).by <= FITS - round) return by;
      // No wheel stands there. The nearest that does is stopped in the corner this is in, or beside it.
      let nearest: Stop | null = null;
      let far = Infinity;
      for (const stop of this.stops[level]!.at(x, z)) {
        const d = Math.hypot(x - stop.x, z - stop.z);
        if (d < far) [far, nearest] = [d, stop];
      }
      if (nearest === null ? this.mayPave(x, z) : nearest.open || far <= round) return Math.min(nearest === null ? 1 : far - round, 1);
    }
    return by;
  }

  /** Whose paving is at (x, z), or the nearest to it. */
  ownerAt(x: number, z: number): number {
    let [most, owner] = [-Infinity, 0];
    for (const strip of this.near.at(x, z)) {
      const { by } = inside(strip, x, z);
      if (by > most) [most, owner] = [by, strip.owner];
    }
    return owner;
  }

  private stopsOf(round: number): Cells<Stop> {
    const found = new Cells<Stop>();
    const over = (x: number, z: number, but: Strip): { readonly by: number; readonly at: Spot } => {
      let most: { readonly by: number; readonly at: Spot } = { by: -Infinity, at: [x, z] };
      for (const other of this.near.at(x, z)) {
        if (other === but) continue;
        const is = inside(other, x, z);
        if (is.by > most.by) most = is;
      }
      return { by: most.by + round, at: most.at };
    };
    for (const strip of this.strips) {
      const rim = rimOf(strip, round);
      const past = rim.map(([x, z]) => over(x, z, strip).by);
      for (let i = 0; i < rim.length; i += 1) {
        const k = (i + 1) % rim.length;
        if (past[i]! > 0 === past[k]! > 0) continue;
        const [p, q] = [rim[i]!, rim[k]!];
        const at = (t: number): Spot => {
          // Back on to the rim: between two of its points is a little inside it.
          const [x, z] = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
          const foot = inside(strip, x, z).at;
          const off = Math.hypot(x - foot[0], z - foot[1]) || 1;
          return [foot[0] + ((x - foot[0]) * round) / off, foot[1] + ((z - foot[1]) * round) / off];
        };
        let [low, high] = [0, 1];
        for (let n = 0; n < 20; n += 1) {
          const t = (low + high) / 2;
          const m = at(t);
          if (over(m[0], m[1], strip).by > 0 === past[i]! > 0) low = t;
          else high = t;
        }
        const [x, z] = at((low + high) / 2);
        const other = over(x, z, strip);
        if (Math.abs(other.by) > 0.02) continue;
        if (found.at(x, z).some((stop) => Math.hypot(stop.x - x, stop.z - z) < 1e-3)) continue;
        // From where it touches the one to where it touches the other.
        const [f, g] = [inside(strip, x, z).at, other.at];
        const open = [0, 0.25, 0.5, 0.75, 1].every((t) => this.mayPave(f[0] + (g[0] - f[0]) * t, f[1] + (g[1] - f[1]) * t));
        found.add({ x, z, open }, [x], [z], STOP_REACH);
      }
    }
    return found;
  }

  /** The corners of every square on or beside the paving. */
  private *squares(): Iterable<readonly [number, number]> {
    const done = new Set<number>();
    for (const s of this.strips) {
      const reach = Math.max(s.half, s.halfB) + ROUND + SQUARE;
      for (let i = Math.floor((Math.min(s.ax, s.bx) - reach) / SQUARE); i * SQUARE <= Math.max(s.ax, s.bx) + reach; i += 1)
        for (let j = Math.floor((Math.min(s.az, s.bz) - reach) / SQUARE); j * SQUARE <= Math.max(s.az, s.bz) + reach; j += 1) {
          const key = keyOf(i, j);
          if (done.has(key) || inside(s, i * SQUARE, j * SQUARE).by < -ROUND - SQUARE) continue;
          done.add(key);
          yield [i, j];
        }
    }
  }

  /**
   * The paving in triangles, every one sharing its sides with its neighbours: whole squares two to a square, and the
   * ones the outside runs through cut along it.
   */
  cut(vertex: (x: number, z: number) => number, triangle: (a: number, b: number, c: number) => void): void {
    const done = new Set<number>();
    const depth = new Map<number, number>();
    const at = (i: number, j: number): number => {
      const key = keyOf(i, j);
      let by = depth.get(key);
      if (by === undefined) {
        by = this.within(i * SQUARE, j * SQUARE);
        // A corner all but on the outside is taken to be off it: no hairline is cut there.
        if (by > 0 && by < 0.004) by = -1e-6;
        depth.set(key, by);
      }
      return by;
    };
    const corners = new Map<number, number>();
    const corner = (i: number, j: number): number => {
      const key = keyOf(i, j);
      let v = corners.get(key);
      if (v === undefined) corners.set(key, (v = vertex(i * SQUARE, j * SQUARE)));
      return v;
    };
    const crossings = new Map<string, { readonly v: number; readonly at: Spot }>();
    const crossing = (i: number, j: number, k: number, l: number): { readonly v: number; readonly at: Spot } => {
      const [a, b] = at(i, j) > 0 ? [[i, j], [k, l]] as const : [[k, l], [i, j]] as const;
      const key = `${a[0]},${a[1]},${b[0]},${b[1]}`;
      let it = crossings.get(key);
      if (!it) {
        const between = (t: number): Spot => [(a[0] + (b[0] - a[0]) * t) * SQUARE, (a[1] + (b[1] - a[1]) * t) * SQUARE];
        let [low, high] = [0, 1];
        for (let n = 0; n < 18; n += 1) {
          const t = (low + high) / 2;
          if (this.within(...between(t)) > 0) low = t;
          else high = t;
        }
        const spot = between(low);
        crossings.set(key, (it = { v: vertex(...spot), at: spot }));
      }
      return it;
    };
    /** Points of the outside between two in one square, to within {@link TRUE_TO}. */
    const along = (p: Spot, q: Spot, deep: number): Spot[] => {
      const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (deep === 0 || long < 0.06) return [];
      const [mx, mz] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const [nx, nz] = [(q[1] - p[1]) / long, -(q[0] - p[0]) / long];
      const on = this.within(mx, mz) > 0;
      // Out from the middle of the two if it is on the paving, in if it is not.
      const look = (s: number): boolean => this.within(mx + nx * s, mz + nz * s) > 0;
      let [low, high] = [0, 0];
      for (let s = 0.02; s <= long / 2 + 0.02; s += 0.02) {
        if (look(s) !== on) { high = s; break; }
        if (look(-s) !== on) { high = -s; break; }
      }
      if (high === 0) return [];
      for (let n = 0; n < 12; n += 1) {
        const s = (low + high) / 2;
        if (look(s) === on) low = s;
        else high = s;
      }
      if (Math.abs(low) < TRUE_TO) return [];
      const m: Spot = [mx + nx * low, mz + nz * low];
      return [...along(p, m, deep - 1), m, ...along(m, q, deep - 1)];
    };
    for (const [ci, cj] of this.squares()) for (const [i, j] of [[ci, cj], [ci - 1, cj], [ci, cj - 1], [ci - 1, cj - 1]] as const) {
      if (done.has(keyOf(i, j))) continue;
      done.add(keyOf(i, j));
      const ring = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]] as const;
      const on = ring.map(([a, b]) => at(a, b) > 0);
      const count = on.filter(Boolean).length;
      if (count === 0) continue;
      if (count === 4) {
        const [a, b, c, d] = ring.map(([p, q]) => corner(p, q)) as [number, number, number, number];
        // Cut as the ground is, along x + z.
        triangle(a, b, d);
        triangle(b, c, d);
        continue;
      }
      // Each stretch of its corners that is on the paving, and the outside from its end back to its start.
      for (let s = 0; s < 4; s += 1) {
        if (!on[s] || on[(s + 3) % 4]) continue;
        const shape: { readonly v: number; readonly at: Spot }[] = [];
        const enter = crossing(...ring[(s + 3) % 4]!, ...ring[s]!);
        let e = s;
        for (; on[e % 4]; e += 1) { const [a, b] = ring[e % 4]!; shape.push({ v: corner(a, b), at: [a * SQUARE, b * SQUARE] }); }
        const leave = crossing(...ring[(e - 1) % 4]!, ...ring[e % 4]!);
        shape.push(leave, ...along(leave.at, enter.at, 4).map((p) => ({ v: vertex(...p), at: p })), enter);
        cutEars(shape, triangle);
      }
    }
  }
}

/** Points round a strip, `out` metres from it, close together. */
function rimOf({ ax, az, bx, bz, half, halfB, squareA, squareB }: Strip, out: number): Spot[] {
  const long = Math.hypot(bx - ax, bz - az);
  const [dx, dz] = long < 1e-9 ? [1, 0] : [(bx - ax) / long, (bz - az) / long];
  const points: Spot[] = [];
  const put = (along: number, across: number): void => { points.push([ax + dx * along - dz * across, az + dz * along + dx * across]); };
  const line = (from: Spot, to: Spot): void => {
    const n = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / LOOK));
    for (let k = 0; k < n; k += 1) put(from[0] + ((to[0] - from[0]) * k) / n, from[1] + ((to[1] - from[1]) * k) / n);
  };
  const arc = (along: number, across: number, radius: number, from: number, to: number): void => {
    const n = Math.max(2, Math.ceil((Math.abs(to - from) * radius) / LOOK));
    for (let k = 0; k < n; k += 1) { const a = from + ((to - from) * k) / n; put(along + Math.cos(a) * radius, across + Math.sin(a) * radius); }
  };
  const quarter = Math.PI / 2;
  if (long > 1e-9) line([0, -half - out], [long, -halfB - out]);
  if (squareB) { arc(long, -halfB, out, -quarter, 0); line([long + out, -halfB], [long + out, halfB]); arc(long, halfB, out, 0, quarter); }
  else arc(long, 0, halfB + out, -quarter, quarter);
  if (long > 1e-9) line([long, halfB + out], [0, half + out]);
  if (squareA) { arc(0, half, out, quarter, 2 * quarter); line([-out, half], [-out, -half]); arc(0, -half, out, 2 * quarter, 3 * quarter); }
  else arc(0, 0, half + out, quarter, 3 * quarter);
  return points;
}

/** A shape in one square, its corners in order, cut into triangles. */
function cutEars(shape: { readonly v: number; readonly at: Spot }[], triangle: (a: number, b: number, c: number) => void): void {
  const left = [...shape];
  while (left.length > 3) {
    let best = -1;
    let most = -Infinity;
    for (let i = 0; i < left.length; i += 1) {
      const [a, b, c] = [left[(i + left.length - 1) % left.length]!.at, left[i]!.at, left[(i + 1) % left.length]!.at];
      const area = -turned(a, b, c[0], c[1]);
      if (area <= 1e-9 || left.some(({ at }) => at !== a && at !== b && at !== c && within([a, b, c], at[0], at[1]))) continue;
      const longest = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1]), Math.hypot(a[0] - c[0], a[1] - c[1]));
      // The stoutest first.
      if (area / longest ** 2 > most) [best, most] = [i, area / longest ** 2];
    }
    if (best < 0) break;
    triangle(left[(best + left.length - 1) % left.length]!.v, left[best]!.v, left[(best + 1) % left.length]!.v);
    left.splice(best, 1);
  }
  if (left.length === 3) triangle(left[0]!.v, left[1]!.v, left[2]!.v);
}

/** How far a path's middle or its width may be from a straight between two of the points kept of it, metres. */
const STRAIGHT = 0.008;

/** One path's points as strips, with none kept that a straight would pass through. */
export function stripsOf(line: readonly { readonly x: number; readonly z: number; readonly halfWidth: number }[], owner: number, squareA: boolean, squareB: boolean): Strip[] {
  const keep = [0];
  const between = (from: number, to: number): void => {
    const [a, b] = [line[from]!, line[to]!];
    const long = Math.hypot(b.x - a.x, b.z - a.z);
    let [most, where] = [STRAIGHT, -1];
    for (let i = from + 1; i < to; i += 1) {
      const p = line[i]!;
      const t = long < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / (long * long)));
      const off = Math.max(Math.hypot(p.x - a.x - (b.x - a.x) * t, p.z - a.z - (b.z - a.z) * t), Math.abs(p.halfWidth - a.halfWidth - (b.halfWidth - a.halfWidth) * t));
      if (off > most) [most, where] = [off, i];
    }
    if (where > 0) { between(from, where); between(where, to); }
    else keep.push(to);
  };
  if (line.length > 1) between(0, line.length - 1);
  return keep.slice(1).map((i, k) => {
    const [a, b] = [line[keep[k]!]!, line[i]!];
    return { ax: a.x, az: a.z, bx: b.x, bz: b.z, half: a.halfWidth, halfB: b.halfWidth, squareA: squareA && k === 0, squareB: squareB && k === keep.length - 2, owner };
  });
}

/** How far a path takes to come in by a metre, metres. */
const TAPER = 7;

/**
 * Where a wide path ends among narrower ones it comes in to the widest of them, little by little (Jim, 2 Jan 2027:
 * *"transitions between widths are also awkward and should smoothly taper"*). `runs` are the paths' points, each with
 * the width it has; those widths are what is returned.
 */
export function tapered(runs: readonly (readonly { readonly x: number; readonly z: number; readonly halfWidth: number }[])[], ownWidth: (x: number, z: number) => boolean): number[][] {
  const out = runs.map((run) => run.map((p) => p.halfWidth));
  runs.forEach((run, r) => {
    for (const end of [0, run.length - 1]) {
      const p = run[end]!;
      const mine = p.halfWidth;
      if (ownWidth(p.x, p.z)) continue;
      let widest = 0;
      runs.forEach((other, o) => {
        if (o !== r && other.some((q, i) => i > 0 && offLine(p.x, p.z, other[i - 1]!, q) < 0.3)) widest = Math.max(widest, other[0]!.halfWidth);
      });
      if (widest === 0 || widest >= mine) continue;
      let along = 0;
      for (let i = end, step = end === 0 ? 1 : -1; i >= 0 && i < run.length; i += step) {
        if (i !== end) along += Math.hypot(run[i]!.x - run[i - step]!.x, run[i]!.z - run[i - step]!.z);
        const t = Math.min(1, along / (TAPER * (mine - widest)));
        out[r]![i] = Math.min(out[r]![i]!, widest + (mine - widest) * t * t * (3 - 2 * t));
      }
    }
  });
  return out;
}
function offLine(x: number, z: number, a: { readonly x: number; readonly z: number }, b: { readonly x: number; readonly z: number }): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
}
