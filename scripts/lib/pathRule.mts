/** Lays a trial set of paths, finds room for a line, and counts the park's own walkers on it (`pathHeat.mts` chooses the lines). */
import type { World } from '../../src/world/World.ts';
import { PATH_GRAPH, distanceToPath, layDesireStreets, layPaths, layStationApproaches } from '../../src/world/pathGraph.ts';
import { drawnCurveOf, type PathEdge, type RouteDefinition } from '../../src/world/paths.ts';
import { setPathGraph } from '../../src/world/parkPlan.ts';
import { GARDEN_PLAY_BOUNDARY } from '../../src/world/boundary.ts';
import { WALKER_PRICES } from '../../src/world/NavGrid.ts';
import { steepestAlong } from '../../src/world/gentleGround.ts';
import { drawnLine } from '../../procgen/world/desirePaths.ts';
import { playerGrid, walk, type Traced, type WalkView } from '../../procgen/world/pavedRoutes.ts';
import { far, insideOne, lengthOf, lineOf, nearestOn, straightened, stretchesOf, type Base, type Place, type Spot, type Stretch } from './pathRefine.mts';

/** The park's dressing: left out while the paths are decided, and put back round them (`pathDressing.mts`). */
export const DRESSING = /^(tree|bush|lamp post|fairy light pole|wooden garden wall|wooden wall post|stone garden wall.*)$/;
const GOES = DRESSING;
/** The widths tried: the park's own paths', and its narrowest. */
const WIDTHS = [2.6, 2] as const;
/** Ground kept between the paving and anything solid. */
const ELBOW = 0.25;
/** The steepest lawn paved: the ground is levelled under a path when a park is laid out. */
const STEEPEST = 0.3;
/** Less grass than this, metres, is a corner cut, narrower than a path is wide. */
export const CORNER_CUT = 3;

export interface Grass { readonly line: Spot[]; readonly metres: number; walks: number; why?: string }
export interface Result {
  readonly edges: readonly PathEdge[];
  readonly stretches: readonly Stretch[];
  readonly grass: readonly Grass[];
  readonly metres: number;
  readonly grassMetres: number;
  readonly round: number;
  /** Metres walked, all the walks together, and how many of them off the paving. */
  readonly walked: number;
  readonly off: number;
  readonly walks: number;
  /** What each walk costs her, in metres of paving, by its two places. */
  readonly pairs: readonly { readonly a: string; readonly b: string; readonly cost: number }[];
  readonly rounds: number;
  readonly settled: boolean;
  readonly circle: string | null;
  readonly lost: readonly string[];
}

export function layOnly(base: Base, edges: readonly PathEdge[]): void {
  setPathGraph({ ...base.graph, edges });
  layStationApproaches(base.approachNodes, []);
  layDesireStreets([]);
  layPaths();
}

/** Take out of the park's solids what gives way to a path, over the whole park or where `here` says. */
export function clearAway(world: World, spots: Iterable<Spot>, reach: number): void {
  const gone = new Map<number, Parameters<World['physics']['remove']>[0]>();
  for (const [x, z] of spots) for (const c of world.physics.groundBlockers(x, z, reach, 1.3) ?? []) if (GOES.test(world.physics.infoOf(c)?.what ?? '')) gone.set(c.handle, c);
  for (const c of gone.values()) world.physics.remove(c);
}

/** Whether anything that stays stands within `reach` of a spot; null for none. */
export function solidsOf(world: World): (x: number, z: number, reach: number) => string | null {
  const known = new Map<string, string | null>();
  return (x, z, reach) => {
    const [qx, qz] = [Math.round(x * 5) / 5, Math.round(z * 5) / 5];
    const key = `${qx},${qz},${reach}`;
    let what = known.get(key);
    if (what === undefined) {
      const solid = (world.physics.groundBlockers(qx, qz, reach, 1.2) ?? []).find((c) => !c.isSensor() && !GOES.test(world.physics.infoOf(c)?.what ?? ''));
      known.set(key, (what = solid ? (world.physics.infoOf(solid)?.what ?? 'something solid') : null));
    }
    return what;
  };
}
type Solids = ReturnType<typeof solidsOf>;

