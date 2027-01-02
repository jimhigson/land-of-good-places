import { drawnCrossSection, drawnSamplesFor, firstDrawnFootprint, type PathSample } from '../../src/world/pathGraph';
import { distanceToBuiltSolids, BUILT_SOLID_MARGIN } from '../../src/world/paths';
import { WIDEST_SPUR_WIDTH } from '../../src/core/constants';
import { DOORMAT_LEAD } from './parkLayout';
import type { AnchorFootprint } from '../../src/world/anchors';
import { siteFootprint, siteFrame } from '../../src/world/paths';
import { RAMP_SCREEN_MARGIN } from '../../src/world/paths';
import { pointStandsOnABridgeRamp, GATE_CORRIDOR_START_Z } from '../../src/world/paths';
import { PARK_LAYOUT, RING_RADIUS, entranceFacing } from '../../src/world/parkLayout';
import { MAIN_LOOP_WIDTH, PATH_KERB_OVERHANG, PLAYER_RADIUS } from '../../src/core/constants';
import { lazyArrayView } from '../../src/boot/lazyView';
import { RAIL_RACE_PLAN } from '../../src/world/railRace/plan';
import { archFeet } from '../../src/world/railRace/arch';
import { CROSSING_SITES, type CrossingSite } from '../../src/world/train/crossingPlan';
import { BRIDGE_WALL_THICKNESS, DECK_HALF_LENGTH } from '../../src/world/train/bridgeFootprint';
import { TRAIN_PLAN, platformsOf } from '../../src/world/train/plan';
import { Vector3 } from 'three';
import { PARK_BOUNDARY } from '../../src/world/boundary';
import { ENTRANCE_GATE_HALF_WIDTH, ENTRANCE_GATE_X, ENTRANCE_GATE_Z } from '../../src/world/entrance/layout';
import { ANCHORS } from '../../src/world/anchors';
import { STALL_STANDS } from '../../src/minigames/stallPlacement';
import { FENCE_OFFSET } from '../../src/world/train/clearance';
import { STATION_GAP } from '../../src/world/train/fence';
import { PLAZA, type Blocker } from '../../src/world/paths';
/**
 * **What is in a path's way, and whether paving is laid where it may not be**:
 * the railway's fences, its bridges' stone, the plots and the rainbow's feet.
 * The paths themselves are chosen in `cheapestPaths/`.
 */
import { registerPlanCache } from '../../src/boot/planCaches';

/** What is worked out once for a plan is worked out again when the plan changes. */
registerPlanCache(() => {
  blockersMemo = null;
  railInfoCache.clear();
});

// ------------------------------------------------------------ search caches


/**
 * Everything the ring road and the spurs must steer around: every plot, and
 * the feet of the Rail Race's finish rainbow.
 *
 * **The arch is in this list because it cannot move and the paving can.** Its
 * radius is solved from rider head height and lane span, and its position is
 * the ride's own finish line — the datum the duck bars, the spark zones and
 * `RACE_DISTANCE` are all measured from, so nudging it would decouple the drawn
 * finish from the scored one. Meanwhile nothing told the paving it was there:
 * on seeds 5 and 11 twelve legs came down between 1.14 m *inside* the path and
 * 0.40 m from its edge. Decision 6's rule settles which one gives way — the
 * ride publishes what it solved (`railRace/arch.ts`), and the walk network
 * treats it as an obstacle exactly as it does a plot.
 *
 * Both rings' feet, even though only the race ring actually builds a visible
 * arch (see `RailRaceTrackOptions.showArch`, #299) — `archFeet` is a pure
 * function of a route, computed the same way whether or not `track.ts`
 * chooses to draw a rainbow there, and this file runs at module load, long
 * before any ring's visibility is decided at runtime. Keeping both rings'
 * footprints out of the paving costs nothing and means the walk-past ring's
 * feet stay excluded even if a future change makes it draw one again.
 */
let blockersMemo: readonly Blocker[] | null = null;


/**
 * Memoised "which side of the railway, and how far from it" — the two
 * questions every leg repair below asks thousands of times over the same
 * half-metre of ground (`enforceRailSide` re-scans each pass, the quality
 * metric samples every hop, and `routeLeg` tries several candidate sites).
 * `TrainRoute.distanceNear` walks the whole solved loop per query, and
 * unmemoised this took the `paths` solve stage from 12 ms to over a second
 * (`check:solve-cost`, 2026-08-23). Keyed on a 0.5 m grid — comfortably
 * finer than any decision threshold these queries feed (the clamp distance,
 * the 8.5 m exemption band), and deterministic.
 */
const railInfoCache = new Map<number, { side: 1 | -1; dist: number }>();


export function stringFromEnv(name: string): string | null {
  try {
    const nodeProcess = (globalThis as { process?: { env?: Record<string, string> } }).process;
    return nodeProcess?.env?.[name] ?? null;
  } catch {
    return null;
  }
}


