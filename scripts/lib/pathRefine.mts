/**
 * **Refines the paths of a park that is already built**: every place is walked
 * to from every other, grass that is walked on often becomes a path, a path
 * that is hardly walked on is lifted, and round again until nothing changes.
 * Nothing but the paths moves, and what grows where a path goes.
 *
 * Jim, 1 Jan 2027: *"plot every attraction to every other one. Where the grass
 * is walked on, add a path, and where a path is unused remove it. Continue this
 * until all paths are used and no routes needed to walk on grass."*
 *
 * The walker is the game's own (`NavGrid`), the streets are laid by the park's
 * own street layer with its own refusals (`layDesireStreet`), and a path is the
 * park's own kind of route. `scripts/refine-paths.mts` runs it and draws it.
 */
import { CONNECTOR_WIDTH, STREET_PITCH, layDesireStreet, desireJunction } from '../../procgen/world/paths.ts';
import { MIN_DESIRE_STRETCH, drawnLine, grassStretches, streetUnderASolid, type GrassStretch } from '../../procgen/world/desirePaths.ts';
import { pavedOnlyLattice, playerGrid, walk, type PavedOnlyLattice, type Traced, type WalkView } from '../../procgen/world/pavedRoutes.ts';
import { PLAYER_PUT_DOWN } from '../../src/entities/Player.ts';
import { GARDEN_PLAY_BOUNDARY } from '../../src/world/boundary.ts';
import { PATH_KERB_OVERHANG, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { NavGrid, WALKER_PRICES, type RoutePrices } from '../../src/world/NavGrid.ts';
import { steepestAlong } from '../../src/world/gentleGround.ts';
import { PARK_LAYOUT } from '../../src/world/parkLayout.ts';
import { ENTRANCE_GATE_X, ENTRANCE_GATE_Z } from '../../src/world/entrance/layout.ts';
import { setPathGraph, planPart } from '../../src/world/parkPlan.ts';
import { PATH_GRAPH, distanceToPath, layDesireStreets, layPaths, layStationApproaches } from '../../src/world/pathGraph.ts';
import { PLAZA, drawnCurveOf, latticeStateSnapshot, pointStandsOnABridgeRamp, restoreLatticeState, type PathEdge, type PathGraph, type RouteDefinition } from '../../src/world/paths.ts';
import { MIN_STREET_RUN, STREET_LINE_TOLERANCE } from '../../src/world/pavingLegibility.ts';
import { pathBreadth } from '../../src/world/pathPurpose.ts';

export type Spot = readonly [number, number];

export interface Params {
  /** Walks a stretch of grass needs to become a path. */
  readonly m: number;
  /** Walks a stretch of path needs to stay one. */
  readonly n: number;
  /** What a metre of grass costs, to one of paving. */
  readonly grass: number;
  /** The most times round. */
  readonly rounds: number;
  /** `streets`: on the park's street grid, by its own rules. `feet`: along the very line walked. */
  readonly shape: 'streets' | 'feet';
}

export interface Place {
  readonly id: string;
  readonly x: number;
  readonly z: number;
}

/** What grows or stands on the grass and gives way to a path, as it has when a park is solved. */
const GIVES_WAY = /^(tree|bush|lamp post|fairy light pole|wooden garden wall|wooden wall post|stone garden wall.*)$/;
const givesWay = (what: string): boolean => GIVES_WAY.test(what);

export const far = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]); // flat-ok: a map of the park, as the street lattice is

/** Places nearer each other than this are one place to walk to: a ride's gate and its own counter. */
const ONE_PLACE = 6;

/**
 * Every place to walk between: the gate, the fountain, every attraction's door
 * or counter, the stations, and the foot of the Skyride's stairs. Where a ride
 * puts her down is not one (`pathPurpose.ts`), but for the Rail Race, whose way
 * in it is, and the slide, whose way in is the castle. `lawn`: places that keep off the paths by their own rule, walked to
 * as far as the paving nearest them.
 */
export function placesOf(graph: PathGraph, lawn: readonly Place[]): Place[] {
  const places: Place[] = [];
  const add = (place: Place): void => {
    if (!places.some((other) => far([other.x, other.z], [place.x, place.z]) < ONE_PLACE)) places.push(place);
  };
  for (const { id, kind, x, z } of graph.nodes) {
    if (kind === 'exit' && id !== 'exit-railRace' && id !== 'exit-ginormousSlide' && !id.startsWith('stairs-')) continue;
    if (kind !== 'plaza') add({ id, x, z });
    // Nobody stands in the middle of the fountain: on the paving round it, on the gate's side.
    else add({ id: 'fountain', x, z: z + PLAZA.radius - 1 });
  }
  for (const { id, x, z } of lawn) {
    const [px, pz] = desireJunction(graph, x, z);
    add({ id, x: px, z: pz });
  }
  return places;
}

/** A stretch of a route between two places where paths meet, and how many walks go along it. */
export interface Stretch {
  readonly edge: PathEdge;
  readonly from: number;
  readonly to: number;
  readonly line: readonly Spot[];
  readonly walks: number;
  /** Metres of it that no earlier stretch has drawn already. */
  readonly own: number;
  readonly held: boolean;
}

export interface Census {
  readonly runs: readonly { readonly a: Place; readonly b: Place; readonly run: Traced }[];
  readonly stretches: readonly Stretch[];
  readonly grass: readonly GrassStretch[];
  readonly length: number;
  readonly unused: number;
  readonly grassMetres: number;
  /** Mean of a walk's length over the straight line between its ends. */
  readonly round: number;
  readonly lost: readonly string[];
}

