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
import { layDesireStreet, desireJunction } from '../../procgen/world/paths.ts';
import { drawnLine, grassStretches, streetUnderASolid, type GrassStretch } from '../../procgen/world/desirePaths.ts';
import { pavedOnlyLattice, playerGrid, walk, type PavedOnlyLattice, type Traced, type WalkView } from '../../procgen/world/pavedRoutes.ts';
import { NUDGE_LADDER } from '../../procgen/boot/featureBuilder.ts';
import { PLAYER_PUT_DOWN } from '../../src/entities/Player.ts';
import { GARDEN_PLAY_BOUNDARY } from '../../src/world/boundary.ts';
import { PATH_KERB_OVERHANG, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { NavGrid, WALKER_PRICES, type RoutePrices } from '../../src/world/NavGrid.ts';
import { steepestAlong } from '../../src/world/gentleGround.ts';
import { ENTRANCE_GATE_X, ENTRANCE_GATE_Z } from '../../src/world/entrance/layout.ts';
import { placedEntry } from '../../src/world/parkLayout.ts';
import { setPathGraph, planPart } from '../../src/world/parkPlan.ts';
import { PATH_GRAPH, distanceToPath, layDesireStreets, layPaths, layStationApproaches } from '../../src/world/pathGraph.ts';
import { PLAZA, latticeStateSnapshot, pointStandsOnABridgeRamp, restoreLatticeState, type PathEdge, type PathGraph, type RouteDefinition } from '../../src/world/paths.ts';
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

const far = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]); // flat-ok: a map of the park, as the street lattice is

/** Places nearer each other than this are one place to walk to: a ride's gate and its own counter. */
const ONE_PLACE = 6;

/**
 * Every place to walk between: the gate, the fountain, every attraction's door
 * or counter, the stations, and the foot of the Skyride's stairs. Where a ride
 * puts her down is not one (`pathPurpose.ts`), but for the Rail Race, whose way
 * in it is. `lawn`: places that keep off the paths by their own rule, walked to
 * as far as the paving nearest them.
 */
export function placesOf(graph: PathGraph, lawn: readonly Place[]): Place[] {
  const places: Place[] = [];
  const add = (place: Place): void => {
    if (!places.some((other) => far([other.x, other.z], [place.x, place.z]) < ONE_PLACE)) places.push(place);
  };
  for (const { id, kind, x, z } of graph.nodes) {
    if (kind === 'exit' && id !== 'exit-railRace' && !id.startsWith('stairs-')) continue;
    if (kind !== 'plaza') add({ id, x, z });
    // Nobody stands in the middle of the fountain.
    else {
      const { entranceX, entranceZ } = placedEntry('fountain');
      add({ id: 'fountain', x: entranceX, z: entranceZ });
    }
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
const lengthOf = (line: readonly Spot[]): number => line.reduce((sum, p, i) => sum + (i ? far(line[i - 1]!, p) : 0), 0);

/** The nearest point of any of these lines, and how far it is. */
function nearestOn(lines: readonly (readonly Spot[])[], p: Spot): { at: Spot; off: number } {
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
function stretchesOf(edges: readonly PathEdge[], held: ReadonlySet<PathEdge>, paths: readonly Traced[]): Stretch[] {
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
  const stretches = stretchesOf(PATH_GRAPH.edges, held, runs.map(({ run }) => run));
  return {
    runs,
    stretches,
    grass: runs.flatMap(({ run }) => grassStretches(run)),
    length: stretches.reduce((sum, s) => sum + s.own, 0),
    unused: stretches.reduce((sum, s) => sum + (s.walks === 0 ? s.own : 0), 0),
    grassMetres: runs.reduce((sum, { run }) => sum + run.length - run.paved, 0),
    round: runs.reduce((sum, { a, b, run }) => sum + run.length / far([a.x, a.z], [b.x, b.z]), 0) / runs.length,
    lost,
  };
}

/**
 * The pieces of a route that stay, each a route of its own. Its corners are the
 * route's own corners, and an end that was cut is taken to the middle line of
 * the path it now ends on.
 */
function cutRoute(edge: PathEdge, keep: readonly Stretch[], lines: (route: RouteDefinition) => readonly (readonly Spot[])[]): PathEdge[] {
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
function straightened(line: readonly Spot[], slack: number): Spot[] {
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
  return tidy.filter((way) => way.every((p, i) => i === 0 || way.length === 2 || far(p, way[i - 1]!) > 2)).sort((p, q) => lengthOf(p) - lengthOf(q) || p.length - q.length);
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

/** Lays a path for each line of walked grass that the park has room for and no paving goes along already. */
function add(view: WalkView, base: Base, edges: readonly PathEdge[], lines: readonly Line[], params: Params, serial: { next: number }, say: (s: string) => void): { edges: PathEdge[]; added: PathEdge[]; refused: string[] } {
  let now = [...edges];
  const added: PathEdge[] = [];
  const refused: string[] = [];
  let paving: PavedOnlyLattice = pavedOnlyLattice();
  const wide = new NavGrid(view.physics, { ...PLAYER_PUT_DOWN, radius: CLEAR_OF_BRIDGE }, GARDEN_PLAY_BOUNDARY, view.routeConnectors, { prices: { ...WALKER_PRICES, grass: 1, edge: 1 } });
  for (const { of, walks } of lines) {
    const why = new Map<string, number>();
    const no = (what: string): false => (why.set(what, (why.get(what) ?? 0) + 1), false);
    const clear = (route: RouteDefinition): boolean => {
      const line = drawnLine(route);
      if (steepestAlong(line).grade > LEVELLED) return no('too steep');
      const under = streetUnderASolid(view.physics, route, givesWay);
      if (under) return no(`under ${under}`);
      // Worth it only if the walk round by the paving is longer by more than a path is wide.
      const round = paving.distance(line[0]![0], line[0]![1], line[line.length - 1]![0], line[line.length - 1]![1]);
      return round - lengthOf(line) > pathBreadth(route.width) || no('paved already');
    };
    let edge: PathEdge | null = null;
    for (let step = 0; step <= NUDGE_LADDER.length && !edge; step += 1) {
      const move = step === 0 ? { dx: 0, dz: 0 } : NUDGE_LADDER[step - 1]!;
      const from = junction([of.from[0] + move.dx, of.from[1] + move.dz]);
      const to = junction([of.to[0] + move.dx, of.to[1] + move.dz]);
      if (far(from, to) < 2) { no('comes back where it left'); continue; }
      const name = `refined-${serial.next}`;
      if (params.shape === 'streets') {
        edge = layDesireStreet(PATH_GRAPH, from, to, name, clear);
        if (edge || step > 16) continue;
        for (const points of squareWays(from, to)) {
          const route: RouteDefinition = { name, width: 2.6, closed: false, points: points.map(([x, z]) => [x, z]) };
          if (!clear(route)) continue;
          edge = { from: 'ring', to: 'ring', paved: true, route };
          break;
        }
      } else {
        // As she walks, but as wide as the path: round whatever the path would not fit past.
        const points = [from, ...straightened(walk(view, wide, from[0], from[1], to[0], to[1]).path, 0.8).slice(1, -1), to];
        const route: RouteDefinition = { name, width: 2.6, closed: false, points: points.map(([x, z]) => [x + 0, z + 0]) };
        if (clear(route)) edge = { from: 'ring', to: 'ring', paved: true, route };
        else if (step > 8) break;
      }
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
    edges = less.edges;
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
