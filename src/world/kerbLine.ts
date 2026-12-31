import type { PavedDisc } from './pathCamber';
import { KERB_WIDTH } from './kerbSize';

/**
 * **Where the kerb runs: round the outside of all the paving together.** Read
 * off the paving's own triangles, however many ribbons and discs they came
 * from, so a new layout needs nothing said about its kerbs. `kerbStones.ts`
 * lays the stones along it, and the ground feet meet is laid along it too.
 */

/** A narrower one than this is not laid: the tip of the lawn where two paths part. */
const NARROWEST = 0.1;
/** This far out from an edge there is lawn, or the edge is inside other paving, metres. */
const JUST_OUTSIDE = 0.04;
/** …and so is one with another beside it, running the same way, no further out than this, metres. */
const DOUBLED = 0.2;
/** Ends this near one another are one corner, metres. */
const JOINS = 0.22;
/** A run of kerb shorter than this is not laid, metres. */
const SHORTEST = 0.7;
/** Nearer than this along one run, metres, a kerb is going round a bend and not coming back past itself. */
const BESIDE_ITSELF = 0.8;
/** Points along a kerb are no further apart than this, metres. */
const POINT_EVERY = 1.2;
/** A corner turning more than this has a stone end at it, radians. */
const CORNER = 0.6;

type Plan = readonly [x: number, z: number];

/** A place along a kerb, on the paving's edge. */
export interface KerbPoint {
  readonly x: number;
  readonly z: number;
  /** Out over the lawn from here to the kerb's other side, metres: mitred at a corner, drawn in where another kerb is near. */
  readonly outX: number;
  readonly outZ: number;
  /** Metres along the run. */
  readonly along: number;
  readonly corner: boolean;
}
export interface KerbRun {
  readonly points: readonly KerbPoint[];
  readonly long: number;
  /** It goes all the way round something and meets itself. */
  readonly closed: boolean;
}

const CELL = 1;
const SPOTS = 2 ** 20;
const keyOf = (i: number, j: number): number => (i + 32768) * 65536 + j + 32768;

/** Files things under each square metre they reach. */
class Squares<T> {
  private readonly held = new Map<number, T[]>();
  add(thing: T, plan: readonly Plan[], reach = 0): void {
    const xs = plan.map((p) => p[0]);
    const zs = plan.map((p) => p[1]);
    for (let i = Math.floor((Math.min(...xs) - reach) / CELL); i <= Math.floor((Math.max(...xs) + reach) / CELL); i += 1) {
      for (let j = Math.floor((Math.min(...zs) - reach) / CELL); j <= Math.floor((Math.max(...zs) + reach) / CELL); j += 1) {
        const list = this.held.get(keyOf(i, j));
        if (list) list.push(thing);
        else this.held.set(keyOf(i, j), [thing]);
      }
    }
  }
  at(x: number, z: number): readonly T[] {
    return this.held.get(keyOf(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [];
  }
}

const turned = (a: Plan, b: Plan, x: number, z: number): number => (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]);

/**
 * The runs of kerb round `paving`, a list of triangles in plan, with openings
 * at `stops`: doors, stands, crossings, bridges.
 */
export function kerbRuns(paving: readonly (readonly [Plan, Plan, Plan])[], stops: readonly PavedDisc[]): KerbRun[] {
  const paved = new Squares<readonly [Plan, Plan, Plan]>();
  // By the two spots at its ends, to 2 mm, each spot numbered as it comes.
  const sides = new Map<number, readonly [Plan, Plan]>();
  const spots = new Map<number, number>();
  const named = ([x, z]: Plan): number => {
    const at = (Math.round(x * 500) + SPOTS / 2) * SPOTS + Math.round(z * 500) + SPOTS / 2;
    let spot = spots.get(at);
    if (spot === undefined) spots.set(at, (spot = spots.size));
    return spot;
  };
  for (const [a, b, c] of paving) {
    const way = turned(a, b, c[0], c[1]);
    if (Math.abs(way) < 1e-7) continue;
    const triangle = (way > 0 ? [a, b, c] : [a, c, b]) as [Plan, Plan, Plan];
    paved.add(triangle, triangle);
    // A side two triangles share is inside the paving.
    for (let i = 0; i < 3; i += 1) {
      const [from, to] = [triangle[i]!, triangle[(i + 1) % 3]!];
      const [f, t] = [named(from), named(to)];
      if (f !== t && !sides.delete(t * SPOTS + f)) sides.set(f * SPOTS + t, [from, to]);
    }
  }
  const stopped = new Squares<PavedDisc>();
  for (const stop of stops) stopped.add(stop, [[stop.x, stop.z]], stop.radius);
  const open = (x: number, z: number): boolean =>
    !stopped.at(x, z).some((stop) => Math.hypot(x - stop.x, z - stop.z) < stop.radius);
  const onPaving = (x: number, z: number): boolean =>
    paved.at(x, z).some(([a, b, c]) => turned(a, b, x, z) >= 0 && turned(b, c, x, z) >= 0 && turned(c, a, x, z) >= 0);

  // Two paths laid along one line have an edge each, a few centimetres apart: the outer one has the kerb.
  interface Side { readonly a: Plan; readonly dx: number; readonly dz: number; readonly long: number; readonly i: number }
  const edges: Side[] = [...sides.values()].map(([a, b], i) => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { a, dx: (b[0] - a[0]) / long, dz: (b[1] - a[1]) / long, long, i };
  });
  const filed = new Squares<Side>();
  for (const side of edges) filed.add(side, [side.a, [side.a[0] + side.dx * side.long, side.a[1] + side.dz * side.long]], DOUBLED);
  const doubled = (x: number, z: number, side: Side): boolean =>
    filed.at(x, z).some((other) => {
      if (other === side || other.dx * side.dx + other.dz * side.dz < 0.95) return false;
      const [px, pz] = [other.a[0] - x, other.a[1] - z];
      const along = -(px * other.dx + pz * other.dz);
      if (along < 0 || along > other.long) return false;
      const out = (px + other.dx * along) * side.dz - (pz + other.dz * along) * side.dx;
      return out < DOUBLED && (out > 1e-3 || (out > -1e-3 && other.i < side.i));
    });