/** The start of the paths: what every trial goes back to. */
export interface Base {
  readonly graph: PathGraph;
  readonly approachNodes: PathGraph['nodes'];
  readonly approaches: readonly PathEdge[];
  readonly lattice: ReturnType<typeof latticeStateSnapshot>;
}
export function baseOf(): Base {
  const graph = planPart('pathGraph');
  const own = new Set(graph.edges);
  const nodes = new Set(graph.nodes);
  return { graph, approaches: PATH_GRAPH.edges.filter((e) => !own.has(e)), approachNodes: PATH_GRAPH.nodes.filter((n) => !nodes.has(n)), lattice: latticeStateSnapshot() };
}

/** Lay the network with these for its edges. */
export function relay(base: Base, edges: readonly PathEdge[]): void {
  setPathGraph({ ...base.graph, edges });
  layStationApproaches(base.approachNodes, base.approaches);
  layDesireStreets([]);
  layPaths();
}

/** Within this of a path's middle line, a walk is along it, whatever the width: the walker keeps off the kerb. */
const ALONG = (width: number): number => width / 2 + PATH_KERB_OVERHANG;
/** Two middle lines this near are one path. */
const SAME_LINE = 0.9;
/** As the street layer keeps its streets from the gate: the road into the park is trimmed to the paving there. */
const GATE_KEEP = 20;

const drawnOf = new WeakMap<RouteDefinition, Spot[]>();
/** A route's middle line as it is drawn, a point about every half metre. */
export function lineOf(route: RouteDefinition): Spot[] {
  let line = drawnOf.get(route);
  if (!line) {
    line = [];
    for (const p of drawnLine(route)) {
      const last = line[line.length - 1];
      if (last) {
        const steps = Math.ceil(far(last, p) / 0.5);
        for (let s = 1; s < steps; s += 1) line.push([last[0] + ((p[0] - last[0]) * s) / steps, last[1] + ((p[1] - last[1]) * s) / steps]);
      }
      line.push(p);
    }
    drawnOf.set(route, line);
  }
  return line;
}
export const lengthOf = (line: readonly Spot[]): number => line.reduce((sum, p, i) => sum + (i ? far(line[i - 1]!, p) : 0), 0);

/** The nearest point of any of these lines, and how far it is. */
export function nearestOn(lines: readonly (readonly Spot[])[], p: Spot): { at: Spot; off: number } {
  let best = { at: p, off: Infinity };
  for (const line of lines) {
    for (let i = 1; i < line.length; i += 1) {
      const [a, b] = [line[i - 1]!, line[i]!];
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      const at: Spot = [a[0] + dx * t, a[1] + dz * t];
      const off = far(p, at);
      if (off < best.off) best = { at, off };
    }
  }
  return best;
}

/** Cut every drawn route where another joins, leaves or crosses it, and count the walks along each piece. */
export function stretchesOf(edges: readonly PathEdge[], held: ReadonlySet<PathEdge>, paths: readonly Traced[], apart = false): Stretch[] {
  const drawn = edges.filter((edge) => edge.paved);
  // Every walk, a point every quarter metre, in cells.
  const cells = new Map<string, { x: number; z: number; walk: number }[]>();
  const CELL = 2;
  paths.forEach((run, walkIndex) => {
    for (let i = 1; i < run.path.length; i += 1) {
      const [a, b] = [run.path[i - 1]!, run.path[i]!];
      const steps = Math.max(1, Math.ceil(far(a, b) / 0.25));
      for (let s = 0; s < steps; s += 1) {
        const [x, z] = [a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps];
        const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
        let cell = cells.get(key);
        if (!cell) cells.set(key, (cell = []));
        cell.push({ x, z, walk: walkIndex });
      }
    }
  });
  const walksAt = (p: Spot, reach: number): number => {
    const seen = new Set<number>();
    const [cx, cz] = [Math.floor(p[0] / CELL), Math.floor(p[1] / CELL)];
    const r = Math.ceil(reach / CELL);
    for (let dx = -r; dx <= r; dx += 1) for (let dz = -r; dz <= r; dz += 1)
      for (const q of cells.get(`${cx + dx},${cz + dz}`) ?? []) if (!seen.has(q.walk) && Math.hypot(q.x - p[0], q.z - p[1]) < reach) seen.add(q.walk);
    return seen.size;
  };
  const out: Stretch[] = [];
  const done: Spot[][] = [];
  for (const edge of drawn) {
    const line = lineOf(edge.route);
    const others = drawn.filter((other) => other !== edge).map((other) => lineOf(other.route));
    // Which other paths run where this one does, point by point: where that changes, paths meet.
    const company = line.map((p) => others.map((other) => (nearestOn([other], p).off < SAME_LINE ? '1' : '0')).join(''));
    const cuts = [0];
    for (let i = 1; i < line.length; i += 1) if (company[i] !== company[i - 1]) cuts.push(i);
    cuts.push(line.length - 1);
    if (apart) {
      // …and where the walks along it stop or start, for three metres or more.
      const idle = line.map((p) => walksAt(p, ALONG(edge.route.width)) === 0);
      for (let i = 1, from = 0; i <= idle.length; i += 1) {
        if (i < idle.length && idle[i] === idle[from]) continue;
        if (idle[from] && lengthOf(line.slice(from, i)) >= 3) cuts.push(from, Math.min(line.length - 1, i));
        from = i;
      }
      cuts.sort((p, q) => p - q);
    }
    for (let c = 1; c < cuts.length; c += 1) {
      const [from, to] = [cuts[c - 1]!, cuts[c]!];
      if (to <= from) continue;
      const piece = line.slice(from, to + 1);
      // The middle half of it: at either end the walks round the corner touch it too.
      const counts = piece.slice(Math.floor(piece.length / 4), Math.ceil((piece.length * 3) / 4) + 1).map((p) => walksAt(p, ALONG(edge.route.width))).sort((a, b) => a - b);
      let own = 0;
      for (let i = 1; i < piece.length; i += 1) if (nearestOn(done, piece[i]!).off >= SAME_LINE) own += far(piece[i - 1]!, piece[i]!);
      const nearGate = piece.some((p) => far(p, [ENTRANCE_GATE_X, ENTRANCE_GATE_Z]) < GATE_KEEP);
      out.push({ edge, from, to, line: piece, walks: counts[counts.length >> 1] ?? 0, own, held: held.has(edge) || edge.route.closed || nearGate });
    }
    done.push(line);
  }
  return out;
}