export const along = (line: readonly Spot[], step: number): Spot[] => {
  const out: Spot[] = [line[0]!];
  for (let i = 1; i < line.length; i += 1) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const n = Math.max(1, Math.ceil(far(a, b) / step));
    for (let s = 1; s <= n; s += 1) out.push([a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n]);
  }
  return out;
};

/** Spots a step of a search apart. */
const STEP = 0.5;
/** A way round may be this much longer than the line walked, and no more: a child would not take it. */
const ROUND = 1.3;
/**
 * The shortest way from end to end with room for a path of this width all
 * along it, pulled straight, or null. Near either end anything goes: paving
 * comes up to a door, and joins what is laid.
 */
function roomy(line: readonly Spot[], width: number, solids: Solids): Spot[] | null {
  const [a, b] = [line[0]!, line[line.length - 1]!];
  const most = lengthOf(line) * ROUND + 1;
  const reach = width / 2 + ELBOW;
  const free = (p: Spot): boolean => far(p, a) < 1.5 || far(p, b) < 1.5 || inPaving(p) || (!solids(p[0], p[1], reach) && GARDEN_PLAY_BOUNDARY.distanceToEdge(p[0], p[1]) > reach && !insideOne(p[0], p[1]));
  const at = (k: string): Spot => { const [i, j] = k.split(',').map(Number) as [number, number]; return [a[0] + i * STEP, a[1] + j * STEP]; };
  const cost = new Map<string, number>([['0,0', 0]]);
  const from = new Map<string, string>();
  const shut = new Set<string>();
  const heap = new Heap();
  heap.push('0,0', far(a, b));
  let end: string | null = null;
  for (let k = heap.pop(); k !== null; k = heap.pop()) {
    if (shut.has(k)) continue;
    shut.add(k);
    const p = at(k);
    if (far(p, b) < STEP) { end = k; break; }
    const [i, j] = k.split(',').map(Number) as [number, number];
    for (let di = -1; di <= 1; di += 1) for (let dj = -1; dj <= 1; dj += 1) {
      if (!di && !dj) continue;
      const next = `${i + di},${j + dj}`;
      if (shut.has(next)) continue;
      const q = at(next);
      const c = cost.get(k)! + Math.hypot(di, dj) * STEP;
      if (c + far(q, b) > most || c >= (cost.get(next) ?? Infinity) || !free(q)) continue;
      cost.set(next, c);
      from.set(next, k);
      heap.push(next, c + far(q, b));
    }
  }
  if (end === null) return null;
  const way: Spot[] = [b];
  for (let k: string | undefined = end; k; k = from.get(k)) way.unshift(at(k));
  // Pulled straight: from each spot to the furthest one in plain sight.
  const sees = (p: Spot, q: Spot): boolean => along([p, q], 0.3).every(free);
  const out: Spot[] = [way[0]!];
  for (let i = 0; i < way.length - 1; ) {
    let j = way.length - 1;
    while (j > i + 1 && !sees(way[i]!, way[j]!)) j -= 1;
    out.push(way[j]!);
    i = j;
  }
  return out;
}
/** On paving already, or at its very edge: a new path needs no room of its own there. */
const inPaving = (p: Spot): boolean => distanceToPath(p[0], p[1]) < 0.6;

/** What is nearest first. */
export class Heap {
  private readonly keys: string[] = [];
  private readonly costs: number[] = [];
  push(key: string, cost: number): void {
    let i = this.keys.length;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (this.costs[up]! <= cost) break;
      this.keys[i] = this.keys[up]!;
      this.costs[i] = this.costs[up]!;
      i = up;
    }
    this.keys[i] = key;
    this.costs[i] = cost;
  }
  pop(): string | null {
    if (this.keys.length === 0) return null;
    const top = this.keys[0]!;
    const key = this.keys.pop()!;
    const cost = this.costs.pop()!;
    const n = this.keys.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && this.costs[c + 1]! < this.costs[c]!) c += 1;
        if (this.costs[c]! >= cost) break;
        this.keys[i] = this.keys[c]!;
        this.costs[i] = this.costs[c]!;
        i = c;
      }
      this.keys[i] = key;
      this.costs[i] = cost;
    }
    return top;
  }
}

