/**
 * **The walks between the park's destinations, and how much of each is on
 * the paving — one owner.**
 *
 * Asked by `check:path-preference` (`scripts/lib/pathPreference.mts`), which
 * holds a finished park to "most routes are mostly paved", and by the solver's
 * desire paving (`desirePaths.ts`), which lays paving where those very routes
 * cut across the grass until the same bar is met. Jim, 10 Dec 2026: *"fix that
 * by just adding more paving if it fails, where the character walked most
 * often"* — and the only honest "where she walked" is the router the measure
 * asks, on the probes the measure asks it about. So nothing here is a copy of
 * the measure: it is the measure's own probe set, routing and arithmetic,
 * moved out of the script so the generator can ask them too.
 *
 * Every function takes a {@link WalkView} — the physics world, the bridges
 * and the castle's connectors — rather than a `World`, because the solver
 * asks before the `World` is finished (the world phase has not run).
 */
import type { Physics } from '../../src/physics/Physics';
import { NavGrid, MAX_ROUTE_WAYPOINTS, type RouteConnector, type RoutePrices } from '../../src/world/NavGrid';
import { PATH_GRAPH, distanceToPath, drawnSamplesFor, isOnPath } from '../../src/world/pathGraph';
import type { PathNode, RouteDefinition } from '../../src/world/paths';
import { GARDEN_PLAY_RADIUS } from '../../src/world/parkSize';
import { GARDEN_PLAY_BOUNDARY } from '../../src/world/boundary';
import { PLAYER_PUT_DOWN } from '../../src/entities/Player';
import { standingLevel, type FloorView } from './floorUnderfoot';

/** What the walks need of a park: the floor, and the ways up the castle. */
export interface WalkView extends FloorView {
  readonly physics: Physics;
  readonly routeConnectors: () => readonly RouteConnector[];
}

/**
 * **What walking cost when the checked-in parks were solved, kept apart from
 * what it costs now** (`WALKER_PRICES`). The solver lays extra paving where
 * walks at these prices cut across the grass, and a park is accepted or refused
 * by those same walks: were they the walkers' own, every change to how people
 * walk would refuse a park that is already solved. Jim doubled the grass for
 * walkers on 25 December 2026 (#1090) with park 5 about to ship.
 *
 * A park solved at the walkers' prices would have the short paths that make
 * their longer ways round go away: change these only with a solve of every
 * park (#1100). Leaves are grass to it: when it laid the paving, a bush was solid.
 */
export const SOLVER_PRICES: RoutePrices = { grass: 1.6, edge: 1, leaves: 1.6, cornerSlack: 0.08 };

/** The lattice a finger is routed on — her body, the physics world, the garden — at the solver's prices, or `prices`. */
export function playerGrid(view: WalkView, prices: RoutePrices = SOLVER_PRICES): NavGrid {
  return new NavGrid(view.physics, PLAYER_PUT_DOWN, GARDEN_PLAY_BOUNDARY, view.routeConnectors, { prices });
}

// --------------------------------------------------------------- the probes
//
// Junction to junction of the *solved network*, so every coordinate here comes
// from the park that was actually built. Nothing is typed in; if the generator
// moves a spur — and #414 is about to move several, near the bridges — these
// probes move with it.

/** How far apart two junctions must be to be worth routing between. */
export const MIN_PROBE_SEPARATION = 30;
/** And how far is far enough that the probe stops being about the paths. */
export const MAX_PROBE_SEPARATION = 140;

export interface Probe {
  readonly label: string;
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
}

/**
 * **Is this junction somewhere a child could actually stand?**
 *
 * Asked of `NavGrid.canStandAt`, which is the very test `findRoute` applies to
 * its own goal — so this cannot invent a second idea of where a walk may end,
 * any more than `isOnPath` lets this file invent a second idea of where the
 * paving is. Nothing here is a list of node names: a junction is excluded
 * because the lattice the router walks says a body cannot occupy its cell,
 * which stays true when the park moves and a hand-maintained exclusion list
 * would not.
 *
 * **Why the probe set has to be built this way.** `PATH_GRAPH`'s nodes are
 * points on a *drawn plan*, and the plan does not know about the bollard the
 * scenery placer later put 0.97 m away. Fattened by `PLAYER_RADIUS` and
 * quantised to `NavGrid`'s 0.5 m lattice, a collider that close closes the
 * node's own cell, and the junction becomes a place a route can pass but never
 * finish. Asking for a route to it is asking for a route that cannot exist, so
 * `every probe arrives` — rightly — fails. The sample set was the defect, not
 * the assertion: before that assertion existed these probes were scored as
 * **100% paved** 3 m stubs, which is the check flattering itself with its own
 * failures.
 */