/**
 * **The ring of lawn between the plaza's paving and the main loop's.**
 *
 * `inner` is the plaza disc's own paved edge; `outer` is where the main
 * loop's inner paving starts; `middle` is the bearing-independent circle
 * halfway between them, which is the furthest a ring of props can stand from
 * *both* kinds of paving at once.
 *
 * **This exists because two numbers were being kept in step by hand and had
 * collided.** `FairyLights.ts` carried `FAIRY_RING_RADIUS = 13.5` — a literal,
 * chosen once against a plaza radius of 9.4 — while the main loop runs at
 * `RING_RADIUS` (the fountain's own radius + 5.5, so 14.9) and paves
 * `MAIN_LOOP_WIDTH / 2` either side of that. Its inner kerb therefore lands at
 * 13.1, and every one of the ten fairy poles stood 0.36–0.41 m *inside* the
 * promenade's paving. Each was duly skipped for standing on a path, and the
 * park drew **no fairy lights at all** — on this branch and on every branch
 * before it, with nothing saying so.
 *
 * So nobody writes the fairy ring's radius down any more: it is asked for
 * here, from the two owners that already exist ({@link PLAZA}, `RING_RADIUS`),
 * and it follows them if either ever moves.
 *
 * A function, not a constant: `PLAZA` is a plan view, and reading one at
 * module scope forces the solver mid-evaluation (see this branch's handoff,
 * "the two import-order rules").
 */
export function plazaVerge(): { readonly inner: number; readonly outer: number; readonly middle: number } {
  const inner = PLAZA.radius;
  const outer = RING_RADIUS - MAIN_LOOP_WIDTH / 2;
  return { inner, outer, middle: (inner + outer) / 2 };
}


/**
 * How much room to leave round a rail-race arch foot: the post itself, plus
 * the width a child genuinely needs to walk past it, plus half the widest
 * ribbon this file draws (so the *paved edge*, not just the centreline, clears
 * the post).
 *
 * `PLAYER_RADIUS * 2` is `test/procgen/invariants.ts`'s `WALKABLE_GAP` — the
 * same number, taken from the game rather than from the check, because
 * `NavGrid` fattens every collider by a player radius before deciding a cell is
 * walkable. A margin narrower than this is a gap only on paper.
 *
 * The ribbon term is new (issue #269 QA, seed 5): `BLOCKERS` only ever kept
 * the route's *centreline* this far from a foot's own tiny post radius
 * (0.11 m); a diagonal route's centreline rarely lingered anywhere near that
 * minimum, so the plain margin above was never actually tested against a
 * ribbon's real paved width. An axis-aligned leg can hold its minimum
 * clearance in a straight line for metres, and did — `finishRainbowStandsOnTheGround`
 * measured a leg only 1.05 m from a path edge (needs `WALKABLE_GAP`, 1.24 m)
 * on seed 5, because the centreline sat at exactly the old margin while the
 * ring road's own half-width plus kerb (3.6 / 2 + 0.85 = 2.65 m) ate into it
 * from there. `RIBBON_HALF_WIDTH_CEILING` is the largest half-width plus kerb
 * any route in {@link ROUTES}/{@link solveRing} is ever built with.
 */
const RIBBON_HALF_WIDTH_CEILING = MAIN_LOOP_WIDTH / 2 + PATH_KERB_OVERHANG * 2;

/**
 * How far a ribbon's centreline must stay from a finish-rainbow leg for the
 * paving's edge (`halfWidth` out) to leave a child `WALKABLE_GAP` — two player
 * radii — to walk past it. **The one owner of that formula**, and the same
 * bar the built park is held to (`finishRainbowStandsOnTheGround` and
 * `check:park`'s `rainbow.inPath` both ask `distanceToPath` of the leg, which
 * is exactly this). {@link ARCH_FOOT_MARGIN} is it at the widest ribbon plus
 * kerb and routing slack; {@link routeClearsArchFeet} is it at the width of
 * the route actually being judged.
 */
export function archFootMarginFor(halfWidth: number): number {
  return PLAYER_RADIUS * 2 + halfWidth;
}
const ARCH_FOOT_MARGIN = archFootMarginFor(RIBBON_HALF_WIDTH_CEILING) + 0.4;

/** A view: the plots and arch feet follow the layout and ring the park's driver decided. */
const BLOCKERS: readonly Blocker[] = lazyArrayView(() => (blockersMemo ??= blockersNow()));

function blockersNow(): readonly Blocker[] {
  return [
  ...[...PARK_LAYOUT.entries.values()]
    .filter((e) => e.id !== 'fountain')
    .map((e) => ({ x: e.x, z: e.z, radius: e.boundingRadius + 2.2, kind: 'plot' as const })),
  ...[RAIL_RACE_PLAN.walkPastRing, RAIL_RACE_PLAN.raceRing]
    .flatMap((ring) => archFeet(ring))
    .map((foot) => ({ x: foot.x, z: foot.z, radius: foot.radius + ARCH_FOOT_MARGIN, kind: 'archFoot' as const })),
  ];
}