let serial = 0;
export const edgeOf = (points: readonly Spot[], width: number, name = `new-${(serial += 1)}`): PathEdge => ({ from: 'ring', to: 'ring', paved: true, route: { name, width, closed: false, points: points.map(([x, z]) => [x, z]) } });

/** The widest path along this line that touches nothing solid, or why there is none. */
export function fitted(line: readonly Spot[], solids: Solids): PathEdge | string {
  let why = '';
  for (const width of WIDTHS) {
    for (const points of [straightened(line, 0.5), roomy(line, width, solids)]) {
      if (!points) continue;
      const route: RouteDefinition = { name: 'trial', width, closed: false, points: points.map(([x, z]) => [x, z]) };
      if (!drawnCurveOf(route)) { why ||= 'too short to draw'; continue; }
      const drawn = drawnLine(route);
      const grade = steepestAlong(drawn).grade;
      // The very ends are at a door or a counter, where paving comes up to the wall.
      const inner = along(drawn, 0.5).filter((p) => far(p, drawn[0]!) > 1.5 && far(p, drawn[drawn.length - 1]!) > 1.5 && !inPaving(p));
      const hit = inner.map((p) => [p, solids(p[0], p[1], width / 2 + ELBOW)] as const).find(([, what]) => what);
      if (hit) { why = `no room: ${hit[1]} at (${hit[0].map(Math.round).join(', ')}) leaves less than ${(width + 2 * ELBOW).toFixed(1)} m`; continue; }
      if (inner.some(([x, z]) => insideOne(x, z))) { why = 'goes through the middle of an attraction'; continue; }
      if (grade > STEEPEST) { why = `too steep: ${grade.toFixed(2)}`; continue; }
      return edgeOf(points, width);
    }
  }
  return why;
}

/** Each stretch of a walk that is on grass, its ends on the paving (or where the walk ends). */
function grassOf(run: Traced): { line: Spot[]; metres: number }[] {
  const out: { line: Spot[]; metres: number }[] = [];
  let line: Spot[] | null = null;
  let metres = 0;
  const pts = along(run.path, 0.25);
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i]!;
    if (distanceToPath(p[0], p[1]) >= 0) {
      line ??= i > 0 ? [pts[i - 1]!] : [];
      line.push(p);
      if (i > 0) metres += far(pts[i - 1]!, p);
    } else if (line) {
      out.push({ line: [...line, p], metres });
      line = null;
      metres = 0;
    }
  }
  if (line) out.push({ line, metres });
  return out.filter((g) => g.metres > 0.5 && g.line.length > 1);
}

/** Walks over the same bit of grass, as one: each end and the middle within `ONE` of each other. */
const ONE = 4;
function together(all: readonly { line: Spot[]; metres: number }[]): Grass[] {
  const out: Grass[] = [];
  const marks = (line: readonly Spot[]): Spot[] => [0, 0.25, 0.5, 0.75, 1].map((t) => line[Math.round(t * (line.length - 1))]!);
  const near = (a: readonly Spot[], b: readonly Spot[]): boolean => a.every((p, i) => far(p, b[i]!) < ONE) || a.every((p, i) => far(p, b[b.length - 1 - i]!) < ONE);
  const groups: { mark: Spot[]; all: { line: Spot[]; metres: number }[] }[] = [];
  for (const one of [...all].sort((a, b) => b.metres - a.metres)) {
    const mark = marks(one.line);
    const group = groups.find((g) => near(g.mark, mark));
    if (group) group.all.push(one);
    else groups.push({ mark, all: [one] });
  }
  for (const g of groups) {
    const of = g.all[g.all.length >> 1]!;
    out.push({ line: of.line, metres: of.metres, walks: g.all.length });
  }
  return out.sort((a, b) => b.walks * b.metres - a.walks * a.metres);
}