export function standable(view: WalkView, grid: NavGrid, x: number, z: number): boolean {
  return grid.canStandAt(x, z, standingLevel(view, x, z));
}

/**
 * **Is this point at least `inset` metres inside the park?** Asked of
 * `GARDEN_PLAY_BOUNDARY` — the outline the park was generated inside and the
 * one `NavGrid` builds its lattice from — so every sample covers the park that
 * was built.
 *
 * Every sampler here used to ask `Math.hypot(x, z) > GARDEN_PLAY_RADIUS - n`
 * instead: the circular park, 58 m, which the generated outline replaced at
 * twice the area and which reaches out to 84 m on some seeds. So the junction
 * probes, the kerb hops and the reachability lattice all sampled the middle
 * of the park only, and nothing said so — the same stale radius that clipped
 * the paved-only lattice below.
 */
export function insidePlay(x: number, z: number, inset: number): boolean {
  return GARDEN_PLAY_BOUNDARY.distanceToEdge(x, z) >= inset;
}

/**
 * The coordinates a lattice sampler at `pitch` walks: a square holding the
 * whole park, **on the same grid the circle-bound samplers used** — anchored
 * at `-GARDEN_PLAY_RADIUS` and stepped outwards — so the widened sample is a
 * strict superset of the old one. Every probe the check used to ask it still
 * asks; the park outside the old circle is added, nothing inside it moves.
 */
export function sampleAxis(pitch: number): number[] {
  const extent = GARDEN_PLAY_BOUNDARY.maxRadius;
  const start = -GARDEN_PLAY_RADIUS - pitch * Math.ceil((extent - GARDEN_PLAY_RADIUS) / pitch);
  const out: number[] = [];
  for (let v = start; v <= extent; v += pitch) out.push(v);
  return out;
}

export interface JunctionProbes {
  /** Every node of the network that stands on its paving, by id. */
  readonly onPathNodes: readonly PathNode[];
  /** Those a body can stand at — the probes' ends. */
  readonly junctions: readonly PathNode[];
  /** Those it cannot, so no route could end there. */
  readonly excluded: readonly PathNode[];
  readonly probes: readonly Probe[];
}

/** The junction pairs a park's walks are measured between. */
export function junctionProbes(view: WalkView, grid: NavGrid): JunctionProbes {
  const onPathNodes = PATH_GRAPH.nodes
    .filter((node) => isOnPath(node.x, node.z))
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const junctions = onPathNodes.filter((node) => standable(view, grid, node.x, node.z));
  const excluded = onPathNodes.filter((node) => !standable(view, grid, node.x, node.z));
  const probes: Probe[] = [];
  for (let i = 0; i < junctions.length; i += 1) {
    for (let j = i + 1; j < junctions.length; j += 1) {
      const a = junctions[i]!;
      const b = junctions[j]!;
      const separation = Math.hypot(a.x - b.x, a.z - b.z);
      if (separation < MIN_PROBE_SEPARATION || separation > MAX_PROBE_SEPARATION) continue;
      // Both ends must be inside the garden's own play bounds, or the router
      // is being asked about somewhere it does not plan. Asked of the boundary
      // the park was built inside — see {@link insidePlay}.
      if (!insidePlay(a.x, a.z, 2)) continue;
      if (!insidePlay(b.x, b.z, 2)) continue;
      probes.push({ label: `${a.id} → ${b.id}`, ax: a.x, az: a.z, bx: b.x, bz: b.z });
    }
  }
  return { onPathNodes, junctions, excluded, probes };
}

// ------------------------------- can the paving actually serve a pair at all?
//
// Some junction pairs have no paved route the router could take *without*
// taking a detour this feature is designed to refuse. The worst-route floor
// must not gate on those, because satisfying it and satisfying
// the grass's price are mutually exclusive there.
//
// So: the shortest route that stays on paving the whole way, measured on a
// lattice whose cells are paved according to `isOnPath` — the same function
// every other "on the paving" question is asked of, so this cannot invent a
// second idea of where the paths are.

/** Cell size of the paved-only lattice. `NavGrid`'s own `CELL`. */
const PAVED_CELL = 0.5;