/**
 * Extra clearance an axis-aligned corner or leg keeps beyond a blocker's own
 * already-inflated radius in {@link BLOCKERS}.
 *
 * The old diagonal router (`detourAroundBlockers`, unchanged below) used no
 * pad at all, and it did not need one: a smooth curve only grazes its
 * minimum clearance for an instant. An axis-aligned leg can hold that same
 * minimum clearance in a dead straight line for many metres, which is
 * exactly what squeezed a scenery waypoint's own "is there 2.2 m of clear
 * ground here" search out of existence next to one long, perfectly flat
 * run (issue #269 QA). A small pad here keeps every axis-aligned run
 * genuinely, not just nominally, clear.
 */
const ROUTE_WALKER_PAD = 0.6;


/** True if the straight segment (ax,az)-(bx,bz) stays clear of every blocker
 * by at least `pad` metres — same closest-approach test as `rayToBlocker`,
 * bounded to the segment rather than an infinite ray. */
function segmentClearOfBlockers(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  pad: number,
  blockers: readonly Blocker[] = BLOCKERS,
  arrivalMargin = 0,
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSq = dx * dx + dz * dz;
  for (const blocker of blockers) {
    // A segment ending inside (or, within `arrivalMargin`, just outside) a
    // *plot* blocker is arriving at a destination — every spur's last metres
    // run into a plot mouth — so only the segment's *approach* is asked
    // about, never whether it ends inside one. An arch foot is never a
    // destination (issue #269 QA, seed 11: exempting one here is exactly
    // what let a rail-race leg land 0.58 m from a path), so it never gets
    // this exemption regardless of where the segment ends.
    const t =
      lengthSq > 1e-9
        ? Math.max(0, Math.min(1, ((blocker.x - ax) * dx + (blocker.z - az) * dz) / lengthSq))
        : 0;
    const exempt =
      blocker.kind === 'plot' &&
      t >= 1 - 1e-9 &&
      Math.hypot(blocker.x - bx, blocker.z - bz) < blocker.radius + arrivalMargin;
    if (exempt) continue;
    const cx = ax + dx * t;
    const cz = az + dz * t;
    const dist = Math.hypot(blocker.x - cx, blocker.z - cz);
    if (dist < blocker.radius + pad) return false;
  }
  return true;
}

/**
 * True when a leg would pass through the park's own front gate. The wall test
 * ({@link segmentClearOfBoundary}) sees the gateway as an opening, so a search
 * that went round an obstacle by hugging the wall walked straight across it:
 * measured on seed 131, `spur-stall.waterFight` ran 68 m along z = 60.4 through
 * the arch, and the entrance's own gateway path then stopped on that paving
 * outside the gate. Only the walk in from the gate belongs there, and it is
 * authored, never routed through here.
 */
function segmentPassesTheGate(ax: number, az: number, bx: number, bz: number): boolean {
  return distanceToSegmentXZ(ENTRANCE_GATE_X, ENTRANCE_GATE_Z, ax, az, bx, bz) < ENTRANCE_GATE_HALF_WIDTH;
}

const railInfoScratch = { x: 0, z: 0 };

const railInfoTangent = new Vector3();


function railInfoAt(x: number, z: number): { side: 1 | -1; dist: number } {
  const key = (Math.round(x * 2) + 8192) * 32768 + (Math.round(z * 2) + 8192);
  const hit = railInfoCache.get(key);
  if (hit) return hit;
  const route = TRAIN_PLAN.route;
  const d = route.distanceNear(x, z);
  // `flatPointAt`, not `pointAt`: only x/z are read, and `pointAt` pays a
  // `terrainHeight` boundary walk to fill a y nobody looks at (25.7 ms of
  // the solve's one main-thread block, check:park-boot 2026-08-24).
  const p = route.flatPointAt(d, railInfoScratch);
  const t = route.tangentAt(d, railInfoTangent);
  const side: 1 | -1 = Math.sign(t.z * (x - p.x) - t.x * (z - p.z)) >= 0 ? 1 : -1;
  const info = { side, dist: Math.hypot(x - p.x, z - p.z) };
  railInfoCache.set(key, info);
  return info;
}