/** Less grass than this, metres, is a corner cut (`MIN_DESIRE_STRETCH`, `procgen/world/desirePaths.ts`). */
const LAWN_CROSSED = MIN_DESIRE_STRETCH;

export function census(view: WalkView, places: readonly Place[], held: ReadonlySet<PathEdge>, prices: RoutePrices): Census {
  const grid = playerGrid(view, prices);
  const runs: { a: Place; b: Place; run: Traced }[] = [];
  const lost: string[] = [];
  for (let i = 0; i < places.length; i += 1) {
    for (let j = i + 1; j < places.length; j += 1) {
      const [a, b] = [places[i]!, places[j]!];
      const run = walk(view, grid, a.x, a.z, b.x, b.z);
      if (run.reachedGoal) runs.push({ a, b, run });
      else lost.push(`${a.id} to ${b.id}`);
    }
  }
  // A station's platform is a floor she walks on, and no grass.
  const onFloor = new Map<string, boolean>();
  const floorAt = (x: number, z: number): boolean => {
    const key = `${Math.round(x * 2)},${Math.round(z * 2)}`;
    let floor = onFloor.get(key);
    if (floor === undefined) onFloor.set(key, (floor = (view.physics.groundBlockers(x, z, 0.1, 1) ?? []).some((c) => view.physics.infoOf(c)?.what === 'station platform')));
    return floor;
  };
  const overFloor = (line: readonly Spot[]): number => line.reduce((sum, p, i) => sum + (i > 0 && floorAt(p[0], p[1]) ? far(line[i - 1]!, p) : 0), 0);
  const grass = runs.flatMap(({ run }) => grassStretches(run)).map((of) => ({ of, floor: overFloor(of.line) }));
  const stretches = stretchesOf(PATH_GRAPH.edges, held, runs.map(({ run }) => run));
  return {
    runs,
    stretches,
    grass: grass.filter(({ of, floor }) => of.grass - floor >= LAWN_CROSSED).map(({ of }) => of),
    length: stretches.reduce((sum, s) => sum + s.own, 0),
    unused: stretches.reduce((sum, s) => sum + (s.walks === 0 ? s.own : 0), 0),
    grassMetres: runs.reduce((sum, { run }) => sum + run.length - run.paved, 0) - grass.reduce((sum, { floor }) => sum + floor, 0),
    round: runs.reduce((sum, { a, b, run }) => sum + run.length / far([a.x, a.z], [b.x, b.z]), 0) / runs.length,
    lost,
  };
}

/**
 * The pieces of a route that stay, each a route of its own. Its corners are the
 * route's own corners, and an end that was cut is taken to the middle line of
 * the path it now ends on.
 */
export function cutRoute(edge: PathEdge, keep: readonly Stretch[], lines: (route: RouteDefinition) => readonly (readonly Spot[])[]): PathEdge[] {
  const line = lineOf(edge.route);
  const along: number[] = [];
  let at = 0;
  for (const point of edge.route.points) {
    let best = at;
    for (let i = at; i < line.length; i += 1) if (far(line[i]!, point) < far(line[best]!, point)) best = i;
    along.push((at = best));
  }
  const spans: [number, number][] = [];
  for (const { from, to } of [...keep].sort((a, b) => a.from - b.from)) {
    const last = spans[spans.length - 1];
    if (last && last[1] === from) last[1] = to;
    else spans.push([from, to]);
  }
  const ends = [0, line.length - 1];
  return spans.flatMap(([from, to], i): PathEdge[] => {
    if (from === ends[0] && to === ends[1]) return [edge];
    const corners = edge.route.points.filter((_, k) => along[k]! > from + 1 && along[k]! < to - 1);
    const join = (index: number): Spot => {
      const near = nearestOn(lines(edge.route), line[index]!);
      return near.off < 3 ? near.at : line[index]!;
    };
    const first = from === ends[0] ? edge.route.points[0]! : join(from);
    const last = to === ends[1] ? edge.route.points[edge.route.points.length - 1]! : join(to);
    const points = [first, ...corners, last];
    if (lengthOf(points) < edge.route.width) return [];
    const route: RouteDefinition = { ...edge.route, name: i === 0 ? edge.route.name : `${edge.route.name}~${i + 1}`, points: points.map(([x, z]) => [x, z]) };
    return [{ from: from === ends[0] ? edge.from : 'ring', to: to === ends[1] ? edge.to : 'ring', paved: true, route }];
  });
}

/** The longest piece nobody walks, metres, kept for the sake of the path it joins to the rest. */
const GAP = 8;