interface Look { readonly runs: readonly Traced[]; readonly stretches: readonly Stretch[]; readonly grass: Grass[]; readonly small: number; readonly grassMetres: number; readonly round: number; readonly walked: number; readonly off: number; readonly pairs: Result['pairs']; readonly lost: readonly string[] }
export function look(view: WalkView, places: readonly Place[], floors: (x: number, z: number) => boolean): Look {
  const grid = playerGrid(view, WALKER_PRICES);
  const runs: Traced[] = [];
  const lost: string[] = [];
  let ratio = 0;
  const pairs: { a: string; b: string; cost: number }[] = [];
  let walked = 0;
  let off = 0;
  for (let i = 0; i < places.length; i += 1) for (let j = i + 1; j < places.length; j += 1) {
    const [a, b] = [places[i]!, places[j]!];
    const run = walk(view, grid, a.x, a.z, b.x, b.z);
    if (!run.reachedGoal) { lost.push(`${a.id} to ${b.id}`); continue; }
    runs.push(run);
    pairs.push({ a: a.id, b: b.id, cost: run.length + (WALKER_PRICES.grass - 1) * (run.length - run.paved) });
    walked += run.length;
    off += run.length - run.paved;
    ratio += run.length / far([a.x, a.z], [b.x, b.z]);
  }
  // A station's platform is a floor she walks on, and no grass.
  const pieces = runs.flatMap(grassOf).filter((g) => g.line.filter(([x, z]) => floors(x, z)).length < g.line.length / 2);
  return { runs, stretches: stretchesOf(PATH_GRAPH.edges, new Set(), runs, true), grass: together(pieces.filter((g) => g.metres >= CORNER_CUT)), small: pieces.filter((g) => g.metres < CORNER_CUT).length, grassMetres: pieces.reduce((n, g) => n + g.metres, 0), round: ratio / runs.length, walked, off, pairs, lost };
}

const platformOf = (view: WalkView): ((x: number, z: number) => boolean) => {
  const known = new Map<string, boolean>();
  return (x, z) => {
    const key = `${Math.round(x * 2)},${Math.round(z * 2)}`;
    let is = known.get(key);
    if (is === undefined) known.set(key, (is = (view.physics.groundBlockers(x, z, 0.1, 1) ?? []).some((c) => view.physics.infoOf(c)?.what === 'station platform')));
    return is;
  };
};

/** The park's own walkers on these paths: who walks where, and what grass they still cross, and why. */
export function countOn(view: WalkView, base: Base, edges: readonly PathEdge[], places: readonly Place[], solids: Solids, threshold: number): Result {
  layOnly(base, edges);
  const now = look(view, places, platformOf(view));
  const lines = edges.filter((e) => e.paved).map((e) => lineOf(e.route));
  const end = (p: Spot): Spot => { const near = nearestOn(lines, p); return near.off < 2.6 ? near.at : p; };
  for (const g of now.grass) {
    const edge = fitted([end(g.line[0]!), ...straightened(g.line, 0.5).slice(1, -1), end(g.line[g.line.length - 1]!)], solids);
    g.why = g.walks < threshold ? `${g.walks} walks: a path pays from about ${threshold.toFixed(1)}` : typeof edge === 'string' ? edge : 'there is room, but what it would save is less than it costs, or a path near it does';
  }
  return { edges, stretches: now.stretches, grass: now.grass, metres: now.stretches.reduce((m, s) => m + s.own, 0), grassMetres: now.grassMetres, round: now.round, walked: now.walked, off: now.off, walks: now.runs.length, pairs: now.pairs, rounds: 0, settled: true, circle: null, lost: now.lost };
}