// ---------------------------------------------------------------- streets
//
// **The street lattice** (issue #269 rework, 23 August 2026 — Jim, on the
// previous "axis-aligned" network's top-down view: "that top-down view looks
// nothing like how we discussed"). The old pipeline routed every spur
// independently in continuous space (`detourAroundBlockers`) and then folded
// each diagonal into elbows (`elbowLeg`) — so every corner landed wherever
// its own diagonal happened to be, and the built network's north-south runs
// sat on ~19 different x-positions with nothing sharing a street line
// anywhere. Every segment was axis-aligned; the network still read as
// organic wandering, because "reads as a grid" is a property of the *set of
// lines* the segments sit on, not of any one segment's own heading.
//
// So routes are now solved ON a fixed lattice first, and the old machinery
// is kept only as a fallback for ground the lattice genuinely cannot serve
// (a pocket pinched between rail and boundary too narrow for any lattice
// node — the same ground `fenceFollowRoute` exists for):
//
// - **One grid, fixed pitch** (`STREET_PITCH`, 12 m — Decision 1), anchored
//   at the plaza so the statue circle's four compass streets (Decision 5)
//   lie exactly on lattice lines whatever the seed.
// - **Routing is Dijkstra on the lattice graph** against the same blockers,
//   boundary and railway screens the old routers used, with a turn penalty
//   (streets prefer to run straight — `STREET_TURN_PENALTY`) and
//   terminate-at-network goals (a route stops the moment it reaches paving,
//   so later routes extend earlier streets instead of paving parallel ones).
// - **Junctions land only on lattice nodes**, shared exactly (same float
//   coordinates), so `buildRouteDistanceGraph` sees real crossroads.
// - **Doors keep their doormats**: a short stub (at most one lattice cell,
//   elbowed via the node's own street line) connects each destination's
//   lead point to the lattice — the genuine minority of off-grid metres
//   Decision 6 allows, alongside the railway's own crossing geometry.

/** Lattice pitch — Decision 1's "grid pitch 12 m". The one big number. */
export const STREET_PITCH = 12;


/** Distance from a point to a placed plot's own footprint edge (negative
 * inside). Plots are axis-aligned by construction (`edgeDistanceAlong`'s
 * own comment). */
export function distanceToPlotEdge(
  entry: { x: number; z: number; footprint: AnchorFootprint },
  x: number,
  z: number,
): number {
  if (entry.footprint.kind === 'circle') {
    return Math.hypot(x - entry.x, z - entry.z) - entry.footprint.radius;
  }
  const dx = Math.abs(x - entry.x) - entry.footprint.halfX;
  const dz = Math.abs(z - entry.z) - entry.footprint.halfZ;
  const ox = Math.max(dx, 0);
  const oz = Math.max(dz, 0);
  const outside = Math.hypot(ox, oz);
  let distance = outside > 0 ? outside : Math.max(dx, dz);
  // **And the solids at its corners** — the castle's turrets (#549), which
  // stand outside its rectangle. A street kept clear of the rectangle alone ran
  // through the turrets and the plinth between them (seed 8, 2 Oct 2026: a
  // street along the castle's south face, unwalkable for a metre of its width,
  // cut the eastern half of the park's paving off from the gate).
  const corners = entry.footprint.corners;
  if (corners) {
    for (const [cx, cz] of corners.at) {
      distance = Math.min(distance, Math.hypot(x - entry.x - cx, z - entry.z - cz) - corners.radius);
    }
  }
  return distance;
}