export interface PavedOnlyLattice {
  /** How many cells are paved — a lattice that found next to none is not measuring the network. */
  readonly cellCount: number;
  /** Length of the shortest all-paved walk between two points, or Infinity. */
  distance(ax: number, az: number, bx: number, bz: number): number;
  /** The same lattice with `route` paved as well. The park is not touched: nothing is laid to ask. */
  withStreet(route: RouteDefinition): PavedOnlyLattice;
}

/**
 * The paved-only lattice, read off the paving as it stands now.
 *
 * How far out it reaches: the **park's** edge, read off the boundary the park
 * was built inside, never the circular `GARDEN_PLAY_RADIUS` the park outgrew
 * when its outline went to twice the area (`PARK_AREA_MULTIPLIER`).
 *
 * It used to be `GARDEN_PLAY_RADIUS + 2` = 60 m, and the paving on a
 * generated outline runs out to 84 m. So every path that looped outside the
 * old circle was cut where it crossed it, the paved network fell into pieces,
 * and a pair of junctions joined by paving the whole way round read as having
 * **no** all-paved walk at all — "not servable". Measured 25 Sep 2026 on the
 * accepted parks: seed 11 lost 49 of its 76 probes that way and its population
 * shrank to the 26 short, straight pairs the unweighted router also walks
 * paved, so `the bar is a real bar` went red (23 of 26); seeds 4, 8, 9, 10 and
 * 12 lost 29–56 probes each and stayed green only by luck.
 */
export function pavedOnlyLattice(): PavedOnlyLattice {
  const reachOut = GARDEN_PLAY_BOUNDARY.maxRadius + 2;
  const side = Math.ceil((reachOut * 2) / PAVED_CELL);
  const origin = -reachOut + PAVED_CELL / 2;
  const cells = new Uint8Array(side * side);
  for (let cz = 0; cz < side; cz += 1) {
    for (let cx = 0; cx < side; ) {
      // Nothing changes from paving to lawn nearer than the paving's edge is: every cell up to there is as this one.
      const off = distanceToPath(origin + cx * PAVED_CELL, origin + cz * PAVED_CELL);
      const alike = Math.max(1, Math.ceil(Math.abs(off) / PAVED_CELL - 1e-6));
      if (off < 0) cells.fill(1, cz * side + cx, cz * side + Math.min(side, cx + alike));
      cx += alike;
    }
  }
  return latticeOf(cells, side, origin);
}