  // The lengths with lawn outside. The paving is on the left of each, so out is to the right.
  const lengths: [Plan, Plan][] = [];
  for (const side of edges) {
    const { a, dx, dz, long } = side;
    const at = (s: number): Plan => [a[0] + dx * s, a[1] + dz * s];
    const bare = (s: number): boolean => {
      const [x, z] = at(s);
      return open(x, z) && !onPaving(x + dz * JUST_OUTSIDE, z - dx * JUST_OUTSIDE) && !doubled(x, z, side);
    };
    const looks = Math.max(2, Math.ceil(long / 0.25));
    const change = (from: number, to: number): number => {
      const was = bare(from);
      let [low, high] = [from, to];
      for (let i = 0; i < 9; i += 1) {
        const middle = (low + high) / 2;
        if (bare(middle) === was) low = middle;
        else high = middle;
      }
      return high;
    };
    // Just inside its ends, where its neighbours do not answer for it.
    const place = (i: number): number => Math.min(long - 0.002, Math.max(0.002, (i / looks) * long));
    let start = bare(place(0)) ? 0 : null;
    for (let i = 1; i <= looks; i += 1) {
      const is = bare(place(i));
      if (is && start === null) start = change(place(i - 1), place(i));
      else if (!is && start !== null) {
        lengths.push([at(start), at(change(place(i - 1), place(i)))]);
        start = null;
      }
    }
    if (start !== null) lengths.push([at(start), at(long)]);
  }
  return joined(lengths).flatMap((line) => measured(line.points, line.closed)).filter((run) => run.long >= SHORTEST);
}

/** Where one length gives over to the next: its end, or where the two of them would cross if that is a little further on. */
function corner([a, b]: readonly [Plan, Plan], next: readonly [Plan, Plan] | undefined): Plan {
  if (!next) return b;
  const [c, d] = next;
  const [dx, dz, ex, ez] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
  const across = dx * ez - dz * ex;
  if (Math.abs(across) < 0.2 * Math.hypot(dx, dz) * Math.hypot(ex, ez)) return b;
  const t = ((c[0] - a[0]) * ez - (c[1] - a[1]) * ex) / across;
  const meet: Plan = [a[0] + dx * t, a[1] + dz * t];
  return Math.hypot(meet[0] - b[0], meet[1] - b[1]) < 2 * JOINS && Math.hypot(meet[0] - c[0], meet[1] - c[1]) < 2 * JOINS ? meet : b;
}

/** End to end into lines, in the order they run. */
function joined(lengths: readonly [Plan, Plan][]): { points: Plan[]; closed: boolean }[] {
  const starts = new Squares<number>();
  lengths.forEach(([a], i) => starts.add(i, [a], JOINS));
  const next = new Int32Array(lengths.length).fill(-1);
  const taken = new Uint8Array(lengths.length);
  // Nearest first, so a corner is not given to a length that only passes by.
  const pairs: [number, number, number][] = [];
  lengths.forEach(([, b], i) => {
    for (const j of starts.at(b[0], b[1])) if (j !== i) pairs.push([Math.hypot(lengths[j]![0][0] - b[0], lengths[j]![0][1] - b[1]), i, j]);
  });
  for (const [far, i, j] of pairs.sort((one, other) => one[0] - other[0])) {
    if (far > JOINS || next[i] !== -1 || taken[j]) continue;
    next[i] = j;
    taken[j] = 1;
  }
  const lines: { points: Plan[]; closed: boolean }[] = [];
  const done = new Uint8Array(lengths.length);
  const follow = (first: number): void => {
    const points: Plan[] = [lengths[first]![0]];
    let i = first;
    while (i !== -1 && !done[i]) {
      done[i] = 1;
      points.push(corner(lengths[i]!, lengths[next[i]!]));
      i = next[i]!;
    }
    lines.push({ points, closed: i === first });
  };
  lengths.forEach((_, i) => { if (!taken[i]) follow(i); });
  lengths.forEach((_, i) => { if (!done[i]) follow(i); });
  return lines;
}