/** Is the fountain's middle nearer than `reach` to the segment from `a` to `b`? */
function fountainWithin([ax, az]: readonly [number, number], [bx, bz]: readonly [number, number], reach: number): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, ((PLAZA.x - ax) * dx + (PLAZA.z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(PLAZA.x - (ax + dx * t), PLAZA.z - (az + dz * t)) < reach;
}

/** True if the segment keeps genuinely clear of the statue circle — streets
 * never cut through the ring's own ground (the plaza and statue live there,
 * and the ring must stay a clean circle with exactly four compass taps). */
function segmentClearOfRing(ax: number, az: number, bx: number, bz: number): boolean {
  return !fountainWithin([ax, az], [bx, bz], RING_RADIUS + 0.5);
}


/** The avenue's drawn width — the one owner, read by the edge that draws it
 * and by every clearance below that has to know where its edge stands. */
const GATE_APPROACH_WIDTH = 3.2;


/** Width of a direct connector ribbon — matches the common stall-spur width
 * (`spur`'s own default for everything but the building and ride exits), so
 * a connector reads as an ordinary secondary path, not a special case. */
export const CONNECTOR_WIDTH = 2.6;

/** The ordinary spur's drawn width — what a route screened before it is
 * drawn is assumed to be when its caller does not say. */
const SPUR_WIDTH = 2.6;


/**
 * **Is (x, z) inside the railway's fences where nothing carries a path?** The
 * corridor is the train's own — {@link FENCE_OFFSET} either side of the rail
 * centre line, the number the fences are built from — less the ground a
 * planned bridge stands on (its deck and ramps carry the crossing) and a
 * station platform's open side, where the fence has its gap (`STATION_GAP`
 * either way along the loop) and the paths arrive. Seed 10 (2 Oct 2026):
 * `connector-stall.facePaint-station-0` ran up the track inside the fences,
 * ~14 m² nobody can walk (`noDrawnPavingInTheRailCorridor`).
 */
export function inRailCorridor(x: number, z: number): boolean {
  return railCorridorAt(x, z) === 'in';
}

/**
 * How far {@link railInfoAt}'s answer can be from the truth: it is memoised on
 * a 0.5 m grid, so a point is answered with whatever was asked first in its
 * cell — up to the cell's diagonal away. Within this of the fence line the
 * corridor is asked exactly instead ({@link railCorridorAt}).
 */
const RAIL_INFO_CELL_REACH = 0.75;

/** Nearer the middle of the track than this and paving at a station is over the rails, not up to a platform, metres. */
const ACROSS_THE_RAILS = 0.3;

/**
 * **What the railway's corridor says of (x, z)**: `'clear'` outside the fence
 * line, `'exempt'` inside it where a bridge's site or a station platform on
 * either side carries a path (see {@link inRailCorridor}), `'in'` where nothing does.
 *
 * Near the fence line the distance is measured exactly, never read off
 * {@link railInfoAt}'s half-metre memo: a point 1.9 m from the rail shares a
 * cell with points 2.4 m from it, and the screen must answer the point the
 * drawing lays, as `noDrawnPavingInTheRailCorridor` does.
 */
/** `acrossTheRails`: how near the middle of the track a platform's gap stops being one. */
export function railCorridorAt(x: number, z: number, acrossTheRails = ACROSS_THE_RAILS): 'clear' | 'exempt' | 'in' {
  if (railInfoAt(x, z).dist >= FENCE_OFFSET + RAIL_INFO_CELL_REACH) return 'clear';
  const route = TRAIN_PLAN.route;
  const here = route.distanceNear(x, z);
  const rail = route.flatPointAt(here, railInfoScratch);
  const off = Math.hypot(x - rail.x, z - rail.z);
  if (off >= FENCE_OFFSET) return 'clear';
  for (const site of CROSSING_SITES) {
    const bounds = siteFootprint(site, RAMP_SCREEN_MARGIN);
    const { along, across } = siteFrame(site, x, z);
    if (along >= bounds.alongMin && along <= bounds.alongMax && Math.abs(across) <= bounds.acrossHalf) return 'exempt';
  }
  for (const station of TRAIN_PLAN.stations) {
    const gap = Math.abs(((here - station.distance + route.length * 1.5) % route.length) - route.length / 2);
    if (gap <= STATION_GAP && off > acrossTheRails) return 'exempt';
  }
  return 'in';
}

/** How finely {@link drawnQuadCutsRailCorridor} searches: finer than the 0.15 m raster `noDrawnPavingInTheRailCorridor` judges. */
const QUAD_SEARCH_STEP = 0.1;

/**
 * **Does the drawn paving between two cross-sections cut into the railway's
 * fenced ground?** The four corners are the outer edges of two consecutive
 * drawn samples (the ribbon is laid straight between them), each already
 * screened. Corners that are all clear, or all exempt, leave nothing between
 * them; but where an exemption **ends** partway along the quad, the paving can
 * cut the corner of the fenced ground between a corner inside the exemption and
 * a corner outside the fence line, with neither in. Seed 5 (18 Dec 2026):
 * `connector-reptileHouse-station-0` arrived at a platform on the slant, its
 * kerb 1.67 m from the rail inside the fence's gap and 2.18 m from it one
 * sample on, past the gap's end — and 0.02 m² between them lay inside the
 * fence, which the plan's screen never asked and the invariant rasterised.
 * Such a quad is searched finely; any other is answered by its corners.
 */
export function drawnQuadCutsRailCorridor(
  corners: readonly (readonly [number, number])[],
  answers: readonly ('clear' | 'exempt' | 'in')[],
): boolean {
  if (answers.includes('in')) return true;
  if (!answers.includes('exempt') || !answers.includes('clear')) return false;
  const [aLeft, aRight, bLeft, bRight] = corners as [
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
  ];
  const length = Math.max(Math.hypot(bLeft[0] - aLeft[0], bLeft[1] - aLeft[1]), Math.hypot(bRight[0] - aRight[0], bRight[1] - aRight[1]));
  const width = Math.max(Math.hypot(aRight[0] - aLeft[0], aRight[1] - aLeft[1]), Math.hypot(bRight[0] - bLeft[0], bRight[1] - bLeft[1]));
  const alongSteps = Math.max(1, Math.ceil(length / QUAD_SEARCH_STEP));
  const acrossSteps = Math.max(1, Math.ceil(width / QUAD_SEARCH_STEP));
  for (let i = 0; i <= alongSteps; i += 1) {
    const u = i / alongSteps;
    const lx = aLeft[0] + (bLeft[0] - aLeft[0]) * u;
    const lz = aLeft[1] + (bLeft[1] - aLeft[1]) * u;
    const rx = aRight[0] + (bRight[0] - aRight[0]) * u;
    const rz = aRight[1] + (bRight[1] - aRight[1]) * u;
    for (let j = 0; j <= acrossSteps; j += 1) {
      const v = j / acrossSteps;
      if (railCorridorAt(lx + (rx - lx) * v, lz + (rz - lz) * v) === 'in') return true;
    }
  }
  return false;
}

/**
 * **A door no path could be led to** over the ground as it stands decided — the
 * railway's loop and its bridges, the plots, what is solid — whatever way the
 * routers went about it; null when there is a way to every one. A loop that
 * shuts a door in behind it is refused for it while it is being chosen, where
 * the next loop costs a moment, not once all the paths have failed.
 *
 * Asked over the ground the last of the routers walks ({@link wayRoundToAnyRoute}),
 * at the width the path to that door has: a coarser look of its own passed two
 * loops in three that then left a door shut (park 5, 31 Dec 2026).
 */
export function doormatNoPathReaches(): string | null {
  // Where each spur is led to: a little way out in front of its door or counter.
  const before = (id: string, x: number, z: number, width: number) => {
    const [outX, outZ] = entranceFacing(PARK_LAYOUT.entries.get(id)!);
    return { id, x: x + outX * DOORMAT_LEAD, z: z + outZ * DOORMAT_LEAD, width, to: [x, z] as const };
  };
  const doors = [
    ...ANCHORS.map(({ id, entrance: [x, z] }) => before(id, x, z, id === 'building' ? WIDEST_SPUR_WIDTH : SPUR_WIDTH)),
    ...STALL_STANDS.filter(({ id }) => PARK_LAYOUT.entries.has(`stall.${id}`)).map(({ id, x, z }) => before(`stall.${id}`, x, z, SPUR_WIDTH)),
    ...TRAIN_PLAN.stations.flatMap(platformsOf).map(({ id, leadX: x, leadZ: z }) => ({ id, x, z, width: SPUR_WIDTH, to: null })),
    { id: 'the gate', x: 0, z: GATE_CORRIDOR_START_Z, width: GATE_APPROACH_WIDTH, to: null },
  ];
  // The last of it, up to the door itself, is the same whichever way it came: a loop over that shuts the door too.
  const railOnItsDoorstep = ({ x, z, width, to }: (typeof doors)[number]): boolean =>
    to !== null && drawnSampleUnderASolid(drawnSamplesFor([{ name: 'doorstep', width, closed: false, points: [[x, z], to] }]))?.inRail === true;
  return doors.find((door) => railOnItsDoorstep(door) || !reachesTheMiddle([door.x, door.z], door.width))?.id ?? null;
}

/** Whether there is open ground for a path of `width` all the way from `target` to the ring round the fountain. */
function reachesTheMiddle(target: readonly [number, number], width: number): boolean {
  const { xs, zs, across, count, isOpen, walkable, point, bridges, start } = openGroundFor(target, width, []);
  const seen = new Uint8Array(count);
  const next = [start];
  seen[start] = 1;
  for (let k = 0; k < next.length; k += 1) {
    const node = next[k] as number;
    const [x, z] = point(node);
    if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < RING_RADIUS + 2 * WAY_ROUND_STEP) return true;
    const visit = (to: number): void => {
      if (seen[to]) return;
      seen[to] = 1;
      next.push(to);
    };
    const bridge = bridges.get(node);
    if (bridge) visit(bridge.to);
    const [i, j] = [Math.floor(node / across), node % across];
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const [ni, nj] = [i + di, j + dj];
      if (ni < 0 || nj < 0 || ni >= xs.length || nj >= zs.length || seen[ni * across + nj]) continue;
      const there = isOpen(ni, nj);
      if (there === 0 || (node !== start && there !== isOpen(i, j))) continue;
      const [nx, nz] = point(ni * across + nj);
      if (walkable(nx, nz, x, z)) visit(ni * across + nj);
    }
  }
  return false;
}