/** The lattice of these paved `cells`, `side` by `side` from `origin`. */
function latticeOf(cells: Uint8Array, side: number, origin: number): PavedOnlyLattice {
  const cellCount = cells.reduce((n, paved) => n + paved, 0);

  /** The paved cell nearest a world point, or -1 if none is within 3 m. */
  function cellAt(x: number, z: number): number {
    const cx = Math.round((x - origin) / PAVED_CELL);
    const cz = Math.round((z - origin) / PAVED_CELL);
    const reach = Math.ceil(3 / PAVED_CELL);
    let best = -1;
    let bestD = Infinity;
    for (let dz = -reach; dz <= reach; dz += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= side || nz >= side) continue;
        const c = nz * side + nx;
        if (!cells[c]) continue;
        const d = dx * dx + dz * dz;
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
    }
    return best;
  }

  /** Dijkstra over paved cells only, 8-connected. One field per source, cached. */
  function field(source: number): Float64Array {
    const dist = new Float64Array(side * side).fill(Infinity);
    const heapCell: number[] = [source];
    const heapDist: number[] = [0];
    dist[source] = 0;
    const swap = (i: number, j: number): void => {
      [heapCell[i], heapCell[j]] = [heapCell[j]!, heapCell[i]!];
      [heapDist[i], heapDist[j]] = [heapDist[j]!, heapDist[i]!];
    };
    const up = (i: number): void => {
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapDist[p]! <= heapDist[i]!) break;
        swap(i, p);
        i = p;
      }
    };
    const down = (i: number): void => {
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let s = i;
        if (l < heapDist.length && heapDist[l]! < heapDist[s]!) s = l;
        if (r < heapDist.length && heapDist[r]! < heapDist[s]!) s = r;
        if (s === i) break;
        swap(i, s);
        i = s;
      }
    };
    while (heapDist.length > 0) {
      const c = heapCell[0]!;
      const d = heapDist[0]!;
      const lastCell = heapCell.pop()!;
      const lastDist = heapDist.pop()!;
      if (heapDist.length > 0) {
        heapCell[0] = lastCell;
        heapDist[0] = lastDist;
        down(0);
      }
      if (d > dist[c]!) continue;
      const cx = c % side;
      const cz = (c / side) | 0;
      for (let dz = -1; dz <= 1; dz += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dz === 0) continue;
          const nx = cx + dx;
          const nz = cz + dz;
          if (nx < 0 || nz < 0 || nx >= side || nz >= side) continue;
          const n = nz * side + nx;
          if (!cells[n]) continue;
          const step = (dx !== 0 && dz !== 0 ? Math.SQRT2 : 1) * PAVED_CELL;
          const nd = d + step;
          if (nd < dist[n]!) {
            dist[n] = nd;
            heapCell.push(n);
            heapDist.push(nd);
            up(heapDist.length - 1);
          }
        }
      }
    }
    return dist;
  }

  const fields = new Map<number, Float64Array>();
  return {
    cellCount,
    distance(ax, az, bx, bz) {
      const a = cellAt(ax, az);
      const b = cellAt(bx, bz);
      if (a < 0 || b < 0) return Infinity;
      let found = fields.get(a);
      if (found === undefined) {
        found = field(a);
        fields.set(a, found);
      }
      return found[b] ?? Infinity;
    },
    withStreet(route) {
      const more = cells.slice();
      // Paved is within half a path's width of a drawn sample, as `distanceToPath` has it.
      for (const { x, z, halfWidth } of drawnSamplesFor([route])) {
        const low = (at: number): number => Math.max(0, Math.floor((at - halfWidth - origin) / PAVED_CELL));
        const high = (at: number): number => Math.min(side - 1, Math.ceil((at + halfWidth - origin) / PAVED_CELL));
        for (let cz = low(z); cz <= high(z); cz += 1) {
          for (let cx = low(x); cx <= high(x); cx += 1) {
            if (Math.hypot(origin + cx * PAVED_CELL - x, origin + cz * PAVED_CELL - z) - halfWidth < 0) more[cz * side + cx] = 1;
          }
        }
      }
      return latticeOf(more, side, origin);
    },
  };
}

// ------------------------------------------------------------- the walks

/** How finely a route's length is walked when asking what it is standing on. */
const TRACE_STEP = 0.25;

export interface Traced {
  /** Planar length of the smoothed walk, in metres. */
  readonly length: number;
  /** Metres of it spent on paving. */
  readonly paved: number;
  readonly waypoints: number;
  readonly reachedGoal: boolean;
  /** The walk itself, start first: x, z pairs. What the desire paving counts. */
  readonly path: readonly (readonly [number, number])[];
}

/**
 * Walks the smoothed waypoints a router just wrote into `out` and measures how
 * much of the walk stands on paving.
 *
 * Shared by the player's grid and the children's planner, so the two can never
 * be measured by two slightly different rulers — the whole point of the "both
 * movers" probe is that its number is comparable.
 */
export function measureWalk(out: Float32Array, count: number, ax: number, az: number, reachedGoal: boolean): Traced {
  let length = 0;
  let paved = 0;
  let px = ax;
  let pz = az;
  const path: [number, number][] = [[ax, az]];
  for (let i = 0; i < count; i += 1) {
    const wx = out[i * 2] ?? px;
    const wz = out[i * 2 + 1] ?? pz;
    const legLength = Math.hypot(wx - px, wz - pz);
    const steps = Math.max(1, Math.ceil(legLength / TRACE_STEP));
    const slice = legLength / steps;
    // Midpoint of each slice, so a slice is counted paved when most of it is.
    let alike = 0;
    let on = false;
    for (let s = 0; s < steps; s += 1, alike -= 1) {
      if (alike < 1) {
        const t = (s + 0.5) / steps;
        const off = distanceToPath(px + (wx - px) * t, pz + (wz - pz) * t);
        on = off < 0;
        // No edge of the paving is nearer than this, so every slice up to there is as this one.
        alike = Math.max(1, Math.ceil(Math.abs(off) / slice - 1e-6));
      }
      if (on) paved += slice;
    }
    length += legLength;
    px = wx;
    pz = wz;
    path.push([wx, wz]);
  }
  return { length, paved, waypoints: count, reachedGoal, path };
}