/** Lifts every stretch walked fewer than `n` times, the least walked first, that no place is cut off without. */
function lift(base: Base, edges: readonly PathEdge[], now: Census, places: readonly Place[], params: Params, keep: ReadonlySet<string>, say: (s: string) => void): { edges: PathEdge[]; lifted: Stretch[] } {
  const gone = new Set<Stretch>();
  const laid = edges.filter((edge) => edge.paved);
  const isOwn = new Set(laid);
  const without = (out: ReadonlySet<Stretch>): PathEdge[] => {
    const byEdge = new Map<PathEdge, Stretch[]>();
    for (const s of now.stretches) if (isOwn.has(s.edge) && !out.has(s)) byEdge.set(s.edge, [...(byEdge.get(s.edge) ?? []), s]);
    const lines = (route: RouteDefinition): (readonly Spot[])[] => [
      ...[...now.stretches].filter((s) => s.edge.route !== route && !out.has(s)).map((s) => s.line),
    ];
    return edges.flatMap((edge) => (edge.paved ? cutRoute(edge, byEdge.get(edge) ?? [], lines) : [edge]));
  };
  const reached = (): Set<Place> => {
    const paving = pavedOnlyLattice();
    const from = places[0]!;
    return new Set(places.filter((p) => distanceToPath(p.x, p.z) < -PLAYER_RADIUS / 2 && Number.isFinite(paving.distance(from.x, from.z, p.x, p.z))));
  };
  const before = reached();
  const asked = now.stretches.filter((s) => isOwn.has(s.edge) && !s.held && s.walks < params.n && !keep.has(spotKey(s.line))).sort((a, b) => a.walks - b.walks || b.own - a.own);
  // All at once is right nearly always; where it cuts a place off, half of them, and half of those.
  const tryLifting = (some: readonly Stretch[]): void => {
    if (some.length === 0) return;
    for (const s of some) gone.add(s);
    relay(base, without(gone));
    const now = reached();
    if ([...before].every((p) => now.has(p))) return;
    for (const s of some) gone.delete(s);
    if (some.length === 1) return;
    tryLifting(some.slice(0, some.length >> 1));
    tryLifting(some.slice(some.length >> 1));
  };
  tryLifting(asked);
  // A path whose end is left in the grass keeps the piece that joined it, if that is short.
  const touches = (p: Spot, line: readonly Spot[]): boolean => nearestOn([line], p).off < 1.5;
  /** Which ways a stretch leads from here, where it comes by. */
  const waysFrom = (p: Spot, line: readonly Spot[]): number[] => {
    if (!touches(p, line)) return [];
    return [line[0]!, line[line.length - 1]!, ...line].filter((q) => Math.abs(far(p, q) - 3) < 0.6).map((q) => Math.atan2(q[1] - p[1], q[0] - p[0]));
  };
  const apart = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  for (let again = true; again; ) {
    again = false;
    const kept = now.stretches.filter((s) => !gone.has(s));
    for (const s of kept) {
      for (const end of [s.line[0]!, s.line[s.line.length - 1]!]) {
        // An end in the grass: every path that comes by comes from the same side.
        const ways = kept.flatMap((other) => waysFrom(end, other.line));
        if (places.some((p) => far([p.x, p.z], end) < 3) || Math.hypot(end[0] - PLAZA.x, end[1] - PLAZA.z) < PLAZA.radius || ways.some((way) => apart(way, ways[0]!) > 0.7)) continue;
        if (s.walks === 0) continue;
        // Only a piece that closes the gap: one that leads on to another end in the grass would be no better.
        const closes = (g: Stretch): boolean => {
          const other = far(g.line[0]!, end) > far(g.line[g.line.length - 1]!, end) ? g.line[0]! : g.line[g.line.length - 1]!;
          return kept.some((k) => k.edge !== s.edge && touches(other, k.line));
        };
        const next = [...gone].filter((g) => (g.walks > 0 || g.own < GAP) && touches(end, g.line) && closes(g)).sort((a, b) => b.walks - a.walks || a.own - b.own)[0];
        if (next) again = gone.delete(next);
      }
      if (again) break;
    }
  }
  const left = without(gone);
  relay(base, left);
  for (const s of gone) if (s.own > 1) say(`  lifted ${s.own.toFixed(0)} m of ${s.edge.route.name} at ${fmt(s.line[s.line.length >> 1]!)}, walked ${s.walks} times`);
  return { edges: left, lifted: [...gone] };
}

/**
 * The steepest bare lawn a path is laid over here. The ground is levelled under
 * a path when the park is laid out (`groundPads.ts`, `pathBed`), so this is not
 * the climb she has in the end (`PATH_GRADE_MOST`, which the park's checks hold
 * the finished path to).
 */
const LEVELLED = 0.3;

const fmt = (p: Spot): string => `(${p[0].toFixed(0)}, ${p[1].toFixed(0)})`;
/** Where a stretch is, to a few metres: how a path that was lifted is known again when the walks ask for it back. */
const spotKey = (line: readonly Spot[]): string => {
  const p = line[line.length >> 1]!;
  return `${Math.round(p[0] / 6)},${Math.round(p[1] / 6)}`;
};

interface Line {
  readonly of: GrassStretch;
  readonly walks: number;
}
/** Walks that leave the paving and come back to it this near each other walk one line. */
const ONE_LINE = 6;
/** The grass walked at least `m` times, many near walks as the one in their middle, the most walked first. */
function linesWalked(grass: readonly GrassStretch[], m: number): Line[] {
  const near = (a: GrassStretch, b: GrassStretch): number =>
    Math.min(Math.max(far(a.from, b.from), far(a.to, b.to)), Math.max(far(a.from, b.to), far(a.to, b.from)));
  const out: Line[] = [];
  let left = [...grass];
  while (left.length > 0) {
    let best = { of: left[0]!, with: [] as GrassStretch[], sum: Infinity };
    for (const of of left) {
      const together = left.filter((other) => near(of, other) < ONE_LINE);
      const sum = together.reduce((s, other) => s + near(of, other), 0);
      if (together.length > best.with.length || (together.length === best.with.length && sum < best.sum)) best = { of, with: together, sum };
    }
    if (best.with.length < m) break;
    out.push({ of: best.of, walks: best.with.length });
    const taken = new Set(best.with);
    left = left.filter((other) => !taken.has(other));
  }
  return out;
}