/**
 * The first drawn sample whose cross-section — centre and out to half its
 * width plus the kerb either side, square to the run — reaches inside a booth
 * or a building (`distanceToBuiltSolids`), or `null`.
 */
export function drawnSampleUnderASolid(drawn: readonly PathSample[]): (PathSample & { readonly inRail: boolean }) | null {
  let inRail = false;
  const here = firstDrawnFootprint(drawn, (px, pz) => {
    if (distanceToBuiltSolids(px, pz) < BUILT_SOLID_MARGIN) {
      inRail = false;
      return true;
    }
    if (inRailCorridor(px, pz)) {
      inRail = true;
      return true;
    }
    return false;
  });
  return here ? { ...here, inRail } : null;
}

/**
 * **The first drawn quad that cuts into the railway's fenced ground between
 * two cross-sections** each {@link drawnSampleUnderASolid} passed — where the
 * corridor's exemption ends partway along the paving
 * ({@link drawnQuadCutsRailCorridor}). The ribbon is laid straight from
 * one sample's outer edges to the next's, so those are the quad's corners.
 */
export function drawnQuadInRailCorridor(drawn: readonly PathSample[]): PathSample | null {
  for (let i = 0; i + 1 < drawn.length; i += 1) {
    if ((drawn[i] as PathSample).run !== (drawn[i + 1] as PathSample).run) continue;
    const a = drawnCrossSection(drawn, i);
    const b = drawnCrossSection(drawn, i + 1);
    if (!a || !b) continue;
    const corners = [a[1], a[4], b[1], b[4]] as (readonly [number, number])[];
    const answers = [...a, ...b].map(([x, z]) => railCorridorAt(x, z));
    if (drawnQuadCutsRailCorridor(corners, answers)) return drawn[i + 1] as PathSample;
  }
  return null;
}