/** A route between two points on `grid`, each end at the height she stands at there, and what it stands on. */
export function walk(view: WalkView, grid: NavGrid, ax: number, az: number, bx: number, bz: number, out: Float32Array = new Float32Array(MAX_ROUTE_WAYPOINTS * 2)): Traced {
  const ay = standingLevel(view, ax, az);
  const by = standingLevel(view, bx, bz);
  const count = grid.findRoute(ax, az, ay, bx, bz, by, out);
  return measureWalk(out, count, ax, az, grid.lastRouteReachedGoal);
}

/** The share of a walk on paving; a walk that went nowhere counts as all paved (it is excluded from every population anyway). */
export function pavedFraction(run: { readonly length: number; readonly paved: number }): number {
  return run.length > 0.01 ? run.paved / run.length : 1;
}

// ------------------------------------------------------------- the bar

/**
 * **The floor a route must clear to count as mostly paved: 60%.** The `60%`
 * half of Jim's rule (1 Sep 2026: *"at least 90% should be at least 60% on
 * paths"*), and also where the weighted and unweighted routers separate most
 * cleanly: the unweighted router puts only 13.2–46.7% of its routes over that
 * line on any seed. Derivation tables: `scripts/lib/pathPreference.mts`, on the
 * clause that asks it.
 */
export const PAVED_FLOOR = 0.6;

/**
 * **…and the share of routes that must clear {@link PAVED_FLOOR}: 75%.** Jim's
 * ruling, 10 Dec 2026: *"we can also lower the threshold for mostly paved
 * routes to 75% I think"* — from 85, which he had himself taken over his first
 * 90 on 1 Sep 2026 once the five-seed sweep came back. The restart census for
 * #891 had this clause forcing 17 whole-park restarts, most of them parks at
 * 81–84%. The derivation tables, measured against 85, stay with the clause in
 * `scripts/lib/pathPreference.mts`, as measured.
 */
export const PAVED_SHARE = 0.75;

export interface ServedPair {
  /** Length of the shortest all-paved walk, or Infinity. */
  readonly paved: number;
  /** What the paving may cost and still be the walk she should take: the multiplier times the unweighted route. */
  readonly budget: number;
  readonly ok: boolean;
}

/**
 * **The pairs the paving is able to serve at all.** A pair is servable when an
 * all-paved walk exists that costs no more than the grass's price
 * ({@link SOLVER_PRICES}) times the unweighted route — i.e. when the router could have taken the
 * paving without breaking the very bound the `no comic detour` assertion
 * enforces. The comparison is against the unweighted route rather than the
 * straight line because that is the walk the router actually had the option
 * of, obstacles included, and it is the conservative choice.
 */
export function servedBy(lattice: PavedOnlyLattice, probes: readonly Probe[], unweighted: readonly Traced[]): ServedPair[] {
  return probes.map((probe, i) => {
    const paved = lattice.distance(probe.ax, probe.az, probe.bx, probe.bz);
    const budget = SOLVER_PRICES.grass * unweighted[i]!.length;
    return { paved, budget, ok: paved <= budget };
  });
}

/**
 * **The population every paving claim is made about: arrived, and servable**
 * — indices into the probes. One population, so the mean and the share cannot
 * quietly be about two different sets of routes.
 *
 * - **Arrived**, because a route that gave up is not a route: an abandoned
 *   route is short and starts on the spur it gave up from, so it *scored
 *   better than a real one* (31 Aug 2026: six 1-waypoint stubs counted as
 *   100% paved).
 * - **Servable**, because on the other pairs a paving floor and
 *   the grass's price cannot both be satisfied (see {@link servedBy}).
 */
export function pavedRoutePopulation(
  weighted: readonly Traced[],
  unweighted: readonly Traced[],
  served: readonly ServedPair[],
): number[] {
  const population: number[] = [];
  for (let i = 0; i < weighted.length; i += 1) {
    if (weighted[i]!.reachedGoal && unweighted[i]!.reachedGoal && served[i]!.ok) population.push(i);
  }
  return population;
}

/** How many of the population clear {@link PAVED_FLOOR}, and the share that is. */
export function mostlyPavedShare(weighted: readonly Traced[], population: readonly number[]): { overFloor: number; share: number } {
  const overFloor = population.filter((i) => pavedFraction(weighted[i]!) >= PAVED_FLOOR).length;
  return { overFloor, share: population.length > 0 ? overFloor / population.length : 1 };
}