/** The same line with every point that is not a corner out. */
export function straightened(line: readonly Spot[], slack: number): Spot[] {
  if (line.length < 3) return [...line];
  const [a, b] = [line[0]!, line[line.length - 1]!];
  let worst = { i: 0, off: 0 };
  for (let i = 1; i < line.length - 1; i += 1) {
    const off = nearestOn([[a, b]], line[i]!).off;
    if (off > worst.off) worst = { i, off };
  }
  if (worst.off <= slack) return [a, b];
  return [...straightened(line.slice(0, worst.i + 1), slack), ...straightened(line.slice(worst.i), slack).slice(1)];
}

/**
 * The plain ways from one path to another along the park's own two directions,
 * the shortest first: straight, round one corner, or over, along and over, the
 * middle leg anywhere between the two and a little way outside them.
 */
function squareWays(from: Spot, to: Spot): Spot[][] {
  const [dx, dz] = [Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1])];
  const ways: Spot[][] = [];
  // As good as straight already, or too short to turn a corner in.
  if (Math.min(dx, dz) < 1 || dx + dz < 9) ways.push([from, to]);
  const ASIDE = [0, 0.25, 0.5, 0.75, 1];
  const legs = (a: number, b: number): number[] => [...ASIDE.map((t) => a + (b - a) * t), Math.min(a, b) - 3, Math.max(a, b) + 3, Math.min(a, b) - 6, Math.max(a, b) + 6];
  if (dx + dz >= 9) {
    for (const x of legs(from[0], to[0])) ways.push([from, [x, from[1]], [x, to[1]], to]);
    for (const z of legs(from[1], to[1])) ways.push([from, [from[0], z], [to[0], z], to]);
  }
  // A leg too short to see is a kink.
  const tidy = ways.map((way) => way.filter((p, i) => i === 0 || far(p, way[i - 1]!) > 0.01));
  return tidy.filter((way) => way.every((p, i) => i === 0 || way.length === 2 || far(p, way[i - 1]!) > (i === 1 || i === way.length - 1 ? 2 : STEP_ASIDE))).sort((p, q) => lengthOf(p) - lengthOf(q) || p.length - q.length);
}

/** Where a new path joins the paving: the nearest of it that is not a bridge, which is walked on to at its two ends only. */
function junction(p: Spot): Spot {
  if (Math.hypot(p[0] - PLAZA.x, p[1] - PLAZA.z) <= PLAZA.radius) return p;
  let best: Spot = p;
  let off = Infinity;
  for (const edge of PATH_GRAPH.edges) {
    if (!edge.paved) continue;
    for (const q of lineOf(edge.route)) {
      const d = far(p, q);
      if (d < off && !pointStandsOnABridgeRamp(q[0], q[1], CLEAR_OF_BRIDGE)) [best, off] = [q, d];
    }
  }
  return best;
}
/** Half a path and its kerb. */
const CLEAR_OF_BRIDGE = 1.6;
/** A new path's width: a street's (`procgen/world/paths.ts`, `CONNECTOR_WIDTH`). */
const NEW_WIDTH = CONNECTOR_WIDTH;
/** …and where that does not fit: the narrowest path the park has, up to a counter. */
const NARROW = 2;
/** Ground kept between a path's surface and anything solid, metres: most of its kerb. */
const ELBOW = 0.25;
/** …and from a leg, whose foot is drawn wider than it is solid, with the path's kerb. */
const SOLE = PATH_KERB_OVERHANG + 0.35;
/** A path that joins another at the foot of a bridge has its middle line this far off the bridge. */
const AT_THE_FOOT = 0.3;
/** Grass between two paths narrower than this is a sliver. */
const SLIVER = 2;
/** Walks that may each be shortened by less than a path's breadth, if together they are by this many breadths. */
const MANY = 12;
/** What a corner costs a way, metres: a plain way is worth a little more walking. */
const CORNER = 3;
/** How far either end of a new path may slide from where the walks left the paving. */
const SLIDE = 7;

const inPlaza = (p: Spot): boolean => Math.hypot(p[0] - PLAZA.x, p[1] - PLAZA.z) <= PLAZA.radius + 0.5;
/** Straight out from the fountain to the ring round it, the way the park's paths go: the nearest to `p` first. */
function spokes(p: Spot): Spot[][] {
  const ring = PATH_GRAPH.edges.find((e) => e.route.closed);
  if (!ring) return [];
  const reach = far([PLAZA.x, PLAZA.z], lineOf(ring.route)[0]!);
  const at = ([dx, dz]: readonly [number, number], r: number): Spot => [PLAZA.x + dx * r, PLAZA.z + dz * r];
  return ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const)
    .map((way): Spot[] => [at(way, PLAZA.radius - 1), at(way, reach)])
    .filter(([inner]) => far(p, inner!) < PLAZA.radius * Math.SQRT2)
    .sort((a, b) => far(p, a[0]!) - far(p, b[0]!));
}
/** Inside an attraction that is open to walk through: no place for a path. */
export const insideOne = (x: number, z: number): boolean => [...PARK_LAYOUT.entries.values()].some((e) => Math.hypot(x - e.x, z - e.z) < e.boundingRadius / 2);
/** Every leg long enough to read as a street is on a line of the street grid. */
const onTheGrid = (points: readonly Spot[]): boolean =>
  points.every((p, i) => {
    const q = points[i - 1];
    if (!q || far(p, q) < MIN_STREET_RUN) return true;
    const off = Math.abs(p[0] - q[0]) < Math.abs(p[1] - q[1]) ? p[0] - PLAZA.x : p[1] - PLAZA.z;
    return Math.abs(off - Math.round(off / STREET_PITCH) * STREET_PITCH) <= STREET_LINE_TOLERANCE;
  });
/** A path that steps aside by less than this, and goes on, looks like a mistake. */
const STEP_ASIDE = 6;