/** How far apart {@link wayRoundToAnyRoute}'s own lines are: a whole share of a street's pitch, so every street line is one of them. */
const WAY_ROUND_STEP = 2;
const NOT_ASKED = 2;
/** Lawn it leaves between its kerb and a plot, metres. */
const WAY_ROUND_OFF_A_PLOT = 0.4;

/**
 * **The open ground a path of `width` to `target` may be laid on**: lines
 * square to the park, where they cross, which crossings are open, and the
 * bridges over the railway.
 */
function openGroundFor(target: readonly [number, number], width: number, feet: readonly Blocker[]) {
  const reach = width / 2 + PATH_KERB_OVERHANG;
  const lines = (at: number, anchor: number): { at: number; street: boolean }[] => {
    const all = [{ at, street: false }];
    const half = Math.ceil(PARK_BOUNDARY.maxRadius / WAY_ROUND_STEP);
    for (let k = -half; k <= half; k += 1) {
      const line = anchor + k * WAY_ROUND_STEP;
      const street = k % (STREET_PITCH / WAY_ROUND_STEP) === 0;
      // The doormat's own line stands in for the one beside it: no jog of a foot or two between them.
      if (Math.abs(line - at) < WAY_ROUND_STEP * 0.75 && !street) continue;
      all.push({ at: line, street });
    }
    return all.sort((a, b) => a.at - b.at);
  };
  const xs = lines(target[0], PLAZA.x);
  const zs = lines(target[1], PLAZA.z);
  const across = zs.length;
  const count = xs.length * across;
  // Plots by the ground they really take, not the round bounds the routers
  // before this one keep off: between those there was often no way left. The
  // one she is going to is held off by its solids alone.
  const plots = [...PARK_LAYOUT.entries.values()].filter((e) => e.id !== 'fountain' && distanceToPlotEdge(e, target[0], target[1]) > reach + DOORMAT_LEAD);
  /** 0 shut, else which side of the railway it is open on. */
  const open = new Int8Array(count).fill(NOT_ASKED);
  const isOpen = (i: number, j: number): number => {
    const node = i * across + j;
    if (open[node] !== NOT_ASKED) return open[node] as number;
    const x = (xs[i] as { at: number }).at;
    const z = (zs[j] as { at: number }).at;
    const clear =
      Math.hypot(x, z) < PARK_BOUNDARY.maxRadius &&
      plots.every((e) => distanceToPlotEdge(e, x, z) > reach + WAY_ROUND_OFF_A_PLOT) &&
      distanceToBuiltSolids(x, z) > reach + BUILT_SOLID_MARGIN &&
      ([[0, 0], [reach, 0], [-reach, 0], [0, reach], [0, -reach]] as const).every(([dx, dz]) => railCorridorAt(x + dx, z + dz) === 'clear');
    return (open[node] = clear ? railInfoAt(x, z).side : 0);
  };
  const walkable = (ax: number, az: number, bx: number, bz: number): boolean =>
    segmentClearOfBlockers(ax, az, bx, bz, ROUTE_WALKER_PAD, feet) &&
    !segmentEntersABridge(ax, az, bx, bz) &&
    !segmentPassesTheGate(ax, az, bx, bz) &&
    segmentClearOfRing(ax, az, bx, bz);
  const point = (node: number): readonly [number, number] => [(xs[Math.floor(node / across)] as { at: number }).at, (zs[node % across] as { at: number }).at];
  // Over the railway only by its bridges, each from foot to foot along its own middle.
  const bridges = new Map<number, { readonly to: number; readonly over: readonly (readonly [number, number])[] }>();
  for (const site of CROSSING_SITES) {
    // Out past each foot by the path's own breadth: one that turned off at the foot itself had its near side on the ramp.
    const out = (reachOfRamp: number, sign: 1 | -1): readonly [number, number] => {
      const along = sign * (DECK_HALF_LENGTH + reachOfRamp + RAMP_SCREEN_MARGIN + reach + 0.3);
      return [site.x + site.dirX * along, site.z + site.dirZ * along];
    };
    const ends = { plus: out(site.rampReachPos, 1), minus: out(site.rampReachNeg, -1) };
    const landing = (foot: readonly [number, number], on: 1 | -1): number => {
      let best = -1;
      let nearest = WAY_ROUND_STEP;
      const [i0, j0] = [xs.findIndex((l) => l.at > foot[0]), zs.findIndex((l) => l.at > foot[1])];
      for (let i = Math.max(0, i0 - 2); i < Math.min(xs.length, i0 + 2); i += 1) {
        for (let j = Math.max(0, j0 - 2); j < Math.min(across, j0 + 2); j += 1) {
          const [x, z] = point(i * across + j);
          const d = Math.hypot(x - foot[0], z - foot[1]);
          if (d < nearest && isOpen(i, j) === on) [nearest, best] = [d, i * across + j];
        }
      }
      return best;
    };
    const [a, b] = [landing(ends.plus, 1), landing(ends.minus, -1)];
    if (a < 0 || b < 0) continue;
    const deck = [DECK_HALF_LENGTH, 0, -DECK_HALF_LENGTH].map((d) => [site.x + site.dirX * d, site.z + site.dirZ * d] as const);
    const over = [ends.plus, ...deck, ends.minus];
    bridges.set(a, { to: b, over });
    bridges.set(b, { to: a, over: [...over].reverse() });
  }
  const start = xs.findIndex((l) => l.at === target[0]) * across + zs.findIndex((l) => l.at === target[1]);
  return { xs, zs, across, count, isOpen, walkable, point, bridges, start };
}