/** A line with its points spaced, and how far out the kerb goes at each. */
function measured(line: readonly Plan[], closed: boolean): KerbRun[] {
  // No two points on one spot, and long straights divided.
  const spaced: Plan[] = [];
  for (const p of line) {
    const last = spaced.at(-1);
    const far = last ? Math.hypot(p[0] - last[0], p[1] - last[1]) : Infinity;
    if (far < 0.03) continue;
    const pieces = last ? Math.ceil(far / POINT_EVERY) : 1;
    for (let k = 1; k <= pieces; k += 1) spaced.push(last ? [last[0] + ((p[0] - last[0]) * k) / pieces, last[1] + ((p[1] - last[1]) * k) / pieces] : p);
  }
  if (closed && spaced.length > 2) spaced[spaced.length - 1] = spaced[0]!;
  const n = spaced.length;
  if (n < 2) return [];
  const way = (i: number): Plan => {
    const [a, b] = [spaced[i]!, spaced[i + 1]!];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
  };
  let along = 0;
  const points = spaced.map(([x, z], i): KerbPoint => {
    if (i > 0) along += Math.hypot(x - spaced[i - 1]![0], z - spaced[i - 1]![1]);
    const before = i > 0 ? way(i - 1) : closed ? way(n - 2) : way(0);
    const after = i < n - 1 ? way(i) : closed ? way(0) : way(n - 2);
    let [dx, dz] = [before[0] + after[0], before[1] + after[1]];
    const long = Math.hypot(dx, dz) || 1;
    [dx, dz] = [dx / long, dz / long];
    // A mitre: as far out as both sides' stones reach, and no further than a stone and a half.
    const reach = KERB_WIDTH / Math.max(0.65, dx * after[0] + dz * after[1]);
    const turn = Math.abs(Math.atan2(before[0] * after[1] - before[1] * after[0], before[0] * after[0] + before[1] * after[1]));
    return { x, z, outX: dz * reach, outZ: -dx * reach, along, corner: turn > CORNER };
  });
  return [{ points, long: along, closed }];
}

/** Draws in each kerb where another is nearer than both their widths: they meet half way. Runs left too narrow end there. */
export function madeRoom(runs: readonly KerbRun[]): KerbRun[] {
  interface Side { readonly run: KerbRun; readonly i: number }
  const near = new Squares<Side>();
  for (const run of runs) for (let i = 0; i + 1 < run.points.length; i += 1) near.add({ run, i }, [run.points[i]!, run.points[i + 1]!].map((p) => [p.x, p.z]), 2 * KERB_WIDTH);
  const off = ({ run, i }: Side, x: number, z: number): number => {
    const [a, b] = [run.points[i]!, run.points[i + 1]!];
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
  };
  return runs.flatMap((run) => {
    const room = run.points.map((p) => {
      const wide = Math.hypot(p.outX, p.outZ);
      const own = (side: Side): boolean => {
        if (side.run !== run) return false;
        const apart = Math.max(run.points[side.i]!.along - p.along, p.along - run.points[side.i + 1]!.along);
        return apart < BESIDE_ITSELF || (run.closed && run.long - run.points[side.i + 1]!.along + p.along < BESIDE_ITSELF) || (run.closed && run.long - p.along + run.points[side.i]!.along < BESIDE_ITSELF);
      };
      const clear = (t: number): boolean => {
        const [x, z] = [p.x + p.outX * t, p.z + p.outZ * t];
        return !near.at(x, z).some((side) => !own(side) && off(side, x, z) < wide * t * 0.98);
      };
      if (clear(1)) return 1;
      let [low, high] = [0, 1];
      for (let k = 0; k < 7; k += 1) {
        const middle = (low + high) / 2;
        if (clear(middle)) low = middle;
        else high = middle;
      }
      return low;
    });
    const out: KerbRun[] = [];
    let points: KerbPoint[] = [];
    const end = (whole: boolean): void => {
      const from = points[0]?.along ?? 0;
      const long = (points.at(-1)?.along ?? 0) - from;
      if (long >= SHORTEST) out.push({ points: points.map((p) => ({ ...p, along: p.along - from })), long, closed: whole && run.closed });
      points = [];
    };
    run.points.forEach((p, i) => {
      if (Math.hypot(p.outX, p.outZ) * room[i]! < NARROWEST) end(false);
      else points.push({ ...p, outX: p.outX * room[i]!, outZ: p.outZ * room[i]! });
    });
    end(points.length === run.points.length);
    return out;
  });
}