/** Every spot within {@link SLIDE} where a new path could join the paving, and how far off each is. */
function junctionsNear(p: Spot, slide = SLIDE): { at: Spot; off: number }[] {
  const found: { at: Spot; off: number }[] = [];
  for (const edge of PATH_GRAPH.edges) {
    if (!edge.paved) continue;
    for (const at of lineOf(edge.route)) {
      const off = far(p, at);
      if (off < slide && !pointStandsOnABridgeRamp(at[0], at[1], CLEAR_OF_BRIDGE)) found.push({ at, off });
    }
  }
  found.sort((a, b) => a.off - b.off);
  const spaced: { at: Spot; off: number }[] = [];
  for (const one of found) if (spaced.every((other) => far(other.at, one.at) > 0.5)) spaced.push(one);
  return spaced;
}

/** The join at `b`, moved along the path it is on to be straight across from `a`, where that is a step or so. */
function level(a: Spot, b: Spot): Spot {
  const lines = PATH_GRAPH.edges.filter((edge) => edge.paved).map((edge) => lineOf(edge.route));
  for (const across of [[b[0], a[1]], [a[0], b[1]]] as const) if (far(across, b) < 1.2 && nearestOn(lines, across).off < 0.1) return across;
  return b;
}

/** Somebody as wide as a path, for whom trees and lamps are not there. */
function wideWalker(view: WalkView): { grid: NavGrid; lineIsOpen: (a: Spot, b: Spot) => boolean } {
  const grid = new NavGrid(view.physics, { ...PLAYER_PUT_DOWN, radius: CLEAR_OF_BRIDGE }, GARDEN_PLAY_BOUNDARY, view.routeConnectors, { prices: { ...WALKER_PRICES, grass: 1, edge: 1 } });
  const shut = new Map<string, boolean>();
  const shutAt = (x: number, z: number): boolean => {
    const [cx, cz] = [Math.round(x), Math.round(z)];
    const key = `${cx},${cz}`;
    let answer = shut.get(key);
    if (answer === undefined) {
      answer = (view.physics.groundBlockers(cx, cz, 0.6, 1.2) ?? []).some((c) => !c.isSensor() && !givesWay(view.physics.infoOf(c)?.what ?? ''));
      shut.set(key, answer);
    }
    return answer;
  };
  // A quick look along the middle line: `streetUnderASolid` has the last word.
  const lineIsOpen = (a: Spot, b: Spot): boolean => {
    const steps = Math.ceil(far(a, b));
    for (let s = 2; s < steps - 1; s += 1) if (shutAt(a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps)) return false;
    return true;
  };
  return { grid, lineIsOpen };
}

/** Lays a path for each line of walked grass that the park has room for and no paving goes along already. */
function add(view: WalkView, base: Base, edges: readonly PathEdge[], lines: readonly Line[], params: Params, serial: { next: number }, say: (s: string) => void): { edges: PathEdge[]; added: PathEdge[]; refused: string[] } {
  let now = [...edges];
  const added: PathEdge[] = [];
  const refused: string[] = [];
  let paving: PavedOnlyLattice = pavedOnlyLattice();
  const wide = wideWalker(view);
  for (const { of, walks } of lines) {
    const why = new Map<string, number>();
    const no = (what: string): false => (why.set(what, (why.get(what) ?? 0) + 1), false);
    const clear = (route: RouteDefinition, beside = 2 * SLIVER + 1, offBridge = route.width / 2): boolean => {
      if (!drawnCurveOf(route)) return no('no length');
      const line = drawnLine(route);
      if (steepestAlong(line).grade > LEVELLED) return no('too steep');
      if (line.some(([x, z]) => pointStandsOnABridgeRamp(x, z, offBridge))) return no('on a bridge');
      if (line.some(([x, z]) => insideOne(x, z))) return no('through an attraction');
      const under = streetUnderASolid(view.physics, { ...route, width: route.width + 2 * ELBOW }, givesWay);
      if (under) return no(`under ${under}`);
      const foot = streetUnderASolid(view.physics, { ...route, width: route.width + 2 * SOLE }, (what) => what !== 'slide leg' && what !== 'sky cruiser pylon');
      if (foot) return no(`on the foot of a ${foot}`);
      // Worth it only if the walk round by the paving is longer by more than a path is wide, or a good many walks are each a little shorter.
      const round = paving.distance(line[0]![0], line[0]![1], line[line.length - 1]![0], line[line.length - 1]![1]);
      const saved = round - lengthOf(line);
      if (saved <= pathBreadth(route.width) && saved * walks < pathBreadth(route.width) * MANY) return no('paved already');
      // …nor is it the same way twice: on other paving for much of its length, or beside some with a sliver of grass between.
      const off = line.map(([x, z]) => distanceToPath(x, z));
      const share = (is: (d: number) => boolean): number => off.filter(is).length / off.length;
      if (share((d) => d < 0) * lengthOf(line) > 2 * pathBreadth(route.width)) return no('runs on other paving');
      return share((d) => d > 0 && d < route.width / 2 + SLIVER) * lengthOf(line) < beside || no('runs beside other paving');
    };
    const name = `refined-${serial.next}`;
    const routeOf = (points: readonly Spot[], width: number = NEW_WIDTH): RouteDefinition => ({ name, width, closed: false, points: points.map(([x, z]) => [x, z]) });
    const laid = (route: RouteDefinition): PathEdge => ({ from: 'ring', to: 'ring', paved: true, route });
    let edge: PathEdge | null = null;
    const [from, to] = [junction(of.from), junction(of.to)];
    // Comes back where it left: no grass between the two ends to pave.
    if (far(from, to) < 2) continue;
    if (params.shape === 'streets') {
      const plaza = [of.from, of.to].find(inPlaza);
      if (plaza) {
        const spoke = spokes(plaza).map((points) => routeOf(points)).find((one) => clear(one, 4 * SLIVER));
        if (spoke) edge = laid(spoke);
      } else edge = layDesireStreet(PATH_GRAPH, from, to, name, clear);
      if (!edge && !plaza) {
        // On a street line of the park's grid, if there is one a little further off.
        if (of.grass > STREET_PITCH) {
          const ways = junctionsNear(of.from, STREET_PITCH).flatMap((a) => junctionsNear(of.to, STREET_PITCH).flatMap((b) => squareWays(a.at, level(a.at, b.at)).filter(onTheGrid).map((points) => ({ points, cost: lengthOf(points) + a.off + b.off + points.length * CORNER }))));
          const street = ways.sort((p, q) => p.cost - q.cost).slice(0, 200).map(({ points }) => routeOf(points)).find((one) => clear(one, 4 * SLIVER));
          if (street) edge = laid(street);
        }
        // Either end may slide along the path it joins, so that the way between can be a plain one.
        const ways = junctionsNear(of.from).flatMap((a) => junctionsNear(of.to).flatMap((b) => squareWays(a.at, level(a.at, b.at)).map((points) => ({ points, cost: lengthOf(points) + a.off + b.off + points.length * CORNER }))));
        ways.sort((p, q) => p.cost - q.cost);
        const open = (points: readonly Spot[]): boolean => points.every((p, i) => i === 0 || wide.lineIsOpen(points[i - 1]!, p));
        const plain = ways.filter((way) => open(way.points)).slice(0, 150);
        // Clear of every other path if it can be, and only then narrower, or along one for a little way.
        if (!edge) for (const [width, beside] of [[NEW_WIDTH, undefined], [NEW_WIDTH, 4 * SLIVER], [NARROW, 4 * SLIVER]] as const) {
          const route: RouteDefinition | undefined = edge ? undefined : plain.map(({ points }) => routeOf(points, width)).find((one) => clear(one, beside));
          if (route) edge = laid(route);
        }
      }
    }
    // As she walks: as wide as the path, round whatever it would not fit past, or else the very line of it.
    if (!edge && !(params.shape === 'streets' && (inPlaza(of.from) || inPlaza(of.to)))) {
      const round = walk(view, wide.grid, from[0], from[1], to[0], to[1]);
      const lines = [...(round.reachedGoal ? [round.path] : []), of.line].map((line) => [from, ...straightened(line, 0.8).slice(1, -1), to]);
      const route = [NEW_WIDTH, NARROW].flatMap((width) => lines.map((line) => routeOf(line, width))).find((one) => clear(one, 4 * SLIVER, AT_THE_FOOT));
      if (route) edge = laid(route);
    }
    if (!edge) {
      refused.push(`${fmt(of.from)} to ${fmt(of.to)}, ${walks} walks over ${of.grass.toFixed(0)} m: ${[...why].map(([what, times]) => `${what} x${times}`).join(', ') || 'no street fits'}`);
      continue;
    }
    serial.next += 1;
    now = [...now, edge];
    added.push(edge);
    relay(base, now);
    paving = pavedOnlyLattice();
    say(`  laid ${edge.route.name}, ${lengthOf(lineOf(edge.route)).toFixed(0)} m from ${fmt(of.from)} to ${fmt(of.to)}, for ${walks} walks`);
  }
  return { edges: now, added, refused };
}