// ---- moved with the search (upstream, wip/sb-merge): bridge-ground screens
/**
 * How far either side of a site's axis its stone can reach, padded by
 * {@link RAMP_SCREEN_MARGIN} and by `reach` — the half-width, kerb included,
 * of whatever ribbon is being asked about, so the answer is where that
 * ribbon's *centre line* must keep out of.
 */
export function stoneZoneHalf(site: CrossingSite, reach: number): number {
  return Math.min(site.halfWidth, bridgeStoneHalfAcrossMax()) + RAMP_SCREEN_MARGIN + reach;
}

/** The widest reach, kerb included, of any street a router here draws. */
function streetRibbonReachMax(): number {
  return Math.max(GATE_APPROACH_WIDTH, SPUR_WIDTH, CONNECTOR_WIDTH) / 2 + PATH_KERB_OVERHANG;
}

/**
 * True when the segment enters **any** planned bridge's ground at all — deck,
 * ramps or parapet, padded by `margin`. The segment twin of
 * {@link pointStandsOnABridgeRamp}, exact rather than sampled.
 *
 * For a leg that is not the crossing's own axis: a same-side leg never crosses
 * the railway, so it has no business on a bridge, and any of it inside one is
 * paving `drapePathsOverBridges` will lift onto the hump while its neighbours
 * stay on the lawn — a wall of paving (seed 131's walk in from the gate).
 */
function segmentEntersABridge(ax: number, az: number, bx: number, bz: number): boolean {
  for (const site of CROSSING_SITES) {
    if (clipToSiteFootprint(site, ax, az, bx, bz, stoneZoneHalf(site, streetRibbonReachMax()))) return true;
  }
  return false;
}

/** Distance from a point to a segment in plan. */
function distanceToSegmentXZ(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSq)) : 0;
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}


/**
 * **The widest a bridge's drawn stone can stand either side of its axis.** A
 * site's own `halfWidth` is the widest deck the planner *proved* would fit
 * there, not the one that gets built: Jim's ruling is that a bridge is as wide
 * as its path, no wider, so `bridgeFootprint.ts` sweeps the masonry to the
 * carried path's half-width plus its kerb (`bridgeRoadHalfFor`) plus
 * the wall. The widest path any router draws across the railway is the
 * avenue's, so that is the widest stone there can be — 2.3 m, against a
 * proven `halfWidth` of 4–5 m that would push every street a needless 2.5 m
 * further off every ramp.
 */
function bridgeStoneHalfAcrossMax(): number {
  // A function, not a constant, only because the three widths are declared
  // further down this module, beside the routers that draw them.
  return Math.max(GATE_APPROACH_WIDTH, SPUR_WIDTH, CONNECTOR_WIDTH) / 2 + PATH_KERB_OVERHANG + BRIDGE_WALL_THICKNESS;
}

/**
 * The part of segment `a`-`b` inside one site's footprint — its ramps' reach
 * along the axis, `acrossHalf` either side of it — as the
 * parameter range and the signed `across` at each end of it — or `null` if
 * the segment misses it. Clipped in the site's own frame, where `along` and
 * `across` are both linear in the parameter (Liang–Barsky), so it is exact.
 */
function clipToSiteFootprint(
  site: CrossingSite,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  acrossHalf: number,
): { t0: number; t1: number; acrossAt0: number; acrossAt1: number } | null {
  const bounds = { ...siteFootprint(site, RAMP_SCREEN_MARGIN), acrossHalf };
  const a = siteFrame(site, ax, az);
  const b = siteFrame(site, bx, bz);
  let t0 = 0;
  let t1 = 1;
  const clip = (from: number, to: number, low: number, high: number): boolean => {
    const delta = to - from;
    if (Math.abs(delta) < 1e-12) return from >= low && from <= high;
    let enter = (low - from) / delta;
    let leave = (high - from) / delta;
    if (enter > leave) [enter, leave] = [leave, enter];
    t0 = Math.max(t0, enter);
    t1 = Math.min(t1, leave);
    return t0 <= t1;
  };
  if (!clip(a.along, b.along, bounds.alongMin, bounds.alongMax)) return null;
  if (!clip(a.across, b.across, -bounds.acrossHalf, bounds.acrossHalf)) return null;
  return {
    t0,
    t1,
    acrossAt0: a.across + (b.across - a.across) * t0,
    acrossAt1: a.across + (b.across - a.across) * t1,
  };
}