export interface Refined {
  readonly edges: readonly PathEdge[];
  readonly census: Census;
  readonly rounds: number;
  readonly settled: boolean;
  readonly lifted: readonly (readonly Spot[])[];
  readonly added: readonly PathEdge[];
  readonly refused: readonly string[];
}

/** Out of true by less than this, metres, over a whole street is a mistake. */
const SKEW = 1.7;
/** An end this near the corner before it was cut in the bend. */
const BEND = 6;
/**
 * Every cut or new end is on the middle line of the path it joins, straight on
 * from where it was going if that gets there, and a scrap of path that only
 * goes where the paving round it goes is taken up.
 */
function tidied(base: Base, edges: readonly PathEdge[]): PathEdge[] {
  const all = [...edges];
  const asItWas = new Set(base.graph.edges);
  const mine = (e: PathEdge): boolean => e.paved && !e.route.closed && !asItWas.has(e);
  const metres = (e: PathEdge): number => lengthOf(lineOf(e.route));
  for (const edge of edges.filter((e) => mine(e) && metres(e) < 4 * pathBreadth(e.route.width)).sort((a, b) => metres(a) - metres(b))) {
    const line = lineOf(edge.route);
    const rest = all.filter((e) => e !== edge);
    relay(base, rest);
    const own = line.reduce((sum, p, i) => sum + (i > 0 && distanceToPath(p[0], p[1]) > -0.3 ? far(line[i - 1]!, p) : 0), 0);
    const [a, b] = [line[0]!, line[line.length - 1]!];
    if (own < 4 && pavedOnlyLattice().distance(a[0], a[1], b[0], b[1]) < metres(edge) + pathBreadth(edge.route.width) / 2) all.splice(all.indexOf(edge), 1);
  }
  // Twice over: two ends may move to meet each other.
  for (let n = 0; n < all.length * 2; n += 1) {
    const i = n % all.length;
    const edge = all[i]!;
    if (!mine(edge)) continue;
    const lines = [...all.filter((e) => e !== edge && e.paved).map((e) => lineOf(e.route)), ...base.approaches.map((e) => lineOf(e.route))];
    const corners = all.filter((e) => e !== edge && e.paved && !e.route.closed).flatMap((e) => e.route.points.slice(1, -1));
    const points = edge.route.points.map(([x, z]): Spot => [x, z]);
    // A long leg of a new path a step out of true is put true.
    if (edge.route.name.startsWith('refined-') && points.length > 2)
      for (const [end, next] of [[0, 1], [points.length - 1, points.length - 2]] as const) {
        const [p, q] = [points[end]!, points[next]!];
        for (const k of [0, 1] as const) if (Math.abs(p[k] - q[k]) < SKEW && Math.abs(p[1 - k]! - q[1 - k]!) > MIN_STREET_RUN) points[end] = k === 0 ? [q[0], p[1]] : [p[0], q[1]];
      }
    const join = (end: number, next: number): void => {
      const [p, q, r] = [points[end]!, points[next]!, points[2 * next - end]];
      // Where another path's end is on this one, and nothing is beyond it, it stops there.
      if (nearestOn(lines, p).off > 0.5) {
        const met = lines.flatMap((line) => [line[0]!, line[line.length - 1]!]).filter((c) => far(c, p) < BEND && nearestOn([[p, q]], c).off < 0.1).sort((a, b) => far(a, p) - far(b, p))[0];
        if (met) {
          points[end] = met;
          return;
        }
      }
      // An end that was cut in a bend goes straight on from the leg before it instead.
      if (r && !edge.route.name.startsWith('refined-') && far(p, q) < BEND) {
        const leg = far(q, r);
        for (let d = 0.5; d < BEND; d += 0.05) {
          const c: Spot = [q[0] + ((q[0] - r[0]) / leg) * d, q[1] + ((q[1] - r[1]) / leg) * d];
          if (nearestOn(lines, c).off > 0.03) continue;
          points[end] = nearestOn(lines, c).at;
          return;
        }
      }
      // At a corner of the other path if one is near: a join just short of it leaves a nick of grass.
      const corner = corners.filter((c) => far(c, p) < 2.2 && (points.length === 2 || nearestOn([[p, q]], c).off < 0.3)).sort((a, b) => far(a, p) - far(b, p))[0];
      if (corner) {
        points[end] = corner;
        return;
      }
      const near = nearestOn(lines, p);
      if (near.off < 0.02 || near.off > 3 || inPlaza(p)) return;
      const long = far(p, q);
      const on = Array.from({ length: 121 }, (_, k) => (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.05).map((d): Spot => [p[0] + ((p[0] - q[0]) / long) * d, p[1] + ((p[1] - q[1]) / long) * d]).find((c) => nearestOn(lines, c).off < 0.03);
      points[end] = on ? nearestOn(lines, on).at : near.at;
    };
    if (edge.from === 'ring') join(0, 1);
    if (edge.to === 'ring') join(points.length - 1, points.length - 2);
    all[i] = { ...edge, route: { ...edge.route, points: points.map(([x, z]) => [x, z]) } };
  }
  relay(base, all);
  return all;
}

/** Round after round of walking, laying and lifting, until a round changes nothing. */
export function refine(view: WalkView, base: Base, places: readonly Place[], params: Params, say: (s: string) => void = () => {}): Refined {
  restoreLatticeState(base.lattice);
  relay(base, base.graph.edges);
  const held = new Set(base.approaches);
  const prices: RoutePrices = { ...WALKER_PRICES, grass: params.grass, leaves: Math.max(params.grass, WALKER_PRICES.leaves) };
  let edges: readonly PathEdge[] = base.graph.edges;
  let now = census(view, places, held, prices);
  const lifted: (readonly Spot[])[] = [];
  /** Lifted once and laid again: it stays, or the two would take turns for ever. */
  const keep = new Set<string>();
  const serial = { next: 0 };
  let rounds = 0;
  let settled = false;
  let refused: string[] = [];
  while (rounds < params.rounds && !settled) {
    rounds += 1;
    say(`round ${rounds}: ${now.length.toFixed(0)} m of path, ${now.unused.toFixed(0)} m unused, ${now.grassMetres.toFixed(0)} m of grass walked`);
    const more = add(view, base, edges, linesWalked(now.grass, params.m), params, serial, say);
    refused = more.refused;
    for (const edge of more.added) {
      const line = lineOf(edge.route);
      for (const old of lifted) if (nearestOn([line], old[old.length >> 1]!).off < 3) keep.add(spotKey(line)), keep.add(spotKey(old));
    }
    if (more.added.length > 0) now = census(view, places, held, prices);
    const less = lift(base, more.edges, now, places, params, keep, say);
    lifted.push(...less.lifted.filter((s) => s.own > 1).map((s) => s.line));
    edges = tidied(base, less.edges);
    settled = more.added.length === 0 && less.lifted.every((s) => s.own <= 1);
    now = census(view, places, held, prices);
  }
  const names = new Set(edges.map((edge) => edge.route.name.replace(/~\d+$/, '')));
  return { edges, census: now, rounds, settled, lifted, added: edges.filter((e) => e.route.name.startsWith('refined-') && names.has(e.route.name.replace(/~\d+$/, ''))), refused };
}

/** Trees in the way of these paths, and as many again to stand where paving went. */
export function replant(edges: readonly PathEdge[], lifted: readonly (readonly Spot[])[], trees: readonly Spot[], clearOfSolids: (x: number, z: number) => boolean): { felled: Spot[]; planted: Spot[] } {
  const lines = edges.filter((e) => e.paved).map((e) => ({ line: lineOf(e.route), reach: pathBreadth(e.route.width) / 2 + PLAYER_RADIUS }));
  const felled = trees.filter((t) => lines.some(({ line, reach }) => nearestOn([line], t).off < reach));
  const standing = trees.filter((t) => !felled.includes(t));
  const planted: Spot[] = [];
  for (const line of lifted) {
    for (let i = 0; i < line.length; i += 8) {
      const p = line[i]!;
      if (distanceToPath(p[0], p[1]) < 2.5 || Math.hypot(p[0] - PLAZA.x, p[1] - PLAZA.z) < PLAZA.radius + 4) continue;
      if ([...standing, ...planted].some((t) => far(t, p) < 7) || !clearOfSolids(p[0], p[1])) continue;
      planted.push(p);
    }
  }
  return { felled, planted };
}
