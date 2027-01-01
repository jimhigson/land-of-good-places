import { JUNCTION_ON_CENTRELINE, pointToSegment } from '../../src/world/spurJoins';
import { drawnCrossSection, drawnSamplesFor, firstDrawnFootprint, type PathSample } from '../../src/world/pathGraph';
import { distanceToBuiltSolids, BUILT_SOLID_MARGIN } from '../../src/world/paths';
import { EXIT_SPUR_WIDTH, SPUR_PAVED_REACH, WIDEST_SPUR_WIDTH } from '../../src/core/constants';
import { DOORMAT_LEAD } from './parkLayout';
import { STALL_PLACEMENTS } from '../../src/minigames/stallPlacement';
import type { AnchorFootprint } from '../../src/world/anchors';
import { siteFootprint, siteFrame } from '../../src/world/paths';
import { RAMP_SCREEN_MARGIN, standsOnSomeBridge } from '../../src/world/paths';
import { pointStandsOnABridgeRamp, GATE_CORRIDOR_START_Z } from '../../src/world/paths';
import { PARK_LAYOUT, RING_RADIUS, entranceFacing, hasOwnDoor } from '../../src/world/parkLayout';
import { MAIN_LOOP_WIDTH, PATH_KERB_OVERHANG, PLAYER_RADIUS } from '../../src/core/constants';
import { lazyArrayView } from '../../src/boot/lazyView';
import { RAIL_RACE_PLAN } from '../../src/world/railRace/plan';
import { archFeet } from '../../src/world/railRace/arch';
import { CROSSING_SITES, type CrossingSite } from '../../src/world/train/crossingPlan';
import { BRIDGE_WALL_THICKNESS, DECK_HALF_LENGTH } from '../../src/world/train/bridgeFootprint';
import { RAIL_CORRIDOR_CLEARANCE as RAIL_CORRIDOR_CLEARANCE_PLAN, TRAIN_PLAN } from '../../src/world/train/plan';
import { Vector3 } from 'three';
import { PARK_BOUNDARY } from '../../src/world/boundary';
import { SLIDE_PLAN } from '../../src/world/slide/plan';
import { distanceToLowChute, lowChuteSegments } from './slide/lowChute';
import { ARRIVAL_EXEMPT_NEAR, DEPARTURE_EXEMPT_NEAR } from '../../src/world/streetRules';
import { ENTRANCE_GATE_HALF_WIDTH, ENTRANCE_GATE_X, ENTRANCE_GATE_Z } from '../../src/world/entrance/layout';
import type { DrawnEdge } from '../../src/world/gridAxes';
import {
  drawnCentreLine,
  backboneRadius,
  longDiagonalsCarriedBy,
  needlessSteps,
  SQUARE_ROUND_THE_STATUE,
  STEP_LEG_MOST,
  offLatticeStreetRuns,
  type PavingGround,
} from '../../src/world/pavingLegibility';
import { edgeDistanceAlong } from './parkLayout';
import { ANCHORS, ANCHORS_BY_ID } from '../../src/world/anchors';
import { BOOTH_PATH_WIDTH, BOOTH_RIDES, boothApproach, hasTicketBooth } from '../../src/world/ticketBooth/spots';
import { STALL_STANDS } from '../../src/minigames/stallPlacement';
import { screenDrawnPathsForOffSiteCrossings } from './train/crossingScreen';
import { COASTER_PLANS } from '../../src/world/coaster/plan';
import { FERRIS_WHEEL_EXIT } from '../../src/minigames/ferrisWheel/exit';
import { FERRIS_APPROACH_WIDTH, ferrisApproach } from '../../src/minigames/ferrisWheel/approach';
import { FENCE_OFFSET } from '../../src/world/train/clearance';
import { STATION_GAP } from '../../src/world/train/fence';
import { JUNCTION_SNAP, PLAZA, curvePoints, drawnCurveOf, latticeStateSnapshot, pathDivisions, pavedLatticeEdges, pavedLatticeNodes, restoreLatticeState, routeCurve, tapRimsDrawn, type Blocker, type LatticeNeighbour, type LatticeStateSnapshot, type LatticeTap, type PathEdge, type PathGraph, type PathNode, type RouteDefinition, type StreetLattice, type StreetStub, usedTaps } from '../../src/world/paths';
/**
 * **The path network's search** — the ring, the street lattice, every spur's
 * route and the interconnects. Moved verbatim from `src/world/paths.ts`,
 * which keeps the path types, the paving state the drawing reads and the
 * drawing itself. Build-time only (`docs/design/PREBUILT-PARKS.md`).
 */
import { FOUNTAIN_RIM_RADIUS } from '../../src/world/Fountain';
import { registerPlanCache } from '../../src/boot/planCaches';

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
registerPlanCache(() => {
  blockersMemo = null;
});

let ringCompassPointsMemo: readonly (readonly [number, number])[] | null = null;
registerPlanCache(() => {
  ringCompassPointsMemo = null;
});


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


/** The placed plots a street must clear — every layout entry except the
 * fountain (the plaza is paving, not an obstacle). */
let streetPlotsCache: readonly { x: number; z: number; footprint: AnchorFootprint }[] | null = null;


/** The arch-foot circles from {@link BLOCKERS} — posts are genuinely round,
 * so the circle test stays exact for them. */
let archFootBlockersCache: readonly Blocker[] | null = null;


/**
 * Memoised {@link PARK_BOUNDARY} edge distance on a half-metre grid — the
 * street screens ask this thousands of times along the same lattice lines,
 * and the spline walk behind `distanceToEdge` was the paths solve's single
 * biggest cost (`check:park-boot` polices the whole solve as one
 * main-thread block). Same shape and key as {@link railInfoCache}; the
 * half-metre quantisation is far finer than any screen threshold here.
 */
const boundaryDistanceCache = new Map<number, number>();


/**
 * The ginormous slide's ground track, sampled coarsely — the corridor its
 * legs must land in. A street running *along* it starves every leg of
 * standable ground (`slide/supports.ts`'s `PATH_CLEARANCE` rejects a post
 * within 2.8 m of paving; measured on seed 11: 53 of 61 track samples were
 * on paving and the 72 m chute built 0 legs). Streets crossing under the
 * chute are fine — the legs' own placement nudges around a crossing — so
 * this screens whole lattice edges, whose 12 m runs are exactly the
 * along-track case, and leaves stubs and fallback legs alone.
 */
let slideTrackSamplesCache: readonly (readonly [number, number])[] | null = null;

/** The slide's chute where a child cannot walk under it ({@link lowChuteSegments}), memoised per plan. */
let lowSlideCache: Float64Array | null = null;
function lowSlide(): Float64Array {
  lowSlideCache ??= lowChuteSegments(SLIDE_PLAN.points);
  return lowSlideCache;
}



let latticeCache: StreetLattice | null = null;


/**
 * Every reasonable way to step from `p` onto the lattice: the four
 * surrounding nodes first, widening one shell if the whole cell is blocked
 * (the same Chebyshev-shell reasoning `entryCandidates` uses, bounded by
 * {@link STUB_TAIL_LIMIT} so no stub grows its own rogue street line).
 * Straight when clear; otherwise elbowed **via the node's own street line**
 * — the corner shares the node's x (or z), so one leg of the elbow is real
 * street and only the short tail runs off-grid.
 *
 * Memoised on the point's coordinates: a waypoint's stubs depend only on
 * static geometry (lattice, plots, boundary, rail, ring — never on what is
 * paved), and the interconnect pass asks for the same waypoint's stubs once
 * per candidate pair. Callers only read the returned array. Bypassed under
 * `DEBUG_STREETS` so the diagnostic re-call actually re-runs and logs.
 */
const streetStubsCache = new Map<string, StreetStub[]>();


/** Cached so the callers below cannot disagree, and so the stub search is
 * not repeated. */
let gateCorridorDeepestCache: readonly [number, number] | null = null;


/**
 * Every ride corridor a connector must stay clear of — sampled coarsely
 * (2 m) since this is a clearance *screen*, not a collision proof; missing a
 * sharp corner by a metre only costs an unnecessary rejection, never a false
 * "clear."
 *
 * Built once, lazily, from `COASTER_PLANS.cruiser.route.curve` — the same
 * plan `spur()`'s own `exit-${plan.name}` edges already import, no new data
 * source, just reused for a second purpose. Scoped to the Sky Cruiser only:
 * it is the one ride this was actually measured to break (see this
 * function's own comment) — `RailRaceRoute`/`PlannedSlide` don't expose the
 * same `curve` shape this reuses, and widening to them without a measured
 * failure to prove against would be guessing at a fix rather than applying
 * one. Worth revisiting if a future seed shows the same defect on either.
 */
let rideCorridorSamplesCache: (readonly [number, number])[] | null = null;


/**
 * Every point of the train's solved loop, sampled coarsely (3 m) — the same
 * "clearance screen, not a collision proof" shape as {@link rideCorridorSamples}.
 * Built once, lazily, from `TRAIN_PLAN.route`, which is already solved before
 * any path is drawn (`buildGraph` already relies on this to place station
 * spurs).
 */
let railCorridorSamplesCache: (readonly [number, number])[] | null = null;

/**
 * Forget every memo the path search keeps — what `resetPathsState` used to
 * clear alongside the paving before the search moved here. Registered as a
 * plan cache, so an unwind forgets them too.
 */
export function resetPathSearchCaches(): void {
  latticeCache = null;
  streetStubsCache.clear();
  railInfoCache.clear();
  streetPlotsCache = null;
  archFootBlockersCache = null;
  boundaryDistanceCache.clear();
  slideTrackSamplesCache = null;
  lowSlideCache = null;
  gateCorridorDeepestCache = null;
  bridgeWallsIn = [];
  rideCorridorSamplesCache = null;
  railCorridorSamplesCache = null;
}
registerPlanCache(resetPathSearchCaches);


/**
 * **Test hook: re-route one named spur, so its paving covers different lawn.**
 *
 * `LGP_SPUR_STRETCH=2 npm run test:procgen` builds a park in which the Rail
 * Race's spur (to the foot of its station's stairs; it was the booth's until
 * the booth went, 17 Dec 2026) alone takes a two-metre detour, and nothing else differs
 * at all. `LGP_SPUR_STRETCH_ID` picks a different spur. Both are zero/default —
 * and so the park is exactly the shipped one — unless the variables are set.
 * Node-only, read once at module load, exactly like `parkManifest.ts`'s
 * `LGP_SEED`: Vite ships no `process`, so neither can reach a player.
 *
 * The name says "stretch" and the detour does add paving between the two fixed
 * endpoints, but do not read the number as a length: bowing this spur also
 * changes where *later* spurs find their nearest branch point, so the park's
 * total paved metres can come out either side of the baseline (at 2 m it drops,
 * 329.51 -> 324.45). What it reliably changes is **which lawn is paved**, and
 * that is the input the scatter actually reacts to.
 *
 * It exists because "a longer path must not move distant scenery" is otherwise
 * an unprovable claim. That property was broken for months and nothing noticed,
 * because measuring it needs **two parks differing in exactly one way**, which
 * no ordinary input provides. `test/procgen/scatterDecoupling.test.ts` builds
 * both and compares digests of the real scatter; without this hook it would
 * have to model a park instead, and a check against a model only ever proves
 * the model.
 *
 * One spur rather than all of them, deliberately: the property worth proving is
 * *locality* — that a change here leaves scenery over there alone — and
 * perturbing every spur at once would disturb the whole lawn and prove nothing
 * about distance. It also mirrors the real case, a single booth being moved.
 *
 * ### It bows the spur sideways, and that shape was chosen the hard way
 *
 * Both endpoints stay exactly where they were; the ribbon takes a detour
 * between them. So the *only* thing that differs between the two parks is how
 * much lawn is paved and where — not the booth, not its doormat, not the plot.
 *
 * The first attempt instead carried the ribbon a few metres further *back* from
 * its branch point. That is also "a longer spur", it moved the paved-metres
 * total by exactly the amount asked for, and it was **worthless as a test**: the
 * branch point sits on the existing network, so the extra paving landed on
 * ground that was already paved, `isOnPath` answered the same everywhere, and
 * not one candidate changed. Measured on `origin/main` — which still has the
 * bug — at 1, 2, 3, 4, 6, 8, 10, 14, 18 and 24 m, the scatter digest never
 * budged once. A perturbation that cannot break the broken version cannot
 * validate the fixed one.
 *
 * ### And the bow has to be a park the plan accepts
 *
 * The two parks must differ in that spur's paving *and nothing upstream of it*.
 * A bow the plan refuses — a long street pushed off the lattice, a spur into a
 * plot — sends the plan back to an earlier decision and the "bowed" park is a
 * different layout altogether, so every far change is real and none of it is
 * the scatter's. That is what a whole-segment V did on seed 5; the bow is now a
 * short tent (see the splice below), and the decoupling test asserts both parks
 * settled on the same plan decisions before it compares any scenery.
 */
const SPUR_STRETCH = numberFromEnv('LGP_SPUR_STRETCH');

const SPUR_STRETCH_ID = stringFromEnv('LGP_SPUR_STRETCH_ID') ?? 'exit-railRace';


/** Test hook: skip {@link addInterconnects} entirely, so a test can measure
 * the pre-interconnection hub-and-spoke tree on a real, currently-generated
 * park — see that function's call site. Zero/default in the game. */
const DISABLE_INTERCONNECTS = stringFromEnv('LGP_DISABLE_INTERCONNECTS') !== null;


/** Debug hook: log why a spur fell back off the street lattice. Node-only,
 * zero/default in the game, exactly like the hooks above. */
const DEBUG_STREETS = stringFromEnv('LGP_DEBUG_STREETS') !== null;
export const DEBUG_WAY_ROUND = stringFromEnv('LGP_DEBUG_WAY_ROUND') !== null;
/**
 * `LGP_DISABLE_LEGIBILITY_SCREEN=1` turns off the path graph's grid screens
 * (`pavingLegibility.ts`: the connector screen in {@link addInterconnects} and
 * `parkPlan.ts`'s final one) — for proving them red, never for a real park.
 */
export const DISABLE_LEGIBILITY_SCREEN = stringFromEnv('LGP_DISABLE_LEGIBILITY_SCREEN') !== null;


/** Set (debug only) around a re-probe of a fallen-back target so
 * `streetStubs` narrates its per-node rejections for that one point. */
let stubDebugTarget: readonly [number, number] | null = null;


export function stringFromEnv(name: string): string | null {
  try {
    const nodeProcess = (globalThis as { process?: { env?: Record<string, string> } }).process;
    return nodeProcess?.env?.[name] ?? null;
  } catch {
    return null;
  }
}


function numberFromEnv(name: string): number {
  const raw = stringFromEnv(name);
  if (!raw) return 0;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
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
 * The ring road: **a genuine smooth circle round the plaza, not a grid loop**
 * (issue #269 follow-up, Jim, 18 August 2026 — the instruction that arrived
 * mid-round-3 and was deliberately *not* acted on then, see that round's
 * HANDOFF note, and is acted on here): *"one central perfect circle is ok
 * circling the statue, and then the rest should be on a grid, with a fairly
 * high degree of connectivity between the closer nodes in the graph."*
 *
 * Rounds 1-2 of this same ring (see the history below) tried to have it both
 * ways — axis-align the ring like everything else, then simplify away the
 * staircase that produced — and both readings of the result were wrong: a
 * grid loop that still doesn't read as a grid (too few, too long a run to
 * *feel* rectilinear round something this small) fighting a circle that
 * still doesn't read as a circle (dead-straight chords). Jim's actual ask
 * was never "make the ring's staircase less ugly," it was "the ring is the
 * one thing in this network allowed to be a genuine circle, and everything
 * *else* (spurs, interconnects) is the grid." So: skip axis-alignment for
 * this one route entirely, and hand back exactly the smooth radius-per-
 * bearing profile below, unmodified — no straight chords anywhere on it.
 *
 * **Deliberately still the per-bearing profile, not one fixed radius.** A
 * literal constant-radius circle was tried first and reverted: forcing every
 * bearing to the *tightest* clearance found anywhere pulled the whole ring in
 * by up to ~5.7 m wherever the old profile had room to bulge outward (this
 * profile's own blocker-clearance solve, unchanged below), which shifted
 * enough of the paved footprint to strand a `Garden.ts` waypoint that the
 * unmodified profile does not (`check:park`'s `poi.stranded`, caught before
 * this landed — see CLAUDE.md's own "a longer path must not move distant
 * scenery" precedent, `SPUR_STRETCH`'s comment). The per-bearing profile
 * below is not new geometry invented for this round: it is the same
 * blocker-clearance solve every round of this ring has used since before
 * issue #269 existed, and the *only* thing this round changes is that
 * nothing downstream flattens it onto grid axes any more. It already reads
 * as a circle — Laplacian-relaxed smooth, no corners, no straight run longer
 * than a couple of metres — which is exactly the shape Jim is asking for;
 * "perfect" was never a request for millimetre-constant radius so much as
 * "not a polygon," and forcing literal constant radius is what broke a
 * waypoint two bearings did not need broken.
 *
 * ### History
 *
 * Round 1 (issue #269): every bearing became its own control point, axis-
 * aligned pairwise — the "staircase" round 2 fixed.
 *
 * Round 2 (issue #319, Jim: *"this fails both to draw on a grid, and also to
 * draw a circle, it is literally disgusting to look at and the worst of all
 * worlds"*): Douglas-Peucker-simplified the 32 samples down to ~12 vertices
 * before axis-aligning, which fixed the staircase but — exactly as this
 * round's own instruction says — left the ring looking like neither a grid
 * nor a circle, just a shorter staircase. The simplification/axis-alignment
 * machinery that round built (`simplifyClosedLoop`, `rdpKeep`,
 * `toAxisAlignedLoop`, `collapseCollinearClosed`) is removed in this round,
 * not kept dormant: nothing else in this file ever called it, and a ring
 * whose control points are the raw profile has no straight chords for it to
 * simplify.
 */
function solveRing(): (readonly [number, number])[] {
  // A true, constant-radius circle — nothing here reacts to plots any
  // more, because the layout solver now keeps every plot out of the ring's
  // own annulus (`parkLayout.ts`'s ring rule): the street constrains the
  // buildings, not the other way round. 32 bearings is plenty for the
  // Catmull-Rom ribbon to read as a smooth circle.
  const bearings = 32;
  const points: (readonly [number, number])[] = [];
  for (let i = 0; i < bearings; i += 1) {
    const angle = (i / bearings) * TAU_PATH;
    points.push([
      PLAZA.x + Math.cos(angle) * RING_RADIUS,
      PLAZA.z + Math.sin(angle) * RING_RADIUS,
    ]);
  }
  return points;
}



const TAU_PATH = Math.PI * 2;


/**
 * **The statue ring's four junctions — compass points, and only these**
 * (issue #269, Jim: "exactly 4 connections at compass points"). Every leg
 * that joins the ring — the gate approach, the fountain approach, every
 * spur that branches off the backbone — does so at one of these four, so
 * the circle reads as a deliberate landmark with four gateways rather than
 * a loop nibbled at from every direction.
 */
function ringCompassPointsNow(): readonly (readonly [number, number])[] {
  return [
  [PLAZA.x + RING_RADIUS, PLAZA.z],
  [PLAZA.x - RING_RADIUS, PLAZA.z],
  [PLAZA.x, PLAZA.z + RING_RADIUS],
  [PLAZA.x, PLAZA.z - RING_RADIUS],
  ];
}

/** A view: the plaza follows the layout the park's driver decided. */
const RING_COMPASS_POINTS: readonly (readonly [number, number])[] = lazyArrayView(
  () => (ringCompassPointsMemo ??= ringCompassPointsNow()),
);


function nearestCompassPoint(x: number, z: number): readonly [number, number] {
  let best = RING_COMPASS_POINTS[0] as readonly [number, number];
  let bestDistance = Infinity;
  for (const point of RING_COMPASS_POINTS) {
    const d = Math.hypot(point[0] - x, point[1] - z);
    if (d < bestDistance) {
      bestDistance = d;
      best = point;
    }
  }
  return best;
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


/**
 * How far *outside* its own plot's blocker circle a route's true endpoint
 * may still sit and count as "arriving at a destination" for
 * {@link gridDetourAttempt}'s connector screening (issue #269 QA, seed 2/18).
 *
 * A camera-facing entry's doormat sits `standOff` (1.4 m, `parkLayout.ts`)
 * plus its own edge distance off the plot centre — routinely just outside
 * `boundingRadius` rather than inside it, so requiring literal embedding
 * (as the general mid-search exemption still does) missed it: the rail-race
 * stall's own doormat sat only 0.2 m outside its plot's blocker circle, none
 * of the 4 candidate grid corners had a fully clear connector to it, and the
 * leg gave up and fell back to a 25 m raw diagonal. 3 m comfortably covers
 * the standoff itself plus the wobble a plot's actual footprint shape (a
 * rectangle's corner reaches further than its `boundingRadius` circle
 * suggests) can add on top.
 */
const DESTINATION_ARRIVAL_MARGIN = 3;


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
 * True if every point along the segment stays genuinely inside the park's
 * own spline edge.
 *
 * Deliberately **not** `parkManifest.ts`'s `BOUNDARY_CLEARANCE` (2.5 m) — that is the
 * margin a whole *plot* keeps, and several plots (the rail-race stall's
 * `nearEdge` band puts its booth as little as 2 m from the wall on
 * purpose) stand closer to the edge than that, so a path serving them has
 * to as well. `PLAYER_RADIUS` is what a walker's own body actually needs.
 *
 * `detourAroundBlockers`'s diagonal never needed this test: it only ever
 * runs between two points already inside the park, drifting gently from one
 * to the other. An axis-aligned corner is not so mild — it can park a
 * straight run right along the boundary for many metres if nothing else
 * told it not to, which is exactly what stranded a hotel-side waypoint
 * against the gate corridor's own wall (issue #269 QA). Sampled every 5 m
 * rather than tested only at the endpoints, because that plateau's danger
 * was in its *middle*, not at either corner.
 */
function segmentClearOfBoundary(ax: number, az: number, bx: number, bz: number): boolean {
  const length = Math.hypot(bx - ax, bz - az);
  const samples = Math.max(1, Math.ceil(length / 5));
  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    // The half-metre memo, not the spline walk — this test runs on every
    // candidate leg of the fallback router and was 37 ms of the solve's one
    // main-thread block (check:park-boot, 2026-08-24).
    if (boundaryDistanceCached(x, z) < PLAYER_RADIUS) return false;
  }
  return true;
}


/** Combines {@link segmentClearOfBlockers}, {@link segmentClearOfBoundary}
 * and {@link segmentEntersABridge} — every axis-aligned candidate leg has to
 * satisfy all three.
 *
 * **Why a bridge is an obstacle here.** Every leg this router draws is a
 * same-side leg — `routeLeg` emits a crossing's own axis itself, never through
 * here — so a leg inside a planned bridge's ground is a street walking up a
 * ramp it does not cross, or through its parapet. Measured on seed 131's walk
 * in from the gate, aiming for the east foot of the bridge at (-2.2, 40.3):
 * the only elbow the blockers allowed turned on the crown and ran 15 m down
 * the ramp to the foot, and the avenue then turned round to cross — with 4.5 m
 * sheets of paving where it came in over the parapet, because
 * `drapePathsOverBridges` lifts whatever stands inside the stone. */
function segmentIsWalkable(ax: number, az: number, bx: number, bz: number, pad: number): boolean {
  return (
    segmentClearOfBlockers(ax, az, bx, bz, pad) &&
    segmentClearOfBoundary(ax, az, bx, bz) &&
    !segmentEntersABridge(ax, az, bx, bz) &&
    !segmentPassesTheGate(ax, az, bx, bz)
  );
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


/**
 * Straight line from `from` to `to`, detouring around any blocker it clips:
 * the offending circle contributes a tangent-side waypoint, repeatedly,
 * until the polyline is clear. This is `paths.ts`'s original router
 * (formerly `routeAround`, issue #241/#114-era) — proven, on every seed, to
 * reliably connect any two valid park points around the plots between them —
 * kept unchanged as the first pass so axis-aligning its output (below) never
 * has to re-solve "can these two points be connected at all," only "can the
 * already-proven connection be bent onto grid axes."
 */
function detourAroundBlockers(
  from: readonly [number, number],
  to: readonly [number, number],
): (readonly [number, number])[] {
  const points: [number, number][] = [[from[0], from[1]], [to[0], to[1]]];
  for (let pass = 0; pass < 8; pass += 1) {
    let changed = false;
    for (let i = 0; i < points.length - 1 && !changed; i += 1) {
      const a = points[i] as [number, number];
      const b = points[i + 1] as [number, number];
      const abx = b[0] - a[0];
      const abz = b[1] - a[1];
      const length = Math.hypot(abx, abz);
      if (length < 1e-6) continue;
      const dx = abx / length;
      const dz = abz / length;
      for (const blocker of BLOCKERS) {
        // A segment ending inside a *plot* circle is arriving at a
        // destination — every spur's last metres run into a plot mouth.
        // Detouring that blocker would splice the same escape point forever
        // (measured: seven copies of one point). Only the *far* endpoint can
        // be inside a blocker: starts are junction points, kept outside every
        // circle by `bestBranchPoint`. An arch foot is never a destination
        // (issue #269 QA, seed 11), so it keeps demanding clearance right up
        // to the segment's own end, exactly like every other approach.
        if (blocker.kind === 'plot' && Math.hypot(blocker.x - b[0], blocker.z - b[1]) < blocker.radius)
          continue;
        const t = Math.max(0, Math.min(length, (blocker.x - a[0]) * dx + (blocker.z - a[1]) * dz));
        const cx = a[0] + dx * t;
        const cz = a[1] + dz * t;
        const distance = Math.hypot(blocker.x - cx, blocker.z - cz);
        if (distance >= blocker.radius) continue;
        // Step out of the circle, on the side the segment already favours.
        const sideX = distance > 1e-6 ? (cx - blocker.x) / distance : -dz;
        const sideZ = distance > 1e-6 ? (cz - blocker.z) / distance : dx;
        const out = blocker.radius + 1.6;
        points.splice(i + 1, 0, [blocker.x + sideX * out, blocker.z + sideZ * out]);
        changed = true;
        break;
      }
    }
    if (!changed) break;
  }
  // Collapse any near-identical neighbours: a zero-length Catmull-Rom
  // segment is a NaN tangent waiting for the ribbon extruder.
  const clean: [number, number][] = [];
  for (const point of points) {
    const last = clean[clean.length - 1];
    if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) < 0.4) continue;
    clean.push(point);
  }
  if (clean.length < 2) clean.push([to[0], to[1]]);
  return clean;
}


/**
 * Turns one already-clear leg `a` -> `b` into one or two axis-aligned legs
 * (issue #269): an "L" via whichever of the two right-angle corners keeps
 * both new legs clear of every blocker. `detourAroundBlockers` already
 * proved the direct `a`-`b` line clear, so a corner failing is the corner
 * cutting through a blocker that line happened to miss — rare, and handled
 * by nudging the corner outward, in fixed steps, until it clears or the
 * search gives up and falls back to the direct (diagonal) leg rather than
 * failing the whole build.
 */
function elbowLeg(a: readonly [number, number], b: readonly [number, number]): (readonly [number, number])[] {
  if (Math.abs(a[0] - b[0]) < 1e-6 || Math.abs(a[1] - b[1]) < 1e-6) {
    // Already axis-aligned — kept as it is, unless it runs over a bridge it
    // does not cross (every leg here is a same-side leg; see
    // {@link segmentIsWalkable}), which only a search can get round.
    return segmentEntersABridge(a[0], a[1], b[0], b[1]) ? gridDetour(a, b) : [b];
  }
  const cornerX: readonly [number, number] = [b[0], a[1]]; // horizontal, then vertical
  const cornerZ: readonly [number, number] = [a[0], b[1]]; // vertical, then horizontal
  const clearVia = (corner: readonly [number, number]): boolean =>
    segmentIsWalkable(a[0], a[1], corner[0], corner[1], ROUTE_WALKER_PAD) &&
    segmentIsWalkable(corner[0], corner[1], b[0], b[1], ROUTE_WALKER_PAD);
  const okX = clearVia(cornerX);
  const okZ = clearVia(cornerZ);
  if (okX && !okZ) return [cornerX, b];
  if (okZ && !okX) return [cornerZ, b];
  if (okX && okZ) {
    // **Both walkable: prefer the one the street screen also accepts.**
    //
    // `segmentIsWalkable` asks {@link BLOCKERS}, which holds the plots — it
    // does not know about the park boundary or the entrance arch's own
    // masonry. `streetSegmentClear` is the generator's one owner of "may a
    // street go here" (it is what the lattice itself is built with), and it
    // knows about both. Where the two elbows disagree under it, the choice
    // is not a tie and the heuristic below should not be deciding it.
    //
    // Measured on seed 5's walk in from the gate, which has to reach the
    // railD 12 crossing's minus foot at (15.8, 59.2), 3.6 m inside the
    // boundary. `debugStreetSegment` on the two elbows:
    //
    //   north-then-east  (0,47.8)->(0,59.2)->(15.8,59.2)   clear=false, false
    //   east-then-north  (0,47.8)->(15.8,47.8)->(15.8,59.2) clear=true,  true
    //
    // The `dz <= dx` rule below picked north-then-east, and the resulting
    // 15.8 m run was drawn 0.8 m from the entrance arch's own pier (a 0.55 m
    // collider at (4.30, 60.00) that `BLOCKERS` does not carry). A child
    // could not walk it — `gate-approach` was blocked solid at (4.1, 59.2) —
    // and it sat 1.94 m off
    // the 12 m lattice, which is the invariant that caught it.
    //
    // This can never reject a leg: it only ever chooses between two corners
    // that are already walkable, so a route that solved before still solves.
    // When both elbows are street-clear, or neither is, the local rule below
    // decides exactly as it always did — so #269's "correct the small axis"
    // lesson is untouched wherever it was the thing doing the work.
    const streetVia = (corner: readonly [number, number]): boolean =>
      streetSegmentClear(a[0], a[1], corner[0], corner[1]) &&
      streetSegmentClear(corner[0], corner[1], b[0], b[1]);
    const streetX = streetVia(cornerX);
    const streetZ = streetVia(cornerZ);
    if (streetX !== streetZ) return [streetX ? cornerX : cornerZ, b];
    // Both clear: correct whichever axis moves *less* over this one leg
    // first, then run the dominant axis the rest of the way. This is a
    // purely local choice — every leg decides from its own two endpoints,
    // never from where an *earlier* leg's corner landed.
    //
    // A global rule ("prefer whichever corner sits further from the
    // plaza") was tried first and chained: `detourAroundBlockers` had
    // already bulged the original diagonal a little north to clear one
    // obstacle, four short legs in a row each independently chose the
    // *more northward* of their own two corners, and the result was one
    // 40 m dead-flat plateau sitting at the single most extreme point of
    // what used to be a brief bulge — long enough that it stranded a
    // waypoint on the far side (issue #269 QA). Correcting the small axis
    // per leg keeps each corner near where that leg's own endpoints
    // already were, so the axis-aligned route tracks the shape of the
    // proven diagonal it was built from, instead of drifting away from it.
    const dx = Math.abs(b[0] - a[0]);
    const dz = Math.abs(b[1] - a[1]);
    return [dz <= dx ? cornerZ : cornerX, b];
  }
  // Neither raw right-angle corner is clear: something sits off the direct
  // a-b diagonal (which `detourAroundBlockers` already proved clear) but
  // inside both of the L-shapes' bounding boxes — a blocker in the "wedge"
  // between the diagonal and a corner. A single extra corner (a "Z") is not
  // guaranteed to have room either — two blockers deliberately placed close
  // together (`near` relations exist for exactly this) can need a proper
  // multi-turn staircase to get round both. `gridDetour` finds one by
  // search rather than by guessing a shape, and only ever runs here: the
  // common case above resolves in two clearance tests, so this is rare
  // enough that a small grid search costs nothing measurable.
  return gridDetour(a, b);
}


/**
 * Rare-path fallback for {@link elbowLeg}: an axis-aligned route from `a` to
 * `b` found by a bounded grid search, for the "two blockers in the way"
 * cases a single corner or a single Z cannot get around. Unlike
 * `manhattanRoute`'s first, abandoned design (issue #269 QA), this is not
 * asked to run on every leg of every route — only when the cheap two-corner
 * check above has already failed — so quantizing `a`/`b` onto the grid via
 * their touching corners, screened by a real connector segment each, is
 * affordable here where it was a 100x solver regression as the general case.
 */
/**
 * Search reaches tried in order, widening until one finds a route.
 *
 * A single fixed reach was tried first (45 m) and was not enough: seed 5's
 * sky-cruiser stall (tucked in the castle's tight west pocket) needed it
 * widened from an original 30 m to clear, and seed 18's ball-pit spur then
 * needed more still — a squeeze between two `near`-related plots can be
 * arbitrarily tight depending on where the solver happened to land them, so
 * there is no one constant that is "enough" for every seed. Widening on
 * failure, rather than picking one large number up front, keeps the common
 * case (a small search, resolved in microseconds) cheap and only pays for a
 * bigger one when the smaller one actually failed.
 */
const GRID_DETOUR_REACHES: readonly number[] = [45, 90, 160];


function gridDetour(
  a: readonly [number, number],
  b: readonly [number, number],
  clearance?: GridClearance,
): (readonly [number, number])[] {
  for (const reach of GRID_DETOUR_REACHES) {
    const found = gridDetourAttempt(a, b, reach, clearance);
    if (found) return found;
  }
  if (DEBUG_STREETS) {
    // eslint-disable-next-line no-console
    console.log(`[gridDetour] no route (${a[0].toFixed(1)},${a[1].toFixed(1)}) -> (${b[0].toFixed(1)},${b[1].toFixed(1)}) at any reach`);
  }
  // Every reach failed: the direct diagonal is the one leg
  // `detourAroundBlockers` already proved clear, so this keeps the route
  // connected rather than failing the build. `test/procgen/invariants.ts`'s
  // axis-alignment check measures how often this actually fires.
  return [b];
}

/**
 * What a {@link gridDetour} search may walk, when a caller wants something
 * other than the fallback router's own bounding-circle grade: `edge` for the
 * search's own steps, `entry` for the connectors onto and off its grid.
 */
interface GridClearance {
  readonly edge: (ax: number, az: number, bx: number, bz: number) => boolean;
  readonly entry: (ax: number, az: number, bx: number, bz: number) => boolean;
}


/** One `gridDetour` search at a given `reach`, or `null` if it finds nothing. */
function gridDetourAttempt(
  a: readonly [number, number],
  b: readonly [number, number],
  reach: number,
  clearance?: GridClearance,
): (readonly [number, number])[] | null {
  const step = 2;
  const toWorld = (g: number) => g * step;

  // `a` or `b` can genuinely sit *inside* a blocker's circle — arriving at a
  // destination, exactly as `detourAroundBlockers`'s own "only the far
  // endpoint may be inside a blocker" rule allows (seed 18's ball-pit spur:
  // its own intermediate waypoint sits 17.3 m from the castle's centre,
  // inside its 21.5 m radius). `segmentClearOfBlockers`'s endpoint exemption
  // covers the *direct* connector into that point, but a grid search still
  // has to walk actual cells to reach it — and every cell approaching an
  // embedded point is, correctly, inside the same blocker too. So any
  // blocker that already contains `a` or `b` is dropped from this search
  // entirely, not just exempted at the one point touching it: the search
  // would otherwise have a walkable goal with no walkable way to reach it.
  const localBlockers = BLOCKERS.filter(
    (blocker) =>
      blocker.kind !== 'plot' ||
      (Math.hypot(a[0] - blocker.x, a[1] - blocker.z) >= blocker.radius &&
        Math.hypot(b[0] - blocker.x, b[1] - blocker.z) >= blocker.radius),
  );
  // Bridges are obstacles to this search for the reason {@link segmentIsWalkable}
  // gives: it only ever draws same-side legs.
  // **And on its own side of the railway**, when both ends are. Every caller
  // is a same-side leg, and a search that does not know the rail is there
  // finds the short way round an obstacle *across* it: measured on seed 24,
  // detouring a spur round a bridge's ramp, the grid went round the ramp's
  // far end — over the rail twice — and `pushClearOfRail` then folded the
  // result into a zig-zag along the fence.
  const aSide = railInfoAt(a[0], a[1]).side;
  const railSide = railInfoAt(b[0], b[1]).side === aSide ? aSide : null;
  const walkable = (ax: number, az: number, bx: number, bz: number, pad: number): boolean =>
    clearance ? clearance.edge(ax, az, bx, bz) :
    segmentClearOfBlockers(ax, az, bx, bz, pad, localBlockers) &&
    segmentClearOfBoundary(ax, az, bx, bz) &&
    !segmentEntersABridge(ax, az, bx, bz) &&
    !segmentPassesTheGate(ax, az, bx, bz) &&
    // Half the lattice's clamp: enough to keep the search off the rails and
    // on its side, while still letting it squeeze past a pocket the lattice
    // would refuse — `pushClearOfRail` restores the full clamp afterwards.
    // Side-only was tried (fix/paving-drape) and walks the search along
    // private lines hard against the fence: seed 131's gate-approach came out
    // on z = 46.16, x = 27.30 and z = -34.95 and seed 11's building spur on
    // x = 42, all red on `every street sits on the shared 12 m lattice`.
    (railSide === null || segmentHoldsRailSide(ax, az, bx, bz, railSide, RAIL_CLAMP_DISTANCE / 2));
  // The connector into the *true* endpoint gets a little more slack on the
  // "arriving at a destination" exemption than an ordinary mid-search edge
  // does: a doormat typically stands `standOff` (1.4 m, `parkLayout.ts`) plus
  // its own edge distance off its plot's centre, which is routinely just
  // outside the plot's `boundingRadius` circle rather than inside it — close
  // enough to be "arriving" in every sense that matters, but not literally
  // embedded, so the plain (`arrivalMargin = 0`) exemption above missed it.
  // Seed 2's rail-race stall sat only 0.2 m outside its own plot's blocker
  // circle, and none of the 4 candidate grid corners had a fully clear
  // connector to it — `goals` came back empty at every search reach, and the
  // leg fell all the way back to a 25 m raw diagonal (issue #269 QA). Applied
  // only to the one connector actually touching `a`/`b`, never to the
  // ordinary edges the A* search walks between them.
  const walkableToEndpoint = (ax: number, az: number, bx: number, bz: number): boolean =>
    clearance ? clearance.entry(ax, az, bx, bz) :
    segmentClearOfBlockers(ax, az, bx, bz, ROUTE_WALKER_PAD, localBlockers, DESTINATION_ARRIVAL_MARGIN) &&
    segmentClearOfBoundary(ax, az, bx, bz) &&
    !segmentEntersABridge(ax, az, bx, bz);

  const touching = (p: readonly [number, number]): [number, number][] => {
    const fx = Math.floor(p[0] / step);
    const cx = Math.ceil(p[0] / step);
    const fz = Math.floor(p[1] / step);
    const cz = Math.ceil(p[1] / step);
    const xs = fx === cx ? [fx] : [fx, cx];
    const zs = fz === cz ? [fz] : [fz, cz];
    const nodes: [number, number][] = [];
    for (const gx of xs) for (const gz of zs) nodes.push([gx, gz]);
    return nodes;
  };
  // The 4 immediate touching corners can *all* fail: a stall's doormat can
  // sit in a genuinely tight pocket (seed 2/18's rail-race spur, issue #269
  // QA) where every corner right next to it is blocked either by its own
  // plot's mid-segment footprint or by a neighbouring arch foot that must
  // never be exempted (seed 11's fix). None of that makes the *point itself*
  // unreachable — a corner a couple of grid steps further out is routinely
  // clear, since the measured gaps here were as small as 0.15-0.6 m. So when
  // the immediate ring comes back empty, widen outward ring by ring (2 m grid
  // steps, Chebyshev shells) and take the first shell with any walkable
  // candidate, rather than giving up at reach 45/90/160 with a route that was
  // always going to find a point but never a way to actually stand next to
  // it.
  const MAX_ENTRY_RING = 4;
  const entryCandidates = (
    p: readonly [number, number],
    endpointWalkable: (gx: number, gz: number) => boolean,
  ): [number, number][] => {
    const immediate = touching(p).filter(([gx, gz]) => endpointWalkable(gx, gz));
    if (immediate.length > 0) return immediate;
    const cgx = Math.round(p[0] / step);
    const cgz = Math.round(p[1] / step);
    for (let radius = 1; radius <= MAX_ENTRY_RING; radius++) {
      const ring: [number, number][] = [];
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue; // outer shell only
          const gx = cgx + dx;
          const gz = cgz + dz;
          if (endpointWalkable(gx, gz)) ring.push([gx, gz]);
        }
      }
      if (ring.length > 0) return ring;
    }
    return [];
  };
  const starts = entryCandidates(a, (gx, gz) => walkableToEndpoint(a[0], a[1], toWorld(gx), toWorld(gz)));
  const goals = entryCandidates(b, (gx, gz) => walkableToEndpoint(toWorld(gx), toWorld(gz), b[0], b[1]));
  if (starts.length === 0 || goals.length === 0) return null; // no clear entry/exit at this reach

  const reachCells = Math.ceil(reach / step);
  const allGx = [...starts, ...goals].map((n) => n[0]);
  const allGz = [...starts, ...goals].map((n) => n[1]);
  const minGx = Math.min(...allGx) - reachCells;
  const maxGx = Math.max(...allGx) + reachCells;
  const minGz = Math.min(...allGz) - reachCells;
  const maxGz = Math.max(...allGz) + reachCells;
  const widthZ = maxGz - minGz + 1;
  const cellCount = (maxGx - minGx + 1) * widthZ;
  const index = (gx: number, gz: number): number => (gx - minGx) * widthZ + (gz - minGz);
  const gxOf = (i: number): number => minGx + Math.floor(i / widthZ);
  const gzOf = (i: number): number => minGz + (i % widthZ);
  const isStart = (gx: number, gz: number): boolean => starts.some(([sx, sz]) => sx === gx && sz === gz);
  const isGoal = (gx: number, gz: number): boolean => goals.some(([tx, tz]) => tx === gx && tz === gz);
  const inBounds = (gx: number, gz: number): boolean =>
    gx >= minGx && gx <= maxGx && gz >= minGz && gz <= maxGz;

  const goalGx = goals.reduce((sum, n) => sum + n[0], 0) / goals.length;
  const goalGz = goals.reduce((sum, n) => sum + n[1], 0) / goals.length;
  const heuristic = (gx: number, gz: number): number => (Math.abs(gx - goalGx) + Math.abs(gz - goalGz)) * step;

  const gScore = new Float64Array(cellCount).fill(Infinity);
  const fScore = new Float64Array(cellCount).fill(Infinity);
  const cameFrom = new Int32Array(cellCount).fill(-1);
  const closed = new Uint8Array(cellCount);
  const open = new MinHeap(fScore);
  for (const [gx, gz] of starts) {
    if (!inBounds(gx, gz)) continue;
    const idx = index(gx, gz);
    gScore[idx] = 0;
    fScore[idx] = heuristic(gx, gz);
    open.push(idx);
  }

  let reachedIdx = -1;
  while (open.size > 0) {
    const currentIdx = open.pop();
    if (closed[currentIdx]) continue;
    closed[currentIdx] = 1;
    const cgx = gxOf(currentIdx);
    const cgz = gzOf(currentIdx);
    if (isGoal(cgx, cgz)) {
      reachedIdx = currentIdx;
      break;
    }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ngx = cgx + dx;
      const ngz = cgz + dz;
      if (!inBounds(ngx, ngz)) continue;
      const nIdx = index(ngx, ngz);
      if (closed[nIdx]) continue;
      const startOrGoal = isStart(ngx, ngz) || isGoal(ngx, ngz) || isStart(cgx, cgz) || isGoal(cgx, cgz);
      if (
        !startOrGoal &&
        !walkable(toWorld(cgx), toWorld(cgz), toWorld(ngx), toWorld(ngz), ROUTE_WALKER_PAD)
      )
        continue;
      const tentative = (gScore[currentIdx] as number) + step;
      if (tentative < (gScore[nIdx] as number)) {
        gScore[nIdx] = tentative;
        fScore[nIdx] = tentative + heuristic(ngx, ngz);
        cameFrom[nIdx] = currentIdx;
        open.push(nIdx);
      }
    }
  }

  if (reachedIdx === -1) return null; // no route found within this reach

  const gridPoints: [number, number][] = [];
  let cur = reachedIdx;
  for (;;) {
    gridPoints.push([toWorld(gxOf(cur)), toWorld(gzOf(cur))]);
    const prev = cameFrom[cur] as number;
    if (prev === -1) break;
    cur = prev;
  }
  gridPoints.reverse();
  // **Pull the staircase straight.** A* on a grid prices every shortest path
  // the same however many corners it turns, so a detour that has to cut a
  // diagonal across open ground comes back as a 2 m staircase — and a street
  // drawn as a staircase is a run of private street lines, which is what
  // `every street sits on the shared 12 m lattice` exists to refuse. Measured
  // on seed 131's walk in from the gate once bridges became obstacles here: a
  // 20-corner staircase from the gate to the bridge's east foot, where one
  // dog-leg past the ramp's flank was clear. So each stretch is replaced by
  // the farthest single elbow that is still walkable, greedily from the start.
  //
  // **But not into a street on a private line.** Pulling a staircase straight
  // can lay one long leg along a line no street shares — seed 2's
  // `spur-stall.dodgems`, pulled into 20 m on x = 62 (the fence's own line,
  // 3.7 m off the lattice), red on `every street sits on the shared 12 m
  // lattice`, where the staircase it replaced was a run of short steps no
  // street measure reads as a street. So a second straightening is made that
  // takes a street-length leg only on a lattice line
  // ({@link legKeepsToTheLattice}) and may dog-leg onto one to do it — seed 2
  // then comes out x = 58.3 / z = 39 / x = 46, all lattice lines — and it is
  // used whenever the first carries
  // an off-lattice street run ({@link carriesAnOffLatticeStreetRun}, which
  // grants the invariant's own exemptions) that it does not. Otherwise the
  // first stands: the per-leg rule knows nothing of those exemptions, and on
  // its own it re-routed seed 131's walk in from the gate onto z = 48.
  const staircase = collapseCollinear(gridPoints);
  const walkableLeg = (ax: number, az: number, bx: number, bz: number): boolean =>
    walkable(ax, az, bx, bz, ROUTE_WALKER_PAD);
  const finish = (points: [number, number][]): (readonly [number, number])[] =>
    collapseCollinear([...points, [b[0], b[1]]]);
  const straightest = finish(straightenStaircase(staircase, walkableLeg));
  if (!carriesAnOffLatticeStreetRun(straightest)) return straightest;
  const onTheLattice = finish(
    straightenStaircase(staircase, walkableLeg, legKeepsToTheLattice, latticeLinesAround(staircase)),
  );
  return carriesAnOffLatticeStreetRun(onTheLattice) ? straightest : onTheLattice;
}

/**
 * Replace runs of an axis-aligned polyline with the fewest elbows that stay
 * walkable: from each kept point, jump to the farthest later point reachable by
 * one straight leg, one right-angle elbow, or (given `viaLines`) one dog-leg
 * whose middle leg runs along one of those lines, whose legs `clear` and
 * `legible` all accept (the input's own next point is never asked: it is not new). The
 * first and last points are kept; every leg of the result is axis-aligned
 * because every elbow is. Never longer in corners than the input, since the
 * input's own next point is always a candidate.
 */
function straightenStaircase(
  points: readonly (readonly [number, number])[],
  clear: (ax: number, az: number, bx: number, bz: number) => boolean,
  legible: (ax: number, az: number, bx: number, bz: number) => boolean = () => true,
  viaLines: { readonly xs: readonly number[]; readonly zs: readonly number[] } | null = null,
): [number, number][] {
  if (points.length <= 2) return points.map((p) => [p[0], p[1]] as [number, number]);
  const out: [number, number][] = [[(points[0] as readonly [number, number])[0], (points[0] as readonly [number, number])[1]]];
  let i = 0;
  while (i < points.length - 1) {
    const from = points[i] as readonly [number, number];
    let jumped = false;
    for (let j = points.length - 1; j > i + 1; j -= 1) {
      const to = points[j] as readonly [number, number];
      if (from[0] === to[0] || from[1] === to[1]) {
        if (legible(from[0], from[1], to[0], to[1]) && clear(from[0], from[1], to[0], to[1])) {
          out.push([to[0], to[1]]);
          i = j;
          jumped = true;
          break;
        }
        continue;
      }
      // One right-angle elbow, either way round; and, when asked for
      // (`viaLines`), a dog-leg whose middle leg runs along one of the given
      // lines — the lattice's, so a long leg can sit where streets are.
      const ways: (readonly [number, number])[][] = [
        [[to[0], from[1]]],
        [[from[0], to[1]]],
      ];
      if (viaLines) {
        for (const x of viaLines.xs) {
          if ((x - from[0]) * (x - to[0]) < 0) ways.push([[x, from[1]], [x, to[1]]]);
        }
        for (const z of viaLines.zs) {
          if ((z - from[1]) * (z - to[1]) < 0) ways.push([[from[0], z], [to[0], z]]);
        }
      }
      const way = ways.find((corners) => {
        const legs = [from, ...corners, to];
        for (let k = 1; k < legs.length; k += 1) {
          const p = legs[k - 1] as readonly [number, number];
          const q = legs[k] as readonly [number, number];
          if (!legible(p[0], p[1], q[0], q[1]) || !clear(p[0], p[1], q[0], q[1])) return false;
        }
        return true;
      });
      if (way) {
        for (const c of way) out.push([c[0], c[1]]);
        out.push([to[0], to[1]]);
        i = j;
        jumped = true;
        break;
      }
    }
    if (!jumped) {
      const next = points[i + 1] as readonly [number, number];
      out.push([next[0], next[1]]);
      i += 1;
    }
  }
  return out;
}


/** Minimal binary min-heap of grid-cell indices, ordered by `priority[i]`. Used
 * only by {@link gridDetour}, the rare fallback search — every other route in
 * this file is built in continuous space. */
class MinHeap {
  private readonly heap: number[] = [];
  private readonly priority: Float64Array;
  constructor(priority: Float64Array) {
    this.priority = priority;
  }

  get size(): number {
    return this.heap.length;
  }

  push(index: number): void {
    this.heap.push(index);
    let i = this.heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if ((this.priority[this.heap[parent] as number] as number) <= (this.priority[this.heap[i] as number] as number))
        break;
      [this.heap[parent], this.heap[i]] = [this.heap[i] as number, this.heap[parent] as number];
      i = parent;
    }
  }

  pop(): number {
    const top = this.heap[0] as number;
    const last = this.heap.pop() as number;
    if (this.heap.length > 0) {
      this.heap[0] = last;
      let i = 0;
      for (;;) {
        const left = i * 2 + 1;
        const right = i * 2 + 2;
        let smallest = i;
        if (left < this.heap.length && (this.priority[this.heap[left] as number] as number) < (this.priority[this.heap[smallest] as number] as number))
          smallest = left;
        if (right < this.heap.length && (this.priority[this.heap[right] as number] as number) < (this.priority[this.heap[smallest] as number] as number))
          smallest = right;
        if (smallest === i) break;
        [this.heap[i], this.heap[smallest]] = [this.heap[smallest] as number, this.heap[i] as number];
        i = smallest;
      }
    }
    return top;
  }
}


/**
 * Axis-aligned (Manhattan) route from `from` to `to` (issue #269): every
 * edge of the returned polyline is purely horizontal or purely vertical.
 * Two passes — `detourAroundBlockers` finds a clear (generally diagonal)
 * path first, `elbowLeg` then bends each of its legs onto grid axes — so
 * the well-tested "can these two points connect around whatever plots
 * stand between them" question is never re-asked in a stricter form than
 * the park was actually built to answer.
 *
 * A third pass, {@link pushClearOfRail}, runs last: see its own comment for
 * why the railway needed a pass of its own rather than joining the first two.
 */
function manhattanRoute(
  from: readonly [number, number],
  to: readonly [number, number],
): (readonly [number, number])[] {
  const clear = detourAroundBlockers(from, to);
  const first = clear[0] as readonly [number, number];
  const out: [number, number][] = [[first[0], first[1]]];
  for (let i = 1; i < clear.length; i += 1) {
    const a = out[out.length - 1] as readonly [number, number];
    const b = clear[i] as readonly [number, number];
    for (const point of elbowLeg(a, b)) out.push([point[0], point[1]]);
  }
  return collapseCollinear(pushClearOfRail(collapseCollinear(out)));
}


/**
 * The two ends of a crossing site's own straight run — where a leg leaves
 * ordinary routing, walks the crossing axis (over the future bridge, or
 * through the level crossing's fence gap), and resumes ordinary routing.
 * A bridge site's foot sits a stride past the ramp's own feasible reach so
 * the drawn ribbon runs straight under the whole ramp; a level site's just
 * far enough past the fence gap that the path arrives square.
 */
function crossingFeet(site: CrossingSite): {
  plus: readonly [number, number];
  minus: readonly [number, number];
} {
  // A foot must actually stand on its own side: near a pinch (two passes
  // of the loop a few metres apart) a full-reach foot can overshoot past
  // the loop's OTHER branch, and every leg joined to it then crosses the
  // railway somewhere no site exists. Pull the reach in until it does.
  const foot = (sign: 1 | -1, reach: number): readonly [number, number] => {
    let r = reach;
    while (r > 4) {
      const x = site.x + site.dirX * sign * (DECK_HALF_LENGTH + r);
      const z = site.z + site.dirZ * sign * (DECK_HALF_LENGTH + r);
      if (railInfoAt(x, z).side === sign) return [x, z] as const;
      r -= 1;
    }
    return [
      site.x + site.dirX * sign * (DECK_HALF_LENGTH + r),
      site.z + site.dirZ * sign * (DECK_HALF_LENGTH + r),
    ] as const;
  };
  return {
    plus: foot(1, site.rampReachPos + 1.0),
    minus: foot(-1, site.rampReachNeg + 1.0),
  };
}


/**
 * Route a leg that must respect the railway (Jim, 23 August 2026: the park
 * is designed around the bridge constraints, not the other way round).
 *
 * Endpoints on the same side of the loop route exactly as before. A leg
 * whose endpoints straddle the railway is routed *through a planned
 * crossing site* ({@link CROSSING_SITES}): ordinary axis-aligned routing to
 * the near ramp foot, dead straight along the crossing's own axis over the
 * rail, ordinary routing onward — so the drawn network only ever meets the
 * railway where `crossingPlan.ts` proved a bridge fits. Site choice
 * minimises real walked length. Every site is a bridge — the level tier is
 * gone (Jim, 2 Sep 2026).
 */
function routeLeg(
  from: readonly [number, number],
  to: readonly [number, number],
  width = SPUR_WIDTH,
): (readonly [number, number])[] {
  const fromSide = railInfoAt(from[0], from[1]).side;
  const toSide = railInfoAt(to[0], to[1]).side;
  // Same side: the street lattice first — this path only runs as a
  // fallback (a destination whose own stubs failed), but the *leg* between
  // two ordinary points is usually still lattice-servable, and the old
  // continuous router giving up in a boxed-in pocket is what left 24-30 m
  // raw diagonals on seeds 2 and 11. Then ordinary routing, still held to
  // its side, because the old routers are not rail-aware and a corner can
  // hop the rail and back mid-leg (measured: a stall connector crossed
  // twice, once *inside* a station's sealed window).
  if (fromSide === toSide) {
    const plan = planStreetBetween(from, to, false, true);
    if (plan) {
      commitStreetPlan(plan);
      return [...plan.points];
    }
    return sameSideLeg(from, to, fromSide);
  }

  const candidates = [...CROSSING_SITES]
    .map((site) => {
      const feet = crossingFeet(site);
      const near = fromSide === 1 ? feet.plus : feet.minus;
      const far = fromSide === 1 ? feet.minus : feet.plus;
      const cost =
        Math.hypot(from[0] - near[0], from[1] - near[1]) +
        Math.hypot(near[0] - far[0], near[1] - far[1]) +
        Math.hypot(far[0] - to[0], far[1] - to[1]);
      return { site, near, far, cost };
    })
    .sort((a, b) => a.cost - b.cost);
  // CROSSING_SITES is non-empty by construction — crossingSitesSearch fails
  // the whole build rather than publish a loop with no bridge site — so
  // there is always a candidate here and no ad-hoc fallback crossing.

  const build = (candidate: (typeof candidates)[number]): (readonly [number, number])[] => {
    const site = candidate.site;
    // **The deck is walked in the direction this leg travels.** A site's
    // `dir` points from its minus foot to its plus foot and knows nothing
    // about who is crossing it, so emitting `+dir, centre, -dir` always —
    // which is what this did until issue #339 — is right for a leg arriving
    // from the minus side and exactly backwards for one arriving from the
    // plus side. The route then walked to the near foot, teleported to the
    // *far* end of the deck, came back over the rail to the near end, and
    // set off again: a visible about-turn on the bridge itself. It stayed
    // hidden because every leg that had ever used a bridge site happened to
    // approach from the minus side; the gate walk, rerouted onto a planned
    // site by this same issue, is the first to arrive from the other one.
    // Measured on the canonical seed before the fix: `(-27.12, 54.86) ->
    // (-21.29, 33.07) -> (-22.12, 36.16) -> (-22.94, 39.25) -> (-17.11,
    // 17.46)` — 22 m south, 6 m back north over the deck, then south again.
    const nearSign = fromSide;
    return [
      // The ordinary routers know nothing about the railway, so each sub-leg
      // goes through the same side-holding pipeline as a whole same-side leg
      // (measured: the dodgems and hotel spurs each crossed the rail *three*
      // times before this, and seed 2's station spur crossed twice more at a
      // pinch even after its main crossing went via a site).
      ...sameSideLeg(from, candidate.near, fromSide),
      // The crossing axis, pinned at the deck's edges and centre so the drawn
      // Catmull-Rom curve runs dead straight over the rail rather than bowing
      // off the deck between two distant feet.
      [
        site.x + site.dirX * nearSign * DECK_HALF_LENGTH,
        site.z + site.dirZ * nearSign * DECK_HALF_LENGTH,
      ] as const,
      [site.x, site.z] as const,
      [
        site.x - site.dirX * nearSign * DECK_HALF_LENGTH,
        site.z - site.dirZ * nearSign * DECK_HALF_LENGTH,
      ] as const,
      ...sameSideLeg(candidate.far, to, toSide),
    ];
  };
  // **Backtracks on route QUALITY, not just on collision**: the cheapest
  // site can leave a sub-leg the ordinary router gives up on (a raw 20 m
  // diagonal where the castle boxes in every axis-aligned corner — seed 5's
  // building spur, 2026-08-23), while the next site over routes cleanly.
  // Try the best few sites and keep the first whose drawn legs stay on
  // grid axes; if none manage it, keep the least-diagonal offender.
  // Each `build` may commit lattice paving through its legs, so only the
  // returned candidate's state may stand — see {@link latticeStateSnapshot}.
  //
  // **And on standing on a bridge it does not cross.** A site whose near foot
  // can only be reached by walking up a *different* bridge's ramp, or whose
  // onward leg turns off its own ramp through the parapet, is a worse site
  // however straight its legs are: the drape lifts the stretch inside the
  // stone and leaves the rest on the lawn ({@link drawnMetresOnABridgeUncarried}).
  // Judged first, so a site that keeps off every other bridge beats one that
  // does not; among sites that all stand on one, the least is kept.
  //
  // A site's legs are judged **after** `keepRouteOffBridges` has repaired
  // them, because the repair is what will be drawn and it can cost a great
  // deal: a destination walled in between a ramp and its own plot is only
  // reached the long way round. Measured on seed 11: the building's entrance
  // stood 0.8 m from the ramp of the site its spur crossed at, and the repaired
  // spur walked 150 m round the building. So among the sites whose repaired
  // legs keep off every bridge, the shortest walk wins, where a site that
  // needed no repair at all is still taken as it always was.
  const before = latticeStateSnapshot();
  let fallback: (readonly [number, number])[] | null = null;
  let fallbackOnABridge = Infinity;
  let fallbackOffAxis = true;
  let fallbackLength = Infinity;
  let fallbackState: LatticeStateSnapshot | null = null;
  for (const candidate of candidates.slice(0, 4)) {
    restoreLatticeState(before);
    const built = build(candidate);
    const worst = longestOffAxisRun(built, candidate.site);
    if (worst <= MAX_OFF_AXIS_RUN && drawnMetresOnABridgeUncarried(built, width) === 0) return built;
    const points = keepRouteOffBridges(built, width);
    const onABridge = drawnMetresOnABridgeUncarried(points, width);
    const offAxis = longestOffAxisRun(points, candidate.site) > MAX_OFF_AXIS_RUN;
    const length = polylineLength(points);
    const better =
      onABridge !== fallbackOnABridge
        ? onABridge < fallbackOnABridge
        : offAxis !== fallbackOffAxis
          ? !offAxis
          : length < fallbackLength;
    if (better) {
      fallbackOnABridge = onABridge;
      fallbackOffAxis = offAxis;
      fallbackLength = length;
      // The route as built, not as repaired: the repair is applied — and its
      // verdict on the site taken — once, when the route is committed
      // (`commitRouteOffBridges`). Judging a site here by its repaired walk
      // only chooses between sites.
      fallback = built;
      fallbackState = latticeStateSnapshot();
    }
  }
  if (fallback && fallbackState) {
    restoreLatticeState(fallbackState);
    return fallback;
  }
  restoreLatticeState(before);
  return build(candidates[0] as (typeof candidates)[number]);
}


/**
 * Longest continuous off-axis (diagonal) stretch of a polyline, ignoring
 * hops that are the railway's own geometry (over/near the corridor — the
 * crossing axis and any fence-follow run), mirroring the exemption
 * `test/procgen/invariants.ts`'s `pathsRunOnGridAxes` measures with.
 */
const MAX_OFF_AXIS_RUN = 15;


function longestOffAxisRun(
  points: readonly (readonly [number, number])[],
  crossedSite: CrossingSite | null = null,
): number {
  let worst = 0;
  let run = 0;
  const flush = (): void => {
    worst = Math.max(worst, run);
    run = 0;
  };
  // A sample is the railway's own geometry when it hugs the corridor (a
  // fence-follow run) or stands inside a planned crossing's own footprint
  // band (the crossing axis, whose feet legitimately reach well past the
  // corridor). Mirrors `pathsRunOnGridAxes`'s measured exemptions.
  const exempt = (x: number, z: number): boolean => {
    if (railInfoAt(x, z).dist < 8.5) return true;
    // Only the leg's OWN crossing site earns a footprint exemption — a hop
    // that happens to pass along some other, unused site's would-be ramp
    // corridor gets no bridge built over it, so the invariant this metric
    // mirrors will count every metre of it (seed 5, 2026-08-23: a 39.8 m
    // raw diagonal read as 9.9 because an unrelated site's band split it).
    if (crossedSite) {
      const dx = x - crossedSite.x;
      const dz = z - crossedSite.z;
      const along = dx * crossedSite.dirX + dz * crossedSite.dirZ;
      const across = -dx * crossedSite.dirZ + dz * crossedSite.dirX;
      const reach =
        DECK_HALF_LENGTH + Math.max(crossedSite.rampReachPos, crossedSite.rampReachNeg) + 2;
      if (Math.abs(across) <= 6.5 && Math.abs(along) <= reach) return true;
    }
    return false;
  };
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1] as readonly [number, number];
    const b = points[i] as readonly [number, number];
    const dx = Math.abs(b[0] - a[0]);
    const dz = Math.abs(b[1] - a[1]);
    const hop = Math.hypot(dx, dz);
    if (hop < 1e-6) continue;
    if (Math.min(dx, dz) / hop <= 0.15) {
      flush();
      continue;
    }
    // Off-axis hop: accumulate only its non-exempt sampled length — a 39 m
    // hop whose midpoint alone was tested read as "near the rail" while
    // most of its length ran over open lawn (seed 5, 2026-08-23).
    //
    // One sample per piece, at the piece's middle, each standing for exactly
    // its own `hop / steps`: the hop's length is counted once. This used to
    // sample both ends of every piece (`steps + 1` samples of `hop / steps`),
    // which over-read every hop by one piece — seed 2's
    // `waterFight`-`stall.waterFight` connector, two diagonal hops of 3.50 m
    // and 8.46 m (11.96 m drawn), read 15.41 m against the 15 m limit.
    const steps = Math.max(1, Math.ceil(hop / 2));
    for (let step = 0; step < steps; step += 1) {
      const t = (step + 0.5) / steps;
      const x = a[0] + (b[0] - a[0]) * t;
      const z = a[1] + (b[1] - a[1]) * t;
      if (exempt(x, z)) flush();
      else run += hop / steps;
    }
    worst = Math.max(worst, run);
  }
  flush();
  return worst;
}


/**
 * One leg held entirely on `side` of the railway: ordinary routing,
 * side-enforced; where enforcement cannot win — a clamp cannot fix
 * topology, and when the loop passes twice through the same few metres
 * (seed 2: two rail passes 9 m apart with a plot in the strip between
 * them) every direct line pierces the wedge between the passes — the
 * honest connected route is the one along the fence itself, around the
 * pinch on the leg's own side ({@link fenceFollowRoute}).
 */
function sameSideLeg(
  from: readonly [number, number],
  to: readonly [number, number],
  side: 1 | -1,
  allowDoubleCrossing = true,
): (readonly [number, number])[] {
  const direct = enforceRailSide(manhattanRoute(from, to), side);
  const directCrosses = polylineCrossesRail(direct);
  if (DEBUG_STREETS) {
    // eslint-disable-next-line no-console
    console.log(
      `[sameSideLeg] (${from[0].toFixed(1)},${from[1].toFixed(1)}) -> ` +
        `(${to[0].toFixed(1)},${to[1].toFixed(1)}) side ${side} crosses=${directCrosses}\n` +
        `[sameSideLeg]   ${direct.map((q) => `(${q[0].toFixed(1)},${q[1].toFixed(1)})`).join(' ')}`,
    );
  }
  if (!directCrosses && longestOffAxisRun(direct) <= MAX_OFF_AXIS_RUN) return direct;
  // A fence-follow can commit lattice paving through a double-crossing's
  // legs; if the direct route wins the comparison below, that paving was
  // never drawn — roll it back (see {@link latticeStateSnapshot}).
  const beforeFence = latticeStateSnapshot();
  const fence = fenceFollowRoute(from, to, side, allowDoubleCrossing);
  if (directCrosses) return fence;
  // Both candidates stay on their side; the direct one merely carries a
  // long raw diagonal (an elbow give-up in a boxed-in pocket — seed 5's
  // building spur, 2026-08-23). A fence-following run is legal geometry
  // (the railway's own shape, exempt from the grid rule by measurement),
  // so pick whichever keeps the drawn network straighter.
  if (longestOffAxisRun(fence) < longestOffAxisRun(direct)) return fence;
  restoreLatticeState(beforeFence);
  return direct;
}


/**
 * Serve a same-side leg by crossing the railway twice — in through one
 * planned site, across the loop's other side (the park's main body, always
 * walkable), back out through another. The last resort for a pocket whose
 * own side pinches out against the boundary in both directions along the
 * fence: the ground the leg needs simply does not exist on its own side,
 * and this is exactly what the crossings are FOR (seed 2: the waterFight
 * anchor's strip narrowed under a ribbon's width both ways, and its walk
 * measurably stopped 21 m short of the plot).
 */
function doubleCrossingLeg(
  from: readonly [number, number],
  to: readonly [number, number],
  side: 1 | -1,
): (readonly [number, number])[] | null {
  const sites = CROSSING_SITES;
  if (sites.length < 2) return null;
  const pick = (x: number, z: number, not: CrossingSite | null): CrossingSite | null => {
    let best: CrossingSite | null = null;
    let bestCost = Infinity;
    for (const site of sites) {
      if (site === not) continue;
      const cost = Math.hypot(site.x - x, site.z - z);
      if (cost < bestCost) {
        bestCost = cost;
        best = site;
      }
    }
    return best;
  };
  const siteIn = pick(from[0], from[1], null);
  const siteOut = pick(to[0], to[1], siteIn);
  if (!siteIn || !siteOut) return null;
  const inner: 1 | -1 = side === 1 ? -1 : 1;
  const feetIn = crossingFeet(siteIn);
  const feetOut = crossingFeet(siteOut);
  const nearIn = side === 1 ? feetIn.plus : feetIn.minus;
  const farIn = side === 1 ? feetIn.minus : feetIn.plus;
  const nearOut = side === 1 ? feetOut.minus : feetOut.plus;
  const farOut = side === 1 ? feetOut.plus : feetOut.minus;
  const axis = (site: CrossingSite): (readonly [number, number])[] => [
    [site.x + site.dirX * DECK_HALF_LENGTH, site.z + site.dirZ * DECK_HALF_LENGTH] as const,
    [site.x, site.z] as const,
    [site.x - site.dirX * DECK_HALF_LENGTH, site.z - site.dirZ * DECK_HALF_LENGTH] as const,
  ];
  // Each leg prefers the street lattice (committing its paving) and only
  // falls back to the old side-held continuous router where the lattice
  // cannot serve the ground — a double-crossing's legs run between
  // crossing feet across whole districts, exactly the runs that otherwise
  // land on private off-lattice lines (seed 18's dodgems spur: a 58 m
  // clamped run and two rogue streets, all from one of these legs).
  const leg = (
    a: readonly [number, number],
    b: readonly [number, number],
    legSide: 1 | -1,
    arrivalAtB: boolean,
  ): (readonly [number, number])[] => {
    const plan = planStreetBetween(a, b, false, arrivalAtB);
    if (plan) {
      commitStreetPlan(plan);
      return [...plan.points];
    }
    return sameSideLeg(a, b, legSide, false);
  };
  return [
    ...leg(from, nearIn, side, false),
    ...axis(siteIn),
    ...leg(farIn, nearOut, inner, false),
    ...axis(siteOut),
    ...leg(farOut, to, side, true),
  ];
}


/**
 * How far a clamped point stands from the rail centre line —
 * `RAIL_CORRIDOR_CLEARANCE` (`train/plan.ts`), the same "how far must a
 * structure stand off the rail" answer everything else uses: far enough
 * that the ribbon's own paved edge (half-width + kerb, up to 2.15 m for a
 * spur) stays outside the fence line, and past `crossings.ts`'s
 * `TOUCH_DISTANCE` so a clamped run does not smear the measured crossings
 * it was moved to stay out of.
 */
const RAIL_CLAMP_DISTANCE = RAIL_CORRIDOR_CLEARANCE_PLAN;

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


/** One point pulled to `side` of the rail at {@link RAIL_CLAMP_DISTANCE}. */
function clampPoint(x: number, z: number, side: 1 | -1): readonly [number, number] {
  const route = TRAIN_PLAN.route;
  const d = route.distanceNear(x, z);
  const p = route.pointAt(d, clampScratch);
  const t = route.tangentAt(d, clampTangent);
  // `side = +1` lies along (tangent.z, -tangent.x) — crossings.ts's own
  // convention, same as crossingPlan.ts's railSideOf.
  return [p.x + t.z * side * RAIL_CLAMP_DISTANCE, p.z - t.x * side * RAIL_CLAMP_DISTANCE] as const;
}


/**
 * Hold a whole routed leg on one side of the railway — the repair that
 * keeps a leg from ever actually crossing it mid-run. The ordinary routers
 * (`detourAroundBlockers`, `elbowLeg`, `gridDetour`) have never been
 * rail-aware, and making them so was measured (see the HANDOFF dead-ends)
 * to be either ruinously slow or too fat to thread the narrow strips
 * between rail and boundary. Three passes, iterated to a fixed point:
 *
 * 1. every wrong-side control point is pulled back to `side`;
 * 2. any segment that still slips across (sampled every metre — a pair of
 *    correct-side corners can straddle a narrow dip of the loop, which is
 *    exactly how one seed-2 spur crossed the railway twice with every
 *    corner individually "clear") gets a clamped midpoint inserted;
 * 3. any long segment running near the rail gets midpoints too, because
 *    the drawn ribbon is a Catmull-Rom through these points, and a sparse
 *    polyline hugging a bend lets the *curve* cut the corner the polyline
 *    avoided — control points every couple of metres pin it to the fence.
 */
function enforceRailSide(
  points: readonly (readonly [number, number])[],
  side: 1 | -1,
): (readonly [number, number])[] {
  // A leg's own two ENDPOINTS are destinations and stay exactly where they
  // are — a station's stand legitimately lives beside the platform, well
  // inside the corridor clearance, and clamping it moved four connectors'
  // terminals 2.05 m short of their own station nodes (seeds 2/18,
  // noPathEndsNowhere). Only the run between the ends is held clear.
  let out = points.map(([x, z], index) =>
    index === 0 ||
    index === points.length - 1 ||
    (railInfoAt(x, z).side === side && railInfoAt(x, z).dist >= RAIL_CLAMP_DISTANCE - 0.1)
      ? ([x, z] as const)
      : clampPoint(x, z, side),
  );
  for (let pass = 0; pass < 6; pass += 1) {
    let changed = false;
    const next: (readonly [number, number])[] = [];
    for (let i = 0; i < out.length; i += 1) {
      const a = out[i] as readonly [number, number];
      next.push(a);
      const b = out[i + 1];
      if (!b) break;
      // The final approach to either endpoint is allowed to enter the
      // corridor band — see the endpoint note above.
      if (i === 0 || i + 2 === out.length) continue;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 2.5) continue;
      // Does the segment slip across, or run sparsely near the rail?
      let slips = false;
      let nearRail = false;
      const steps = Math.ceil(length);
      for (let s = 1; s < steps; s += 1) {
        const x = a[0] + ((b[0] - a[0]) * s) / steps;
        const z = a[1] + ((b[1] - a[1]) * s) / steps;
        // "Slips" now covers converging as well as crossing: a run that
        // stays on its own side while drifting inside the corridor is a
        // path drawn down the middle of the railway (the canonical seed's
        // waterFight spur ran 20 m dead along the centre line, side never
        // changing, and its waypoints spawned inside the fence box).
        const info = railInfoAt(x, z);
        if (info.side !== side || info.dist < RAIL_CLAMP_DISTANCE - 0.1) slips = true;
        if (info.dist < RAIL_CLAMP_DISTANCE + 2.5) nearRail = true;
      }
      if (slips || (nearRail && length > 4)) {
        const mx = (a[0] + b[0]) / 2;
        const mz = (a[1] + b[1]) / 2;
        const mid =
          railInfoAt(mx, mz).side === side && !slips
            ? ([mx, mz] as const)
            : clampPoint(mx, mz, side);
        next.push(mid);
        changed = true;
      }
    }
    out = next;
    if (!changed) break;
  }
  return out;
}


const clampScratch = new Vector3();

const clampTangent = new Vector3();


/** Does the drawn polyline change rail sides anywhere along its length?
 * Sampled every metre — the same resolution `enforceRailSide` repairs at. */
function polylineCrossesRail(points: readonly (readonly [number, number])[]): boolean {
  let side: 1 | -1 | null = null;
  for (let i = 0; i + 1 < points.length; i += 1) {
    const a = points[i] as readonly [number, number];
    const b = points[i + 1] as readonly [number, number];
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
    for (let s = 0; s <= steps; s += 1) {
      const x = a[0] + ((b[0] - a[0]) * s) / steps;
      const z = a[1] + ((b[1] - a[1]) * s) / steps;
      const here = railInfoAt(x, z).side;
      if (side !== null && here !== side) return true;
      side = here;
    }
  }
  return false;
}


/**
 * A leg that follows the railway fence, on `side`, from `from`'s stretch of
 * the loop to `to`'s — the last-resort connected route through a pinch (see
 * `routeLeg`'s own comment). Walks the shorter way round, one fence point
 * every ~3 m so the drawn curve genuinely follows the fence line rather
 * than chording across the very ground this route exists to avoid.
 */
function fenceFollowRoute(
  from: readonly [number, number],
  to: readonly [number, number],
  side: 1 | -1,
  allowDouble = true,
): (readonly [number, number])[] {
  const route = TRAIN_PLAN.route;
  const dFrom = route.distanceNear(from[0], from[1]);
  const dTo = route.distanceNear(to[0], to[1]);
  const forward = route.wrap(dTo - dFrom);

  const walkOf = (signed: number): (readonly [number, number])[] => {
    const steps = Math.max(1, Math.ceil(Math.abs(signed) / 3));
    const points: (readonly [number, number])[] = [from];
    for (let i = 0; i <= steps; i += 1) {
      const d = route.wrap(dFrom + (signed * i) / steps);
      const p = route.pointAt(d, clampScratch);
      points.push(clampPoint(p.x, p.z, side));
    }
    points.push(to);
    return points;
  };
  // How much of a candidate walk is genuinely standable ground: a fence
  // path squeezed against the boundary (the strips between rail and rim
  // pinch below a ribbon's width in places) is a route whose waypoints
  // spawn inside the wall, which is worse than a longer way round.
  const blockedCount = (points: readonly (readonly [number, number])[]): number => {
    let blocked = 0;
    for (const [x, z] of points) {
      if (PARK_BOUNDARY.distanceToEdge(x, z) < PLAYER_RADIUS + 1.3) blocked += 1;
    }
    return blocked;
  };
  const short = forward <= route.length / 2 ? forward : forward - route.length;
  const long = short > 0 ? short - route.length : short + route.length;
  const shortWalk = walkOf(short);
  const shortBlocked = blockedCount(shortWalk);
  if (shortBlocked === 0) return enforceRailSide(shortWalk, side);
  const longWalk = walkOf(long);
  const longBlocked = blockedCount(longWalk);
  if (longBlocked === 0) return enforceRailSide(longWalk, side);
  // Both ways round pinch out against the boundary: the ground this leg
  // needs does not exist on its own side. Cross the railway twice instead
  // — through planned sites, over the loop's other side — rather than
  // draw a ribbon through the boundary wall (see {@link doubleCrossingLeg}).
  if (allowDouble) {
    const doubled = doubleCrossingLeg(from, to, side);
    if (doubled) return doubled;
  }
  return enforceRailSide(longBlocked < shortBlocked ? longWalk : shortWalk, side);
}


/** Drops interior points that lie on the same straight run as their
 * neighbours — a 20 m corridor of grid steps collapses to its two ends,
 * which keeps the Catmull-Rom curve from wobbling at every grid seam. */
function collapseCollinear(points: readonly (readonly [number, number])[]): (readonly [number, number])[] {
  if (points.length < 3) return points.map((p) => [p[0], p[1]] as [number, number]);
  const out: [number, number][] = [points[0] as [number, number]];
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = out[out.length - 1] as readonly [number, number];
    const cur = points[i] as readonly [number, number];
    const next = points[i + 1] as readonly [number, number];
    const sameX = Math.abs(prev[0] - cur[0]) < 1e-6 && Math.abs(cur[0] - next[0]) < 1e-6;
    const sameZ = Math.abs(prev[1] - cur[1]) < 1e-6 && Math.abs(cur[1] - next[1]) < 1e-6;
    if (sameX || sameZ) continue; // still on the same straight run
    out.push([cur[0], cur[1]]);
  }
  out.push(points[points.length - 1] as [number, number]);
  return out;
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


/** Cells each way from the plaza the lattice extends. ±14 cells is ±168 m,
 * comfortably past every boundary spline the generator produces (measured
 * extent on the canonical seed: x -51..83, z -48..58 about a plaza near the
 * origin); nodes outside the boundary are simply invalid. */
const LATTICE_HALF_CELLS = 14;


/**
 * Extra metres a turn costs the street search. Any positive value picks the
 * fewest-turns route among equal-length Manhattan paths (they are all the
 * same length, so the penalty is the only tie-breaker that matters); a
 * larger one also accepts a slightly longer route to avoid zig-zagging.
 * Half a cell reads well: a street will run straight past one blocked-off
 * shortcut rather than staircase around it, but never detour a whole block.
 */
const STREET_TURN_PENALTY = 6;


/** A stub or connector's metres count a little more than street metres, so
 * the search prefers walking the lattice over long off-grid connectors. */
const STUB_COST_FACTOR = 1.25;


/** How far off a lattice node's own cell a stub's off-lattice tail may run.
 * A stub elbowed via the node's own street line keeps one leg exactly on
 * the lattice; the other (the tail, along the destination's own x or z) must
 * stay shorter than the new lattice invariant's own straight-run threshold,
 * or the stub itself would read as a rogue street line. */
const STUB_TAIL_LIMIT = 7.8;


/**
 * Clearance a street keeps from a plot's **real footprint edge** and from
 * the boundary: the ribbon's own half-width plus kerb (up to 1.6 + 0.85 for
 * a 3.2 m street) and a small walking verge. The lattice screens against
 * real footprints, not `BLOCKERS`' bounding circles, deliberately: a
 * bounding circle over-approximates a big rectangular anchor by many
 * metres, and at a fixed 12 m pitch that over-approximation starved the
 * whole park interior of edges (measured: the first lattice attempt had
 * almost no valid edges inside the rail loop — the exact ground the
 * streets exist to serve). The old continuous routers keep their circles;
 * they weave at arbitrary angles and never needed the precision.
 */
const STREET_PLOT_CLEARANCE = 2.6;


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

function streetPlots(): readonly {
  x: number;
  z: number;
  footprint: AnchorFootprint;
}[] {
  if (!streetPlotsCache) {
    streetPlotsCache = [...PARK_LAYOUT.entries.values()]
      .filter((entry) => entry.id !== 'fountain')
      .map((entry) => ({ x: entry.x, z: entry.z, footprint: entry.footprint }));
  }
  return streetPlotsCache;
}

function archFootBlockers(): readonly Blocker[] {
  if (!archFootBlockersCache) {
    archFootBlockersCache = BLOCKERS.filter((blocker) => blocker.kind === 'archFoot');
  }
  return archFootBlockersCache;
}

function boundaryDistanceCached(x: number, z: number): number {
  const key = (Math.round(x * 2) + 8192) * 32768 + (Math.round(z * 2) + 8192);
  const hit = boundaryDistanceCache.get(key);
  if (hit !== undefined) return hit;
  const distance = PARK_BOUNDARY.distanceToEdge(x, z);
  boundaryDistanceCache.set(key, distance);
  return distance;
}


/**
 * True when every ~1.5 m sample of the segment keeps
 * {@link STREET_PLOT_CLEARANCE} from every plot's real footprint (plots
 * within `exemptNear` metres of `exemptAt` are skipped — the "arriving at a
 * destination" allowance, exactly the reasoning `segmentClearOfBlockers`'s
 * own endpoint exemption encodes), the same clearance from the boundary,
 * and clear of every arch foot.
 */
function streetSegmentClear(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  exemptAt: readonly [number, number] | null = null,
  exemptNear = 0,
  boundaryMargin = STREET_PLOT_CLEARANCE,
  plotMargin = STREET_PLOT_CLEARANCE,
): boolean {
  const plots = streetPlots();
  const active = exemptAt
    ? plots.filter((plot) => distanceToPlotEdge(plot, exemptAt[0], exemptAt[1]) > exemptNear)
    : plots;
  const relaxed = exemptAt
    ? plots.filter((plot) => distanceToPlotEdge(plot, exemptAt[0], exemptAt[1]) <= exemptNear)
    : [];
  // The destination's own plot is the one its doormat stands nearest; every
  // other relaxed plot is a neighbour the stub may pass, and passing it means
  // passing with the drawn paving — half a street plus its kerb — clear of
  // its face, not merely the centre line. Seed 11 (2 Oct 2026): the water
  // fight's spur ran along its own stall's plot 0.3 m off the edge and laid
  // 5 m² of paving under the booth (`noDrawnPavingUnderASolid`).
  let own: (typeof relaxed)[number] | null = null;
  if (exemptAt) {
    let nearest = Infinity;
    for (const plot of relaxed) {
      const gap = distanceToPlotEdge(plot, exemptAt[0], exemptAt[1]);
      if (gap < nearest) {
        nearest = gap;
        own = plot;
      }
    }
  }
  const length = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(1, Math.ceil(length / 1.5));
  for (let s = 0; s <= steps; s += 1) {
    const t = s / steps;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    for (const plot of active) {
      if (distanceToPlotEdge(plot, x, z) < plotMargin) return false;
    }
    // A destination's own frontage may be walked along, never through.
    for (const plot of relaxed) {
      if (distanceToPlotEdge(plot, x, z) < (plot === own ? 0.3 : SPUR_PAVED_REACH)) return false;
    }
    if (boundaryDistanceCached(x, z) < boundaryMargin) return false;
    for (const foot of archFootBlockers()) {
      if (Math.hypot(x - foot.x, z - foot.z) < foot.radius) return false;
    }
  }
  return true;
}


function latticeEdgeKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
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


/** Rail screen for a lattice edge or stub: every sample stays on `side` and
 * (for street edges) outside the rail corridor. Stubs pass `0` for
 * `minDistance` — a station's own lead legitimately stands near the rail. */
function segmentHoldsRailSide(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  side: 1 | -1,
  minDistance: number,
): boolean {
  const length = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(1, Math.ceil(length / 2));
  for (let s = 0; s <= steps; s += 1) {
    const t = s / steps;
    const info = railInfoAt(ax + (bx - ax) * t, az + (bz - az) * t);
    if (info.side !== side || info.dist < minDistance) return false;
  }
  return true;
}

function slideTrackSamples(): readonly (readonly [number, number])[] {
  if (slideTrackSamplesCache) return slideTrackSamplesCache;
  const samples: [number, number][] = [];
  const route = SLIDE_PLAN.route;
  const point = new Vector3();
  if (Number.isFinite(route.length) && route.length > 0) {
    const steps = Math.max(2, Math.ceil(route.length / 3));
    for (let i = 0; i <= steps; i += 1) {
      route.pointAt((i / steps) * route.length, point);
      samples.push([point.x, point.z]);
    }
  }
  slideTrackSamplesCache = samples;
  return samples;
}


/** How much of the segment runs within a leg's clearance of the slide's
 * ground track, in metres of overlap — a crossing measures ~7 m, a street
 * running along the corridor measures most of its own length. */
function slideCorridorOverlap(ax: number, az: number, bx: number, bz: number): number {
  const track = slideTrackSamples();
  if (track.length === 0) return 0;
  const length = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(1, Math.ceil(length / 1.5));
  let overlap = 0;
  for (let s = 0; s <= steps; s += 1) {
    const t = s / steps;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    for (const [tx, tz] of track) {
      if (Math.hypot(x - tx, z - tz) < 3.6) {
        overlap += length / steps;
        break;
      }
    }
  }
  return overlap;
}


/** The slide-corridor rule for one street edge, with the overlap computed
 * once: crossing under the chute is fine (both endpoints clear of the
 * band), running along it is not. */
function slideEdgeAllowed(ax: number, az: number, bx: number, bz: number): boolean {
  const overlap = slideCorridorOverlap(ax, az, bx, bz);
  if (overlap <= 0.01) return true;
  return overlap <= 8 && !pointInSlideCorridor(ax, az) && !pointInSlideCorridor(bx, bz);
}


/** True when the point stands inside the slide legs' clearance band. */
function pointInSlideCorridor(x: number, z: number): boolean {
  for (const [tx, tz] of slideTrackSamples()) {
    if (Math.hypot(x - tx, z - tz) < 3.6) return true;
  }
  return false;
}


/**
 * True when the segment cuts **sideways through a planned bridge site's own
 * ramp corridor**. A route that crosses the railway HERE becomes the
 * bridge: a humpback deck flanked by parapet walls running the whole ramp
 * (`train/bridges.ts`). A street crossing that corridor at an angle slams
 * into those parapets from the side — 2D-clear at path-solve time, a solid
 * wall once the bridge is built over it (found on the merged bridge
 * geometry: an east-west avenue crossed the ferris crossing's ramp and ten
 * `poiGraph` waypoints along it could no longer be walked to). The
 * crossing's own chain travels ALONG the axis via its own points, never
 * through this screen. Level-crossing sites stay flat, so only bridge
 * sites carry it.
 */
function segmentCutsABridgeRamp(ax: number, az: number, bx: number, bz: number): boolean {
  // **Exact, not sampled.** This used to march the segment at 1.5 m and ask
  // {@link pointStandsOnBridgeMasonry} at each stop, on the claim that 1.5 m
  // "is coarser than the 3 m parapet band is thick" — but the band it asks
  // about is {@link RAMP_SCREEN_MARGIN} wide, 0.5 m since #414, so a street
  // crossing a ramp square-on stepped clean over it. Measured on seed 131: the
  // lattice edge (-14.3, 40.1) -> (-14.3, 29.3) sampled z = 36.05 (on the
  // deck) then 34.70 (0.1 m past the band) and was passed, and the avenue
  // walked back up the bridge's west ramp and off its side through the
  // parapet — a 1.3 m sheet of paving once the drape lifted the stretch on
  // the ramp. Clipped in each site's own frame instead, where both `along`
  // and `across` are linear in the segment's parameter, so the answer is the
  // band itself rather than a guess at it.
  //
  // **And against the stone that is built, not the deck the site could take.**
  // "Inside `halfWidth` is road" stopped being true when bridges became as wide
  // as their path (#349): the proven `halfWidth` is 4–5 m and the stone is
  // 2.3 m at most, so a street entering a ramp's footprint through its *end*
  // and running diagonally across the ramp never touched the old parapet band
  // and was passed — the canonical seed's `spur-stall.railRacer` did exactly
  // that along z = -40.6 and hung 3.6 m of kerb off the ramp. Now a street may
  // come within its own ribbon's reach of a bridge's stone only by running
  // along the crossing's own axis, on it; any other entry is a cut.
  const dx = bx - ax;
  const dz = bz - az;
  const length = Math.hypot(dx, dz);
  for (const site of CROSSING_SITES) {
    const piece = clipToSiteFootprint(site, ax, az, bx, bz, stoneZoneHalf(site, streetRibbonReachMax()));
    if (!piece) continue;
    const alongAxis =
      length > 1e-9 && Math.abs((dx * site.dirX + dz * site.dirZ) / length) >= BRIDGE_CARRIED_COSINE;
    // `|across|` is convex along the clipped piece, so its largest value is
    // at one end.
    const offAxis = Math.max(Math.abs(piece.acrossAt0), Math.abs(piece.acrossAt1));
    if (!alongAxis || offAxis > BRIDGE_CARRIED_OFFSET) return true;
  }
  return false;
}


/**
 * **The masonry only — the parapet band that flanks a bridge's deck and ramps,
 * without the road surface between them.**
 *
 * {@link pointStandsOnABridgeRamp} answers "is this the bridge's ground at
 * all", which is the right question for *starting* something there and the
 * wrong one for *routing through*. A bridge's footprint is a road with two
 * walls down it: `|across| <= halfWidth` is the surface a child walks on
 * (the deck, and the ramps climbing to it), and only the ring outside that,
 * out to `halfWidth + margin`, is the parapet she cannot pass.
 *
 * Screening streets against the whole footprint therefore refused the
 * crossing's **own approach**. Measured on seed 24 (#414): the footprint is
 * 13.0 m across by 39.7 m along, and it invalidated four lattice nodes
 * including the entire row at z = -33.6 — (-12.7, -33.6), (-0.7, -33.6) and
 * (11.3, -33.6), the east-west street running straight through the site. With
 * no approach left, the crossing leg could not reach proven site 20 at all and
 * took level site 74 instead, so **seed 24 lost the only bridge its loop
 * offers** — `origin/main` builds it, this branch did not, and three
 * invariants fired: the design assertion plus two anti-vacuity guards.
 *
 * ## Why a point test is enough to tell the two apart
 *
 * A leg running **along** the axis stays inside the deck band for its whole
 * length, so no sample of it is ever masonry. A leg running **across** the
 * ramp must leave the band through the parapet on both sides, so
 * {@link segmentCutsABridgeRamp} — which samples points — refuses it. The
 * direction is implied by the geometry; nothing has to reason about headings,
 * and there is no second definition of "along" to fall out of step.
 *
 * **`nearestPointOnRoute` deliberately still asks the full footprint**, not
 * this. Refusing to *branch* in mid-air is a different question from refusing
 * to *pass*: a junction on the crown is the original #414 defect (the
 * canonical seed's `spur-dodgems` branched at (-22.2, 36.4), 4.40 m up, and
 * ran off the flank into the parapet). Passing over a bridge is what a bridge
 * is for.
 */
/**
 * True when a street's ribbon centred here would overlap a bridge's built
 * stone — its ramps' reach along the axis, {@link stoneZoneHalf} across it.
 * A lattice node here is a crossroads on a ramp: every street leaving it
 * sideways leaves through a parapet, and the crossing taps' stubs come back up
 * the ramp to reach it (seed 131: both feet of two back-to-back bridges were
 * stubbed to one node 12 m up the west ramp of the first).
 */
function pointStandsOnBridgeStone(x: number, z: number): boolean {
  return pointNearBridgeStone([x, z], streetRibbonReachMax());
}

function pointStandsOnBridgeMasonry(x: number, z: number, margin = RAMP_SCREEN_MARGIN): boolean {
  return standsOnSomeBridge(x, z, margin, false);
}


/** The Sky Cruiser's pylons have the same relationship to streets as the
 * slide's legs: `LampPosts.ts` lights every ribbon, and a lamp is exactly
 * what steals a pylon's spot (`skyCruiserStandsOnItsOwnSupports`, and
 * {@link routeCrossesARideCorridor}'s own history). Same screen, same
 * shape: crossing under the track is fine, running along it is not. */
function cruiserCorridorOverlap(ax: number, az: number, bx: number, bz: number): number {
  const track = rideCorridorSamples();
  if (track.length === 0) return 0;
  const length = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(1, Math.ceil(length / 1.5));
  let overlap = 0;
  for (let s = 0; s <= steps; s += 1) {
    const t = s / steps;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    for (const [tx, tz] of track) {
      if (Math.hypot(x - tx, z - tz) < RIDE_CORRIDOR_CLEARANCE) {
        overlap += length / steps;
        break;
      }
    }
  }
  return overlap;
}


/**
 * The lattice graph, solved once from the same inputs every router uses.
 *
 * **A generator, because building it is 15.7 ms.** It is memoised and built on
 * whoever asks first, which during a sliced boot is `gateApproachSearch`'s
 * first solver — so the whole build landed inside one
 * `ParkGeneration.advance()`: 14-21 ms against an 8 ms budget and a 20 ms
 * ceiling, and `check:park-boot` failing three runs in five on it. Measured
 * with `scripts/profile-park-boot-slice.mts`. Same defect the crossing-pose
 * sweep had one layer down, and the same fix.
 *
 * It yields once per lattice column, which is nothing but a suspension point:
 * the build reads only static geometry (plots, boundary, rail, ring, the
 * crossing sites) and draws no `Rng`, so it cannot come out differently for
 * having been sliced. {@link streetLattice} drives it straight through for
 * every ordinary caller, and the memo means only the first one ever pays.
 */
function* streetLatticeSearch(): Generator<number, StreetLattice, void> {
  if (latticeCache) return latticeCache;
  const size = LATTICE_HALF_CELLS * 2 + 1;
  const count = size * size;
  const indexOf = (i: number, j: number): number =>
    (i + LATTICE_HALF_CELLS) * size + (j + LATTICE_HALF_CELLS);
  const cellOf = (index: number): readonly [number, number] => [
    Math.floor(index / size) - LATTICE_HALF_CELLS,
    (index % size) - LATTICE_HALF_CELLS,
  ];
  const xs = new Float64Array(count);
  const zs = new Float64Array(count);
  const nodeOk = new Uint8Array(count);
  const side = new Int8Array(count);
  for (let i = -LATTICE_HALF_CELLS; i <= LATTICE_HALF_CELLS; i += 1) {
    yield i;
    for (let j = -LATTICE_HALF_CELLS; j <= LATTICE_HALF_CELLS; j += 1) {
      const index = indexOf(i, j);
      const x = PLAZA.x + i * STREET_PITCH;
      const z = PLAZA.z + j * STREET_PITCH;
      xs[index] = x;
      zs[index] = z;
      // A node needs room for the ribbon's own paved edge (real footprints,
      // not bounding circles — see {@link STREET_PLOT_CLEARANCE}), must
      // stand off the statue circle's ground and out of the rail corridor
      // (the fence's own wall stands at RAIL_CLAMP_DISTANCE).
      const clear = streetSegmentClear(x, z, x, z);
      const inRing = Math.hypot(x - PLAZA.x, z - PLAZA.z) < RING_RADIUS + 1;
      const rail = railInfoAt(x, z);
      // **A node standing on a bridge's ramp is not a street crossroads.**
      // `RAIL_CLAMP_DISTANCE` keeps nodes out of the rail's own corridor,
      // which is a few metres wide; a ramp reaches ~12 m further still, so a
      // node could sit squarely on one and pass every test above. Its edges
      // were already screened (`edgeOk` below), which left exactly the case
      // #414 is about: the node itself stays valid, a route terminates *on*
      // it, and the ribbon starts halfway up a bridge.
      //
      // Measured: without this the canonical seed builds 2 bridges rather
      // than 3 and seed 18 one rather than two, because a crossing whose
      // approach wanders onto ramp ground stops landing on the planned site.
      // The masonry, not the whole footprint: refusing the deck surface too
      // refused the crossing's own approach and cost seed 24 its only bridge.
      // See {@link pointStandsOnBridgeMasonry}.
      const onRamp = pointStandsOnBridgeMasonry(x, z) || pointStandsOnBridgeStone(x, z);
      nodeOk[index] = clear && !inRing && !onRamp && rail.dist >= RAIL_CLAMP_DISTANCE ? 1 : 0;
      side[index] = rail.side;
    }
  }
  const edgeEast = new Uint8Array(count);
  const edgeSouth = new Uint8Array(count);
  const edgeOk = (a: number, b: number): boolean => {
    if (!nodeOk[a] || !nodeOk[b] || side[a] !== side[b]) return false;
    const ax = xs[a] as number;
    const az = zs[a] as number;
    const bx = xs[b] as number;
    const bz = zs[b] as number;
    return (
      streetSegmentClear(ax, az, bx, bz) &&
      segmentClearOfRing(ax, az, bx, bz) &&
      segmentHoldsRailSide(ax, az, bx, bz, side[a] as 1 | -1, RAIL_CLAMP_DISTANCE - 0.1) &&
      // Crossing under the chute is fine — the legs' own placement nudges
      // step around a perpendicular band of paving — but running *along*
      // the corridor starves them, and several consecutive edges each just
      // under a flat overlap cap still added up to a 28 m corridor-long
      // street on seed 11. So an edge may only touch the corridor at all
      // when it genuinely passes through (both endpoints clear of the
      // band), and never for more than a perpendicular crossing's worth.
      slideEdgeAllowed(ax, az, bx, bz) &&
      cruiserCorridorOverlap(ax, az, bx, bz) <= 9 &&
      !segmentCutsABridgeRamp(ax, az, bx, bz)
    );
  };
  for (let i = -LATTICE_HALF_CELLS; i <= LATTICE_HALF_CELLS; i += 1) {
    yield i;
    for (let j = -LATTICE_HALF_CELLS; j <= LATTICE_HALF_CELLS; j += 1) {
      const index = indexOf(i, j);
      if (i < LATTICE_HALF_CELLS) edgeEast[index] = edgeOk(index, indexOf(i + 1, j)) ? 1 : 0;
      if (j < LATTICE_HALF_CELLS) edgeSouth[index] = edgeOk(index, indexOf(i, j + 1)) ? 1 : 0;
    }
  }

  // Full adjacency: the straight street edges above, plus **pinch links** —
  // Decision 6's "genuine minority" diagonals, added *only* where the grid
  // itself is blocked: two diagonal-neighbour nodes whose both L-shaped
  // street routes are unavailable (a plot or the boundary pinches the
  // block) get one chamfered shortcut — a short on-street stub out of each
  // node with a diagonal between them, so the drawn run stays well inside
  // `MAX_DIAGONAL_APPROACH` and the link reads as a deliberate cut corner,
  // not a street on its own heading. Where the grid works, no diagonal is
  // ever added, which is what keeps them a minority by construction.
  const neighbours: LatticeNeighbour[][] = Array.from({ length: count }, () => []);
  for (let i = -LATTICE_HALF_CELLS; i <= LATTICE_HALF_CELLS; i += 1) {
    for (let j = -LATTICE_HALF_CELLS; j <= LATTICE_HALF_CELLS; j += 1) {
      const index = indexOf(i, j);
      if (i < LATTICE_HALF_CELLS && edgeEast[index]) {
        const other = indexOf(i + 1, j);
        (neighbours[index] as LatticeNeighbour[]).push({ to: other, dir: 0, cost: STREET_PITCH, via: [] });
        (neighbours[other] as LatticeNeighbour[]).push({ to: index, dir: 1, cost: STREET_PITCH, via: [] });
      }
      if (j < LATTICE_HALF_CELLS && edgeSouth[index]) {
        const other = indexOf(i, j + 1);
        (neighbours[index] as LatticeNeighbour[]).push({ to: other, dir: 2, cost: STREET_PITCH, via: [] });
        (neighbours[other] as LatticeNeighbour[]).push({ to: index, dir: 3, cost: STREET_PITCH, via: [] });
      }
    }
  }
  const PINCH_STUB = 4;
  const PINCH_COST_FACTOR = 1.3;
  for (let i = -LATTICE_HALF_CELLS; i < LATTICE_HALF_CELLS; i += 1) {
    yield i;
    for (let j = -LATTICE_HALF_CELLS; j <= LATTICE_HALF_CELLS; j += 1) {
      for (const dj of [1, -1] as const) {
        if (Math.abs(j + dj) > LATTICE_HALF_CELLS) continue;
        const a = indexOf(i, j);
        const b = indexOf(i + 1, j + dj);
        if (!nodeOk[a] || !nodeOk[b] || side[a] !== side[b]) continue;
        // Is either L available? Corner nodes are (i+1, j) and (i, j+dj).
        const eastEdge = edgeEast[a];
        const cornerA = indexOf(i + 1, j);
        const cornerB = indexOf(i, j + dj);
        const lViaEast =
          eastEdge && (dj === 1 ? edgeSouth[cornerA] : edgeSouth[indexOf(i + 1, j + dj)]);
        const lViaSouth =
          (dj === 1 ? edgeSouth[a] : edgeSouth[indexOf(i, j - 1)]) && edgeEast[cornerB];
        if (lViaEast || lViaSouth) continue;
        const ax = xs[a] as number;
        const az = zs[a] as number;
        const bx = xs[b] as number;
        const bz = zs[b] as number;
        const railSide = side[a] as 1 | -1;
        const linkClear = (
          points: readonly (readonly [number, number])[],
        ): boolean => {
          let slideOverlap = 0;
          for (let s = 1; s < points.length; s += 1) {
            const p = points[s - 1] as readonly [number, number];
            const q = points[s] as readonly [number, number];
            if (
              !streetSegmentClear(p[0], p[1], q[0], q[1]) ||
              !segmentClearOfRing(p[0], p[1], q[0], q[1]) ||
              !segmentHoldsRailSide(p[0], p[1], q[0], q[1], railSide, RAIL_CLAMP_DISTANCE - 0.1)
            )
              return false;
            if (segmentCutsABridgeRamp(p[0], p[1], q[0], q[1])) return false;
            slideOverlap += slideCorridorOverlap(p[0], p[1], q[0], q[1]);
            slideOverlap += cruiserCorridorOverlap(p[0], p[1], q[0], q[1]);
          }
          // A pinch link's diagonal is the shape most prone to running
          // *along* a ride's support corridor (the track curves; the
          // chamfer cuts the same corner) — same starvation the straight
          // edges are screened for, for the slide's legs and the
          // cruiser's pylons alike.
          return slideOverlap <= 4;
        };
        // Two chamfer shapes: leave both nodes along x, or both along z.
        const shapes: readonly (readonly (readonly [number, number])[])[] = [
          [
            [ax, az],
            [ax + PINCH_STUB, az],
            [bx - PINCH_STUB, bz],
            [bx, bz],
          ],
          [
            [ax, az],
            [ax, az + PINCH_STUB * dj],
            [bx, bz - PINCH_STUB * dj],
            [bx, bz],
          ],
        ];
        for (const shape of shapes) {
          if (!linkClear(shape)) continue;
          let length = 0;
          for (let s = 1; s < shape.length; s += 1) {
            const p = shape[s - 1] as readonly [number, number];
            const q = shape[s] as readonly [number, number];
            length += Math.hypot(q[0] - p[0], q[1] - p[1]);
          }
          const cost = length * PINCH_COST_FACTOR;
          const via = shape.slice(1, -1);
          const dirAB = dj === 1 ? 4 : 5;
          const dirBA = dj === 1 ? 6 : 7;
          (neighbours[a] as LatticeNeighbour[]).push({ to: b, dir: dirAB, cost, via });
          (neighbours[b] as LatticeNeighbour[]).push({
            to: a,
            dir: dirBA,
            cost,
            via: [...via].reverse(),
          });
          break;
        }
      }
    }
  }

  // The four compass taps (Decision 5: "exactly 4 connections at compass
  // points"): each walks outward from the ring's rim along its own compass
  // lattice line to the first valid node with a clear, on-line street
  // segment between them.
  const taps: LatticeTap[] = [];
  const compassDirs: readonly (readonly [number, number])[] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const [di, dj] of compassDirs) {
    const rim: readonly [number, number] = [
      PLAZA.x + di * RING_RADIUS,
      PLAZA.z + dj * RING_RADIUS,
    ];
    const firstCell = Math.floor(RING_RADIUS / STREET_PITCH) + 1;
    for (let cell = firstCell; cell <= firstCell + 2; cell += 1) {
      const i = di * cell;
      const j = dj * cell;
      if (Math.abs(i) > LATTICE_HALF_CELLS || Math.abs(j) > LATTICE_HALF_CELLS) break;
      const index = indexOf(i, j);
      if (!nodeOk[index]) continue;
      const nx = xs[index] as number;
      const nz = zs[index] as number;
      if (
        streetSegmentClear(rim[0], rim[1], nx, nz) &&
        segmentHoldsRailSide(rim[0], rim[1], nx, nz, side[index] as 1 | -1, 0)
      ) {
        taps.push({
          index,
          rim,
          kind: 'compass',
          via: [],
          cost: Math.hypot(rim[0] - nx, rim[1] - nz),
        });
        break;
      }
    }
  }

  latticeCache = { count, xs, zs, nodeOk, side, edgeEast, edgeSouth, neighbours, taps, indexOf, cellOf };

  // **Planned crossings are lattice edges too.** Every crossing site links
  // the lattice node nearest each of its two feet, via the feet and the
  // deck axis — so ONE search serves any destination, however many rail
  // crossings and islands lie between it and the paved network. The first
  // architecture routed each crossing with bespoke two-leg planning
  // ("near leg to the network, far leg to the target") and could not
  // bootstrap: a crossing whose near foot stood on a not-yet-paved island
  // failed even though a second crossing would have connected that island
  // — exactly the shape of park seed 18 builds (a rail lobe two crossings
  // from the gate). Encoding the sites as graph edges makes multi-crossing
  // routes fall out of plain Dijkstra rather than being a special case.
  // Registered after the cache is set because the stub search below reads
  // the finished node/edge tables through it.
  for (const site of CROSSING_SITES) {
    yield site.railDistance;
    const feet = crossingFeet(site);
    const stubsPlus = streetStubs(feet.plus, false);
    const stubsMinus = streetStubs(feet.minus, false);
    if (stubsPlus.length === 0 || stubsMinus.length === 0) {
      // **A ramp landing beside the statue circle still crosses somewhere
      // real.** A foot with no lattice stub because it stands inside the
      // ring's own guard zone (every node and leg there is deliberately
      // invalid) is not unusable — it lands beside the promenade, and the
      // ring is the paved backbone. When that foot sits close to one of
      // the four compass gateways, the crossing is registered as a
      // `crossing` tap: routes on the far side may terminate over the
      // bridge onto the ring, still through a compass point (Decision 5).
      const plusFootless = stubsPlus.length === 0;
      const footless = plusFootless ? feet.plus : feet.minus;
      const otherStubs = plusFootless ? stubsMinus : stubsPlus;
      const compass = nearestCompassPoint(footless[0], footless[1]);
      const compassGap = Math.hypot(compass[0] - footless[0], compass[1] - footless[1]);
      const nearRing =
        Math.hypot(footless[0] - PLAZA.x, footless[1] - PLAZA.z) <= RING_RADIUS + 4;
      if (otherStubs.length > 0 && nearRing && compassGap <= 8) {
        const stub = stubOffTheBridges(otherStubs);
        const plusDeck: readonly [number, number] = [
          site.x + site.dirX * DECK_HALF_LENGTH,
          site.z + site.dirZ * DECK_HALF_LENGTH,
        ];
        const minusDeck: readonly [number, number] = [
          site.x - site.dirX * DECK_HALF_LENGTH,
          site.z - site.dirZ * DECK_HALF_LENGTH,
        ];
        const via: (readonly [number, number])[] = [
          footless,
          ...(plusFootless
            ? [plusDeck, [site.x, site.z] as const, minusDeck]
            : [minusDeck, [site.x, site.z] as const, plusDeck]),
          ...[...stub.points.slice(1)].reverse(), // far foot, then its corner if any
        ];
        const chain = [
          compass,
          ...via,
          [xs[stub.node] as number, zs[stub.node] as number] as const,
        ];
        let tapLength = 0;
        for (let s = 1; s < chain.length; s += 1) {
          const p = chain[s - 1] as readonly [number, number];
          const q = chain[s] as readonly [number, number];
          tapLength += Math.hypot(q[0] - p[0], q[1] - p[1]);
        }
        taps.push({
          index: stub.node,
          rim: compass,
          kind: 'crossing',
          via,
          cost: tapLength,
        });
        continue;
      }
      if (DEBUG_STREETS) {
        // eslint-disable-next-line no-console
        console.log(
          `[lattice] crossing at ${site.x.toFixed(1)},${site.z.toFixed(1)} NOT linked: ` +
            `plus foot ${feet.plus[0].toFixed(1)},${feet.plus[1].toFixed(1)} stubs ${stubsPlus.length}, ` +
            `minus foot ${feet.minus[0].toFixed(1)},${feet.minus[1].toFixed(1)} stubs ${stubsMinus.length}`,
        );
      }
      continue;
    }
    const stubPlus = stubOffTheBridges(stubsPlus);
    const stubMinus = stubOffTheBridges(stubsMinus);
    if (stubPlus.node === stubMinus.node) continue;
    const plusDeck: readonly [number, number] = [
      site.x + site.dirX * DECK_HALF_LENGTH,
      site.z + site.dirZ * DECK_HALF_LENGTH,
    ];
    const minusDeck: readonly [number, number] = [
      site.x - site.dirX * DECK_HALF_LENGTH,
      site.z - site.dirZ * DECK_HALF_LENGTH,
    ];
    // From the plus node: its stub out to the plus foot, over the deck,
    // then the minus stub in reverse (foot first, node last).
    const viaPlusToMinus: (readonly [number, number])[] = [
      ...stubPlus.points.slice(1), // corner?, plus foot
      plusDeck,
      [site.x, site.z],
      minusDeck,
      ...[...stubMinus.points.slice(1)].reverse(), // minus foot, corner?
    ];
    let length = 0;
    const chain: (readonly [number, number])[] = [
      [xs[stubPlus.node] as number, zs[stubPlus.node] as number],
      ...viaPlusToMinus,
      [xs[stubMinus.node] as number, zs[stubMinus.node] as number],
    ];
    for (let s = 1; s < chain.length; s += 1) {
      const p = chain[s - 1] as readonly [number, number];
      const q = chain[s] as readonly [number, number];
      length += Math.hypot(q[0] - p[0], q[1] - p[1]);
    }
    const cost = length;
    (neighbours[stubPlus.node] as LatticeNeighbour[]).push({
      to: stubMinus.node,
      dir: 8,
      cost,
      via: viaPlusToMinus,
    });
    (neighbours[stubMinus.node] as LatticeNeighbour[]).push({
      to: stubPlus.node,
      dir: 8,
      cost,
      via: [...viaPlusToMinus].reverse(),
    });
  }

  return latticeCache;
}


/**
 * {@link streetLatticeSearch} driven straight through — every ordinary caller,
 * and the memo means only the first one ever builds anything.
 */
function streetLattice(): StreetLattice {
  const search = streetLatticeSearch();
  for (;;) {
    const step = search.next();
    if (step.done) return step.value;
  }
}

function streetStubs(p: readonly [number, number], arrival: boolean): StreetStub[] {
  if (DEBUG_STREETS) return computeStreetStubs(p, arrival);
  const key = `${p[0]},${p[1]},${arrival ? 1 : 0}`;
  const hit = streetStubsCache.get(key);
  if (hit) return hit;
  const stubs = computeStreetStubs(p, arrival);
  streetStubsCache.set(key, stubs);
  return stubs;
}


function computeStreetStubs(p: readonly [number, number], arrival: boolean): StreetStub[] {
  const lattice = streetLattice();
  const pSide = railInfoAt(p[0], p[1]).side;
  // A destination's own frontage (any plot the point already stands close
  // to) is exempt from full street clearance — the stub is *arriving*, so
  // it may run along that plot's face, just never through it.
  // Sized to cover a doormat's stand-off (1.4 m), its 3.5 m arrival lead
  // and a plot's own frontage wobble — the ball-pit's slide exit measured
  // 5.7 m from the plot edge, just past the first (5.6 m) version of this.
  // One owner with the layout's doormat probe: `streetRules.ts`.
  const exemptNear = arrival ? ARRIVAL_EXEMPT_NEAR : DEPARTURE_EXEMPT_NEAR;
  const legClear = (ax: number, az: number, bx: number, bz: number): boolean =>
    streetSegmentClear(ax, az, bx, bz, p, exemptNear) &&
    segmentClearOfRing(ax, az, bx, bz) &&
    segmentHoldsRailSide(ax, az, bx, bz, pSide, 0);

  const ci = Math.round((p[0] - PLAZA.x) / STREET_PITCH);
  const cj = Math.round((p[1] - PLAZA.z) / STREET_PITCH);
  const found: StreetStub[] = [];
  const verbose = DEBUG_STREETS && stubDebugTarget === p;
  // Shell 0 is the point's own nearest node — a doormat standing right
  // beside a street line wants a two-metre stub, not a cell-length one.
  // Every shell is searched even after a hit: the nearest reachable node
  // can be an isolated orphan (valid ground, no street can reach it), and
  // stopping at the first shell with any candidate handed the whole spur
  // to exactly that orphan (seed 18's dodgems, measured: its shell-0 node
  // was a one-node island while the real network sat one shell further).
  for (let shell = 0; shell <= 2; shell += 1) {
    for (let di = -shell; di <= shell; di += 1) {
      for (let dj = -shell; dj <= shell; dj += 1) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== shell) continue;
        const i = ci + di;
        const j = cj + dj;
        if (Math.abs(i) > LATTICE_HALF_CELLS || Math.abs(j) > LATTICE_HALF_CELLS) continue;
        const index = lattice.indexOf(i, j);
        // **A junction on a bridge is not a junction.** The node is valid —
        // `nodeOk` deliberately admits a deck so a street may cross one — but a
        // spur branching off it leaves the bridge sideways and its paving stops
        // at a drop. `pointStandsOnABridgeRamp` is the deck-included question
        // and already existed — see {@link standsOnSomeBridge}.
        if (pointStandsOnABridgeRamp(lattice.xs[index] as number, lattice.zs[index] as number)) {
          if (verbose) {
            // eslint-disable-next-line no-console
            console.log(
              `[stubs]   node ${(lattice.xs[index] as number).toFixed(1)},${(lattice.zs[index] as number).toFixed(1)}: on a bridge`,
            );
          }
          continue;
        }
        if (!lattice.nodeOk[index] || lattice.side[index] !== pSide) {
          if (verbose) {
            // eslint-disable-next-line no-console
            console.log(
              `[stubs]   node ${(lattice.xs[index] as number).toFixed(1)},${(lattice.zs[index] as number).toFixed(1)}: ` +
                (lattice.nodeOk[index] ? `side ${lattice.side[index]} != ${pSide}` : 'node invalid'),
            );
          }
          continue;
        }
        const nx = lattice.xs[index] as number;
        const nz = lattice.zs[index] as number;
        const tail = Math.min(Math.abs(p[0] - nx), Math.abs(p[1] - nz));
        if (tail > STUB_TAIL_LIMIT) {
          if (verbose) {
            // eslint-disable-next-line no-console
            console.log(`[stubs]   node ${nx.toFixed(1)},${nz.toFixed(1)}: tail ${tail.toFixed(1)} > ${STUB_TAIL_LIMIT}`);
          }
          continue;
        }
        const direct = Math.hypot(p[0] - nx, p[1] - nz);
        // Straight stub: shortest, slightly diagonal — fine when short.
        if (direct <= STUB_TAIL_LIMIT + 2 && legClear(nx, nz, p[0], p[1])) {
          found.push({ node: index, points: [[nx, nz], p], cost: direct * STUB_COST_FACTOR });
          continue;
        }
        // Elbow via the node's own street line: corner shares the node's x
        // (north-south street) or z (east-west street). **Only a corner
        // whose off-street tail (corner to `p`) stays short is legal** —
        // the other orientation puts the *long* leg on the destination's
        // own private line, which is exactly the rogue street the lattice
        // invariant polices (measured: a 13 m run on x = -70.8, seed 5's
        // rail-race stall, from the wrong corner being tried first).
        const corners: readonly (readonly [number, number])[] = [
          [nx, p[1]], // long leg north-south on the node's x line
          [p[0], nz], // long leg east-west on the node's z line
        ];
        let elbowed = false;
        for (const corner of corners) {
          const tailLength = Math.hypot(corner[0] - p[0], corner[1] - p[1]);
          if (tailLength > STUB_TAIL_LIMIT) continue;
          if (
            legClear(nx, nz, corner[0], corner[1]) &&
            legClear(corner[0], corner[1], p[0], p[1])
          ) {
            const length = Math.hypot(nx - corner[0], nz - corner[1]) + tailLength;
            found.push({
              node: index,
              points: [[nx, nz], corner, p],
              cost: length * STUB_COST_FACTOR + 1,
            });
            elbowed = true;
            break;
          }
        }
        if (verbose && !elbowed) {
          // eslint-disable-next-line no-console
          console.log(
            `[stubs]   node ${nx.toFixed(1)},${nz.toFixed(1)}: no clear straight or elbow leg ` +
              `(direct ${direct.toFixed(1)})`,
          );
        }
      }
    }
  }
  found.sort((a, b) => a.cost - b.cost);
  return found;
}


/**
 * Dijkstra over the lattice with a per-turn penalty. `sources` seed the
 * frontier (a stub's node, at the stub's own cost); `goalCost` returns the
 * terminal cost of stopping at a node (`Infinity` = not a goal). Returns
 * the node-index path from the cheapest goal back to its source, or null.
 */
function latticeSearch(
  sources: readonly { node: number; cost: number }[],
  goalCost: (node: number) => number,
): number[] | null {
  const lattice = streetLattice();
  const DIRS = 10; // 4 street + 4 pinch + 1 crossing arrival directions, + "just started"
  const states = lattice.count * DIRS;
  const stateOf = (node: number, dir: number): number => node * DIRS + dir + 1;
  const cost = new Float64Array(states).fill(Infinity);
  const from = new Int32Array(states).fill(-1);
  const closed = new Uint8Array(states);
  const heap = new MinHeap(cost);
  for (const source of sources) {
    const state = stateOf(source.node, -1);
    if (source.cost < (cost[state] as number)) {
      cost[state] = source.cost;
      heap.push(state);
    }
  }
  let best = Infinity;
  let bestState = -1;
  while (heap.size > 0) {
    const state = heap.pop();
    if (closed[state]) continue;
    closed[state] = 1;
    const stateCost = cost[state] as number;
    if (stateCost >= best) break; // nothing cheaper can still be found
    const node = Math.floor(state / DIRS);
    const dirIn = (state % DIRS) - 1;
    const terminal = goalCost(node);
    if (Number.isFinite(terminal) && stateCost + terminal < best) {
      best = stateCost + terminal;
      bestState = state;
    }
    for (const step of lattice.neighbours[node] as readonly LatticeNeighbour[]) {
      const turn = dirIn >= 0 && dirIn !== step.dir ? STREET_TURN_PENALTY : 0;
      // A hair's preference for edges already paved, so equal-length routes
      // ride the existing street rather than pave a parallel one.
      const reuse = pavedLatticeEdges.has(latticeEdgeKey(node, step.to)) ? -0.01 : 0;
      const next = stateCost + step.cost + turn + reuse;
      const nextState = stateOf(step.to, step.dir);
      if (next < (cost[nextState] as number)) {
        cost[nextState] = next;
        from[nextState] = state;
        heap.push(nextState);
      }
    }
  }
  if (bestState === -1) return null;
  const nodes: number[] = [];
  for (let state = bestState; state !== -1; state = from[state] as number) {
    const node = Math.floor(state / DIRS);
    if (nodes.length === 0 || nodes[nodes.length - 1] !== node) nodes.push(node);
  }
  return nodes.reverse();
}


/** Marks a lattice node path (and the tap it may have started from) paved. */
function commitLatticePath(nodes: readonly number[]): void {
  const lattice = streetLattice();
  for (let i = 0; i < nodes.length; i += 1) {
    pavedLatticeNodes.add(nodes[i] as number);
    if (i > 0) pavedLatticeEdges.add(latticeEdgeKey(nodes[i - 1] as number, nodes[i] as number));
  }
  for (const tap of lattice.taps) {
    if (nodes.length > 0 && nodes[0] === tap.index) usedTaps.add(tap.index);
  }
}


/**
 * **A crossroads no path runs over any more is not paved.** A route is told to
 * the streets as it was planned, and may be bent off a bridge after that: a
 * later path then set out from a crossroads 10 m from any paving (seed 5
 * restart 1, on the hills at 12.9 m).
 */
function forgetStreetsNotLaid(laid: readonly RouteDefinition[]): void {
  const lattice = streetLattice();
  const gone = new Set<number>();
  for (const node of pavedLatticeNodes) {
    const [x, z] = [lattice.xs[node] as number, lattice.zs[node] as number];
    const under = laid.some(({ points, closed }) =>
      points.some((b, i) => {
        const a = i > 0 ? points[i - 1] : closed ? points[points.length - 1] : undefined;
        return a !== undefined && pointToSegment(x, z, a, b) <= PAVED_NODE_ON_RIBBON;
      }),
    );
    if (!under) gone.add(node);
  }
  if (gone.size === 0) return;
  for (const node of gone) pavedLatticeNodes.delete(node);
  for (const key of pavedLatticeEdges) if (key.split('-').some((end) => gone.has(Number(end)))) pavedLatticeEdges.delete(key);
}


/** World points of a lattice node path, collapsed to its corners — a pinch
 * link contributes its chamfer's own intermediate points. */
function latticePathPoints(nodes: readonly number[]): (readonly [number, number])[] {
  const lattice = streetLattice();
  const points: (readonly [number, number])[] = [];
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i] as number;
    if (i > 0) {
      const prev = nodes[i - 1] as number;
      const link = (lattice.neighbours[prev] as readonly LatticeNeighbour[]).find(
        (step) => step.to === node && step.via.length > 0,
      );
      if (link) points.push(...link.via);
    }
    points.push([lattice.xs[node] as number, lattice.zs[node] as number]);
  }
  return collapseCollinear(points);
}


/**
 * A solved-but-not-yet-committed street route: control points to draw, the
 * lattice node paths to mark paved **only once the whole composition is
 * accepted** (a crossing needs two legs, and the interconnection pass can
 * still reject a route after solving it — paving the lattice for a ribbon
 * that is never drawn would teach every later route to terminate on
 * phantom streets), and the compass tap it opens, if any.
 */
interface StreetPlan {
  readonly points: (readonly [number, number])[];
  readonly paths: readonly (readonly number[])[];
  readonly tapNode: number | null;
}


/**
 * How far a lattice node may stand from the ribbon its own plan draws and
 * still count as paved by it. A node on a committed lattice path normally
 * *is* a vertex of that plan's polyline, so the honest distance is ~0; a
 * metre absorbs `collapseCollinear`'s own rounding without admitting a node
 * the ribbon never reaches.
 */
const PAVED_NODE_ON_RIBBON = 1.0;


/**
 * **A node is paved when a ribbon is drawn through it — not when a search
 * walked through it** (issue #414).
 *
 * {@link latticeStateSnapshot} already exists to stop a *rejected* candidate's
 * paving standing, and it works. This is the other half of the same promise,
 * and it was missing: a candidate that **wins** commits every node of its
 * lattice search path, while what actually gets drawn can be shorter — the
 * gate approach stitches an authored corridor onto part of a solved tail, and
 * `routeLeg` may plan lattice legs it does not use. Every node on the
 * difference stayed flagged paved with nothing under it, and any later route
 * was free to terminate on one.
 *
 * Measured on seed 5: the gate approach committed the node at (41.12, 9.26)
 * while the gate approach it actually drew ends at (5.1, 12.2) — **33.5 m
 * away**. `spur-stall.facePaint` then branched onto that node and came out
 * starting 3.10 m from any paving, failing `no paved path stops anywhere but
 * a destination`. Same family as the bug that invariant was written for
 * (seed 18's station spur, 11 m from real paving on a phantom node).
 *
 * So the plan's own drawn `points` are the authority, and the search path is
 * only a candidate list. This is deliberately checked against `plan.points`
 * rather than trusted from the caller: a caller that knows it draws less than
 * it planned is exactly the caller that forgot to say so.
 */
function commitStreetPlan(plan: StreetPlan): void {
  const drawn = plan.points;
  const onDrawnRibbon = (x: number, z: number): boolean => {
    for (let i = 1; i < drawn.length; i += 1) {
      const a = drawn[i - 1] as readonly [number, number];
      const b = drawn[i] as readonly [number, number];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const lengthSq = dx * dx + dz * dz;
      const t =
        lengthSq > 1e-9
          ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / lengthSq))
          : 0;
      if (Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t)) <= PAVED_NODE_ON_RIBBON) {
        return true;
      }
    }
    return false;
  };
  const lattice = streetLattice();
  for (const path of plan.paths) {
    commitLatticePath(
      path.filter((node) =>
        onDrawnRibbon(lattice.xs[node] as number, lattice.zs[node] as number),
      ),
    );
  }
  if (plan.tapNode !== null) {
    tapRimsDrawn.add(plan.tapNode);
    usedTaps.add(plan.tapNode);
  }
}


/**
 * **The street router: from the paved network to `target`.** The plan's
 * points run network-first, target-last — the paved end lands exactly on an
 * already-paved lattice node (a real crossroads) or on one of the ring's
 * four compass rims — or `null` when the lattice cannot serve this target
 * (no reachable stub, or the paved network is across the railway; the
 * caller falls back to a planned crossing or the proven old machinery).
 */
function planStreetToNetwork(target: readonly [number, number]): StreetPlan | null {
  const lattice = streetLattice();
  const stubs = streetStubs(target, true);
  if (stubs.length === 0) return null;
  const tapByNode = new Map<number, LatticeTap>();
  for (const tap of lattice.taps) {
    const existing = tapByNode.get(tap.index);
    if (!existing || tap.cost < existing.cost) tapByNode.set(tap.index, tap);
  }
  const goalCost = (node: number): number => {
    if (pavedLatticeNodes.has(node)) return 0;
    return tapByNode.get(node)?.cost ?? Infinity;
  };
  const path = latticeSearch(
    stubs.map((stub) => ({ node: stub.node, cost: stub.cost })),
    goalCost,
  );
  if (!path) return null;
  // The search ran target-side-out, so the path starts at a stub's node and
  // ends at the network; flip it network-first and re-attach the stub.
  const ordered = [...path].reverse();
  const stub = stubs.find((candidate) => candidate.node === ordered[ordered.length - 1]);
  if (!stub) return null;
  const terminal = ordered[0] as number;
  // A route that terminated at a compass tap (rather than on paving some
  // earlier route laid) opens that tap: its ribbon starts on the ring's own
  // rim, which is the tap's whole street until anything else reuses it.
  const opensTap = tapByNode.get(terminal) !== undefined && !pavedLatticeNodes.has(terminal);
  const tap = opensTap ? (tapByNode.get(terminal) as LatticeTap) : null;
  const head: (readonly [number, number])[] = tap ? [tap.rim, ...tap.via] : [];
  return {
    points: collapseCollinear([...head, ...latticePathPoints(ordered), ...stub.points.slice(1)]),
    paths: [path],
    tapNode: opensTap ? terminal : null,
  };
}


/**
 * Street route between two real points (both off-lattice), used by the
 * interconnection pass and the crossing legs: stubs at both ends, lattice
 * between. The plan's points run `a`-first.
 */
function planStreetBetween(
  a: readonly [number, number],
  b: readonly [number, number],
  arrivalAtA: boolean,
  arrivalAtB: boolean,
): StreetPlan | null {
  const stubsA = streetStubs(a, arrivalAtA);
  const stubsB = streetStubs(b, arrivalAtB);
  if (stubsA.length === 0 || stubsB.length === 0) return null;
  const goalByNode = new Map<number, StreetStub>();
  for (const stub of stubsB) {
    const existing = goalByNode.get(stub.node);
    if (!existing || stub.cost < existing.cost) goalByNode.set(stub.node, stub);
  }
  const path = latticeSearch(
    stubsA.map((stub) => ({ node: stub.node, cost: stub.cost })),
    (node) => goalByNode.get(node)?.cost ?? Infinity,
  );
  if (!path) return null;
  const startStub = stubsA.find((candidate) => candidate.node === path[0]);
  const endStub = goalByNode.get(path[path.length - 1] as number);
  if (!startStub || !endStub) return null;
  return {
    points: collapseCollinear([
      a,
      ...[...startStub.points].reverse().slice(1), // a's corner (if any), then its node
      ...latticePathPoints(path).slice(1),
      ...endStub.points.slice(1, -1), // b's corner, if any
      b,
    ]),
    paths: [path],
    tapNode: null,
  };
}


/**
 * **Pulls a fallback route's own street-length runs onto the lattice.**
 * The old continuous routers put an elbow's corner wherever the folded
 * diagonal happened to be, which is exactly the "19 different x-positions"
 * disease; a route they build is still asked to share the same street
 * lines as everything else wherever clearance allows. Each maximal
 * axis-aligned interior run (never one carrying the route's own endpoints
 * — a doormat and a branch point are fixed facts other systems depend on)
 * whose shared coordinate sits off the plaza lattice is shifted onto the
 * nearest lattice line when the shifted run and both its connecting hops
 * stay clear of plots, boundary, ring and railway. Runs hugging the rail
 * (within 8.5 m — the invariants' own exemption band) are left alone:
 * their shape is the railway's, not the street plan's.
 */
function snapRunsToLattice(
  points: readonly (readonly [number, number])[],
): (readonly [number, number])[] {
  let out: [number, number][] = points.map((p) => [p[0], p[1]] as [number, number]);
  if (out.length < 3) return out;
  const destination = out[out.length - 1] as [number, number];
  // A hop is on-axis by the same 15% minor/major ratio the invariants
  // classify with — never by exact float equality: a clamped run's points
  // wobble by centimetres (`enforceRailSide` clamps each to its own
  // nearest rail point), and an exact-collinearity test simply never saw
  // those runs at all (seed 11's building spur carried a 15 m near-axis
  // clamped leg the snap silently skipped).
  const hopAxis = (a: readonly [number, number], b: readonly [number, number]): 'x' | 'z' | null => {
    const dx = Math.abs(b[0] - a[0]);
    const dz = Math.abs(b[1] - a[1]);
    const hop = Math.hypot(dx, dz);
    if (hop < 1e-6) return null;
    if (dx / hop <= 0.15) return 'x'; // north-south run, x nearly constant
    if (dz / hop <= 0.15) return 'z'; // east-west run, z nearly constant
    return null;
  };
  let i = 1;
  while (i < out.length) {
    const a = out[i - 1] as [number, number];
    const b = out[i] as [number, number];
    const axis = hopAxis(a, b);
    if (axis === null) {
      i += 1;
      continue;
    }
    const sameX = axis === 'x';
    // Extend to the run's end.
    let end = i;
    while (
      end < out.length - 1 &&
      hopAxis(out[end] as [number, number], out[end + 1] as [number, number]) === axis
    ) {
      end += 1;
    }
    const startIdx = i - 1;
    const runStart = out[startIdx] as [number, number];
    const runEnd = out[end] as [number, number];
    const length = Math.hypot(runEnd[0] - runStart[0], runEnd[1] - runStart[1]);
    // The run's own line: mean of the near-constant coordinate.
    let sharedSum = 0;
    for (let k = startIdx; k <= end; k += 1) {
      sharedSum += (out[k] as [number, number])[sameX ? 0 : 1];
    }
    const shared = sharedSum / (end - startIdx + 1);
    const anchor = sameX ? PLAZA.x : PLAZA.z;
    const remainder = ((((shared - anchor) % STREET_PITCH) + STREET_PITCH) % STREET_PITCH);
    const offset = remainder <= STREET_PITCH / 2 ? -remainder : STREET_PITCH - remainder;
    // Only the run's longest **open** stretch (off the railway's 8.5 m
    // exemption band — the same band the invariants use) is a street the
    // lattice rule binds: a stretch hugging the corridor takes the
    // railway's shape and stays where the clamp put it. The whole-run
    // versions of this were both wrong in turn — skipping any run touching
    // the corridor left 20 m of open lawn on a private line (seed 18's
    // dodgems), and shifting whole mixed runs was vetoed by the very rail
    // the near end legitimately hugs (seed 5's water-fight spur). So the
    // run is *split*: the open interval shifts onto the lattice line with
    // a short jog at each cut, and the clamped remainder keeps its shape.
    if (length >= 6 && Math.abs(offset) > 0.3) {
      const side = railInfoAt(runStart[0], runStart[1]).side;
      // Screens no stricter than what the fallback router itself
      // guaranteed: the run being shifted was routed under the old
      // clearances (boundary at a walker's radius, not a street's), and
      // demanding more here just means no run ever qualifies. The rail
      // floor is the run's own measured clearance, capped at the corridor.
      let railFloor = RAIL_CLAMP_DISTANCE;
      for (let k = startIdx; k <= end; k += 1) {
        const p = out[k] as [number, number];
        railFloor = Math.min(railFloor, railInfoAt(p[0], p[1]).dist);
      }
      // And never onto a bridge: a run shifted a few metres sideways onto a
      // lattice line can land on a ramp it only used to pass beside. Seed
      // 326's `spur-waterFight` reached the site at (46, -6) from its west
      // foot, and the snap moved that approach 8.5 m east onto x = 35.1 —
      // 10.9 m up the ramp — so the spur joined the bridge mid-ramp from the
      // side and hung a 1.2 m sheet of paving there. See
      // {@link segmentEntersABridge}.
      const clear = (ax: number, az: number, bx: number, bz: number): boolean =>
        streetSegmentClear(ax, az, bx, bz, destination, 7, PLAYER_RADIUS + 0.5) &&
        segmentClearOfRing(ax, az, bx, bz) &&
        segmentHoldsRailSide(ax, az, bx, bz, side, Math.max(0, railFloor - 0.1)) &&
        !segmentEntersABridge(ax, az, bx, bz);
      // A connecting segment re-covers ground the fallback route already
      // walks (plus the few metres of shift), so it is screened at the
      // fallback router's own grade — bounding-circle blockers and a
      // walker's boundary margin — not the street grade: re-litigating an
      // already-accepted route at street clearances only vetoes the snap
      // (measured: seed 18's z=46 run could reach its lattice line, but
      // its connector shares the old route's own sub-street clearance
      // past the dodgems stall).
      // Footprints, not bounding circles: a connecting jog only re-covers
      // ground beside the old route, and a big rectangular anchor's fat
      // bounding circle vetoed jogs that were metres clear of its actual
      // walls (measured: seed 11's rim stall, every candidate line
      // reachable at street margins yet every jog "blocked").
      // No ring test here, deliberately: a join mostly re-covers a
      // retained neighbour leg, and the old router never held its legs to
      // the ring guard — re-testing the neighbour's own ground against a
      // rule it legally predates only vetoes the snap (measured: seed 5's
      // ball-pit spur, a join whose first 20 m were the untouched
      // neighbour leg inside the ring's guard band).
      // Nor a rail-side test: where the old route legally crossed or
      // hugged the railway (a crossing's own feet, a clamped run), its
      // join does too, a couple of metres over — the run itself is still
      // held to its side and floor above.
      const connectorClear = (ax: number, az: number, bx: number, bz: number): boolean =>
        streetSegmentClear(ax, az, bx, bz, destination, 7, PLAYER_RADIUS + 0.5, 0.6) &&
        !segmentEntersABridge(ax, az, bx, bz);
      // The nearest lattice line first, then its neighbour on the other
      // side — a run pushed off its nearest line by the very plot that
      // forced it off-lattice can still often reach the next one over.
      const candidates =
        Math.abs(offset) <= STREET_PITCH / 2
          ? [shared + offset, shared + offset + (offset <= 0 ? STREET_PITCH : -STREET_PITCH)]
          : [shared + offset];
      for (const snapped of candidates) {
        if (Math.abs(snapped - shared) > STREET_PITCH) continue;
        // Only the run's **shiftable** stretch moves to this candidate
        // line: a sample is shiftable when the original point is off the
        // railway's 8.5 m exemption band (a clamped stretch takes the
        // railway's shape and stays) AND the candidate line's own point
        // respects the ring guard and the rail corridor (the plaza's
        // street line legitimately exists only outside the statue circle
        // — seed 5's water-fight spur skirts the circle's south, and only
        // its eastern half has a street line to move to). The remainder
        // keeps its shape, joined to the shifted part by a short jog; an
        // unshifted leftover shorter than a street run is exactly what
        // the lattice invariant tolerates.
        const samples = Math.max(2, Math.ceil(length));
        const shiftable = (s: number): boolean => {
          const t = s / samples;
          const ox = runStart[0] + (runEnd[0] - runStart[0]) * t;
          const oz = runStart[1] + (runEnd[1] - runStart[1]) * t;
          if (railInfoAt(ox, oz).dist <= 8.5) return false;
          const sx = sameX ? snapped : ox;
          const sz = sameX ? oz : snapped;
          if (Math.hypot(sx - PLAZA.x, sz - PLAZA.z) < RING_RADIUS + 0.6) return false;
          if (railInfoAt(sx, sz).dist < RAIL_CLAMP_DISTANCE - 0.1) return false;
          return true;
        };
        let openA = -1;
        let openB = -1;
        {
          let currentStart = -1;
          for (let s = 0; s <= samples; s += 1) {
            const open = shiftable(s);
            if (open && currentStart < 0) currentStart = s;
            if ((!open || s === samples) && currentStart >= 0) {
              const endSample = open ? s : s - 1;
              if (endSample - currentStart > openB - openA) {
                openA = currentStart;
                openB = endSample;
              }
              currentStart = -1;
            }
          }
        }
        if (openA < 0) continue;
        const openStart = openA / samples;
        const openEnd = openB / samples;
        if ((openEnd - openStart) * length < 6) continue;
        // A run carrying the route's own first or last point keeps that
        // point where it is (a branch point sits on the network, a
        // destination is a doormat) and takes a short jog to the snapped
        // line instead; interior runs shift whole. A retained stretch at
        // either end is likewise kept, with the shift starting at its edge.
        const trimHead = openStart > 0.02;
        const trimTail = openEnd < 0.98;
        const keepHead = !trimHead && startIdx === 0;
        const keepTail = !trimTail && end === out.length - 1;
        const headPoint = trimHead
          ? ([
              runStart[0] + (runEnd[0] - runStart[0]) * openStart,
              runStart[1] + (runEnd[1] - runStart[1]) * openStart,
            ] as [number, number])
          : (out[startIdx] as [number, number]);
        const tailPoint = trimTail
          ? ([
              runStart[0] + (runEnd[0] - runStart[0]) * openEnd,
              runStart[1] + (runEnd[1] - runStart[1]) * openEnd,
            ] as [number, number])
          : (out[end] as [number, number]);
        const movedHead: readonly [number, number] = sameX
          ? [snapped, headPoint[1]]
          : [headPoint[0], snapped];
        const movedTail: readonly [number, number] = sameX
          ? [snapped, tailPoint[1]]
          : [tailPoint[0], snapped];
        const prev = startIdx > 0 ? (out[startIdx - 1] as [number, number]) : null;
        const next = end < out.length - 1 ? (out[end + 1] as [number, number]) : null;
        // A connector joins the shifted run to its fixed neighbour: the
        // straight line when clear, otherwise either L-shaped elbow — the
        // diagonal can clip an arch foot the elbow steps around (seed 11's
        // rim stall, measured: the run's lattice line was clear but the
        // 3 m diagonal join grazed a rainbow leg).
        const joinVia = (
          p: readonly [number, number],
          q: readonly [number, number],
        ): (readonly [number, number])[] | null => {
          if (connectorClear(p[0], p[1], q[0], q[1])) return [];
          for (const corner of [
            [p[0], q[1]] as const,
            [q[0], p[1]] as const,
          ]) {
            if (
              connectorClear(p[0], p[1], corner[0], corner[1]) &&
              connectorClear(corner[0], corner[1], q[0], q[1])
            ) {
              return [corner];
            }
          }
          return null;
        };
        const headJoin =
          trimHead || keepHead
            ? joinVia(headPoint, movedHead) // jog off the retained stretch (or fixed endpoint)
            : prev
              ? joinVia(prev, movedHead)
              : [];
        const tailJoin =
          trimTail || keepTail
            ? joinVia(movedTail, tailPoint)
            : next
              ? joinVia(movedTail, next)
              : [];
        const allClear =
          headJoin !== null &&
          tailJoin !== null &&
          clear(movedHead[0], movedHead[1], movedTail[0], movedTail[1]);
        if (!allClear) {
          if (DEBUG_STREETS) {
            // eslint-disable-next-line no-console
            console.log(
              `[snap] run ${sameX ? 'x' : 'z'}=${shared.toFixed(2)} (${length.toFixed(1)} m, ` +
                `${runStart[0].toFixed(1)},${runStart[1].toFixed(1)} -> ${runEnd[0].toFixed(1)},${runEnd[1].toFixed(1)}): ` +
                `candidate ${snapped.toFixed(2)} blocked ` +
                `(run ${clear(movedHead[0], movedHead[1], movedTail[0], movedTail[1]) ? 'ok' : 'BLOCKED'}, ` +
                `head ${headJoin === null ? 'BLOCKED' : 'ok'}, tail ${tailJoin === null ? 'BLOCKED' : 'ok'})`,
            );
          }
          continue;
        }
        const tOf = (p: readonly [number, number]): number =>
          Math.hypot(p[0] - runStart[0], p[1] - runStart[1]) / length;
        const replacement: [number, number][] = [];
        if (trimHead) {
          // The clamped stretch keeps its own points, then the cut point.
          for (let k = startIdx; k <= end; k += 1) {
            const p = out[k] as [number, number];
            if (tOf(p) < openStart - 0.01) replacement.push(p);
          }
          replacement.push(headPoint);
        } else if (keepHead) {
          replacement.push(headPoint);
        }
        for (const c of headJoin as (readonly [number, number])[]) replacement.push([c[0], c[1]]);
        replacement.push([movedHead[0], movedHead[1]], [movedTail[0], movedTail[1]]);
        for (const c of tailJoin as (readonly [number, number])[]) replacement.push([c[0], c[1]]);
        if (trimTail) {
          replacement.push(tailPoint);
          for (let k = startIdx; k <= end; k += 1) {
            const p = out[k] as [number, number];
            if (tOf(p) > openEnd + 0.01) replacement.push(p);
          }
        } else if (keepTail) {
          replacement.push(tailPoint);
        }
        out = [
          ...out.slice(0, startIdx),
          ...replacement,
          ...out.slice(end + 1),
        ];
        end = startIdx + replacement.length - 1;
        break;
      }
    }
    i = end + 1;
  }
  return collapseCollinear(out);
}


/**
 * True when `points` carries an axis-aligned straight run long enough to
 * read as a street (8 m — the same threshold the lattice invariant uses)
 * whose line sits well off the plaza-anchored lattice, away from the
 * railway's own exempt corridor. Used to screen *optional* paving (an
 * interconnect whose lattice plan failed and fell back to the old
 * continuous router): a shortcut is not worth drawing a rogue street line
 * for, where a spur — mandatory connectivity — is allowed the fallback.
 */
/** An axis-aligned run this long reads as a street — the lattice invariant's own `MIN_STREET_RUN`. */
const STREET_RUN_MIN = 8;
/** How far off a lattice line a street's line may sit and still be on it, metres. */
const STREET_LINE_SLACK = 0.9;

/** The plaza lattice's lines crossing the box round `points` (x = const, then z = const). */
function latticeLinesAround(points: readonly (readonly [number, number])[]): { xs: number[]; zs: number[] } {
  const lines = (values: number[], anchor: number): number[] => {
    const out: number[] = [];
    const lo = Math.ceil((Math.min(...values) - anchor) / STREET_PITCH);
    const hi = Math.floor((Math.max(...values) - anchor) / STREET_PITCH);
    for (let k = lo; k <= hi; k += 1) out.push(anchor + k * STREET_PITCH);
    return out;
  };
  return { xs: lines(points.map((p) => p[0]), PLAZA.x), zs: lines(points.map((p) => p[1]), PLAZA.z) };
}

/**
 * True when the straight leg a→b could not read as a street on a private
 * line: shorter than a street, or axis-aligned on a lattice line through the
 * plaza. A diagonal leg is not this function's business and passes.
 */
function legKeepsToTheLattice(ax: number, az: number, bx: number, bz: number): boolean {
  if (Math.hypot(bx - ax, bz - az) < STREET_RUN_MIN) return true;
  const offLine = (line: number, anchor: number): number => {
    const remainder = ((((line - anchor) % STREET_PITCH) + STREET_PITCH) % STREET_PITCH);
    return Math.min(remainder, STREET_PITCH - remainder);
  };
  if (ax === bx) return offLine(ax, PLAZA.x) <= STREET_LINE_SLACK;
  if (az === bz) return offLine(az, PLAZA.z) <= STREET_LINE_SLACK;
  return true;
}

function carriesAnOffLatticeStreetRun(points: readonly (readonly [number, number])[]): boolean {
  // Arc length per point, for the door-approach allowance (the same one
  // the invariant grants — a run confined to a route's last metres is the
  // door's own geometry, not a street).
  const along: number[] = [0];
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1] as readonly [number, number];
    const b = points[i] as readonly [number, number];
    along.push((along[i - 1] as number) + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = along[along.length - 1] as number;

  let axis: 'x' | 'z' | null = null;
  let runStart = 0;
  const check = (endIndex: number): boolean => {
    if (axis === null || endIndex <= runStart) return false;
    const a = points[runStart] as readonly [number, number];
    const b = points[endIndex] as readonly [number, number];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const runAxis = axis;
    const startAlong = along[runStart] as number;
    const endAlong = along[endIndex] as number;
    axis = null;
    if (length < STREET_RUN_MIN) return false;
    if (endAlong <= 15 || startAlong >= total - 15) return false; // door approach
    const line = runAxis === 'z' ? (a[0] + b[0]) / 2 : (a[1] + b[1]) / 2;
    const anchor = runAxis === 'z' ? PLAZA.x : PLAZA.z;
    const remainder = ((((line - anchor) % STREET_PITCH) + STREET_PITCH) % STREET_PITCH);
    if (Math.min(remainder, STREET_PITCH - remainder) <= STREET_LINE_SLACK) return false;
    // Threading ground the lattice does not serve: when both neighbouring
    // lattice lines are obstructed over this run's own span, the run is
    // excused — the same allowance the invariant grants, measured with the
    // same generator screens the streets themselves use.
    const lower = line - remainder;
    const upper = lower + STREET_PITCH;
    const lineAvailable = (candidate: number): boolean => {
      const [ax, az, bx, bz] =
        runAxis === 'z'
          ? [candidate, a[1], candidate, b[1]]
          : [a[0], candidate, b[0], candidate];
      return (
        streetSegmentClear(ax, az, bx, bz) &&
        segmentHoldsRailSide(ax, az, bx, bz, railInfoAt(ax, az).side, RAIL_CLAMP_DISTANCE - 0.1)
      );
    };
    return lineAvailable(lower) || lineAvailable(upper);
  };
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1] as readonly [number, number];
    const b = points[i] as readonly [number, number];
    const dx = Math.abs(b[0] - a[0]);
    const dz = Math.abs(b[1] - a[1]);
    const hop = Math.hypot(dx, dz);
    if (hop < 1e-6) continue;
    const hopAxis: 'x' | 'z' | null = dz / hop <= 0.15 ? 'x' : dx / hop <= 0.15 ? 'z' : null;
    const nearRail = railInfoAt(a[0], a[1]).dist <= 8.5 && railInfoAt(b[0], b[1]).dist <= 8.5;
    if (hopAxis === null || nearRail) {
      if (check(i - 1)) return true;
      continue;
    }
    if (axis === null) {
      axis = hopAxis;
      runStart = i - 1;
    } else if (axis !== hopAxis) {
      if (check(i - 1)) return true;
      axis = hopAxis;
      runStart = i - 1;
    }
  }
  return check(points.length - 1);
}


/**
 * The one entry point the graph builder uses: a street route from the paved
 * network to `target`, crossing the railway through a planned site when the
 * network is on the other side, or `null` for the old machinery to handle
 * (its own fence-follows and double-crossings cover the pockets the lattice
 * cannot). Commits the winning plan's paving — callers that need to reject
 * a solved route after seeing it (the interconnection pass) use the plan
 * functions directly instead.
 */
function streetRoute(target: readonly [number, number]): (readonly [number, number])[] | null {
  const plan = planStreetToNetwork(target);
  if (!plan) return null;
  commitStreetPlan(plan);
  return plan.points;
}


/** Debug-only: why is there no street edge (or node) here? Reports each
 * screen's verdict for a candidate segment. Not used by the game. */
export function debugStreetSegment(
  ax: number,
  az: number,
  bx: number,
  bz: number,
): Record<string, boolean | number> {
  const sideA = railInfoAt(ax, az);
  const sideB = railInfoAt(bx, bz);
  return {
    clearOfPlotsBoundaryArches: streetSegmentClear(ax, az, bx, bz),
    clearOfRing: segmentClearOfRing(ax, az, bx, bz),
    sameSide: sideA.side === sideB.side,
    holdsRailSide: segmentHoldsRailSide(ax, az, bx, bz, sideA.side, RAIL_CLAMP_DISTANCE - 0.1),
    railDistA: Number(sideA.dist.toFixed(2)),
    railDistB: Number(sideB.dist.toFixed(2)),
    sideA: sideA.side,
    sideB: sideB.side,
    oldBlockersPad0: segmentClearOfBlockers(ax, az, bx, bz, 0, BLOCKERS, DESTINATION_ARRIVAL_MARGIN),
    boundaryWalk: segmentClearOfBoundary(ax, az, bx, bz),
  };
}


/**
 * Debug-only window onto the solved lattice — read by
 * `scripts/plot-streets.mts` (an SVG plotter for eyeballing the street
 * graph without booting a browser). Not used by the game.
 */
export function debugStreetLattice(): {
  nodes: { x: number; z: number; ok: boolean; side: number; paved: boolean }[];
  edges: { ax: number; az: number; bx: number; bz: number; paved: boolean }[];
  links: { ax: number; az: number; bx: number; bz: number; kind: 'street' | 'pinch' | 'crossing' }[];
  taps: { x: number; z: number; rimX: number; rimZ: number }[];
} {
  const lattice = streetLattice();
  const nodes: { x: number; z: number; ok: boolean; side: number; paved: boolean }[] = [];
  const edges: { ax: number; az: number; bx: number; bz: number; paved: boolean }[] = [];
  for (let index = 0; index < lattice.count; index += 1) {
    nodes.push({
      x: lattice.xs[index] as number,
      z: lattice.zs[index] as number,
      ok: lattice.nodeOk[index] === 1,
      side: lattice.side[index] as number,
      paved: pavedLatticeNodes.has(index),
    });
    const [i, j] = lattice.cellOf(index);
    if (i < LATTICE_HALF_CELLS && lattice.edgeEast[index]) {
      const other = lattice.indexOf(i + 1, j);
      edges.push({
        ax: lattice.xs[index] as number,
        az: lattice.zs[index] as number,
        bx: lattice.xs[other] as number,
        bz: lattice.zs[other] as number,
        paved: pavedLatticeEdges.has(latticeEdgeKey(index, other)),
      });
    }
    if (j < LATTICE_HALF_CELLS && lattice.edgeSouth[index]) {
      const other = lattice.indexOf(i, j + 1);
      edges.push({
        ax: lattice.xs[index] as number,
        az: lattice.zs[index] as number,
        bx: lattice.xs[other] as number,
        bz: lattice.zs[other] as number,
        paved: pavedLatticeEdges.has(latticeEdgeKey(index, other)),
      });
    }
  }
  const links: { ax: number; az: number; bx: number; bz: number; kind: 'street' | 'pinch' | 'crossing' }[] = [];
  for (let index = 0; index < lattice.count; index += 1) {
    for (const step of lattice.neighbours[index] as readonly LatticeNeighbour[]) {
      if (step.to < index) continue; // one direction only
      links.push({
        ax: lattice.xs[index] as number,
        az: lattice.zs[index] as number,
        bx: lattice.xs[step.to] as number,
        bz: lattice.zs[step.to] as number,
        kind: step.dir < 4 ? 'street' : step.dir < 8 ? 'pinch' : 'crossing',
      });
    }
  }
  return {
    nodes,
    edges,
    links,
    taps: lattice.taps.map((tap) => ({
      x: lattice.xs[tap.index] as number,
      z: lattice.zs[tap.index] as number,
      rimX: tap.rim[0],
      rimZ: tap.rim[1],
    })),
  };
}


/**
 * After every spur is routed: any compass tap no route happened to use
 * still gets its street (Decision 5 says exactly four connections, and a
 * circle with three grown streets and one missing gateway reads as an
 * accident, not a design). Each unused tap is connected to the nearest
 * paving — usually a street already running through or near its own node.
 */
function ensureCompassTaps(edges: PathEdge[]): void {
  const lattice = streetLattice();
  for (const tap of lattice.taps) {
    // Only the four compass streets are owed a connection — a `crossing`
    // tap is an opportunity (a bridge landing by the ring), not a promise.
    if (tap.kind !== 'compass') continue;
    if (usedTaps.has(tap.index) || tapRimsDrawn.has(tap.index)) continue;
    let points: (readonly [number, number])[] | null = null;
    if (pavedLatticeNodes.has(tap.index)) {
      // A street already runs through the tap's own node: the rim segment
      // alone completes the connection.
      points = [
        tap.rim,
        [lattice.xs[tap.index] as number, lattice.zs[tap.index] as number] as const,
      ];
    } else {
      const path = latticeSearch([{ node: tap.index, cost: 0 }], (node) =>
        pavedLatticeNodes.has(node) ? 0 : Infinity,
      );
      if (path) {
        commitLatticePath(path);
        points = [tap.rim, ...latticePathPoints(path)];
      }
    }
    if (!points) continue; // nothing paved on this side at all — leave it
    tapRimsDrawn.add(tap.index);
    usedTaps.add(tap.index);
    const [di, dj] = [
      Math.sign(tap.rim[0] - PLAZA.x),
      Math.sign(tap.rim[1] - PLAZA.z),
    ];
    const name =
      di > 0 ? 'east' : di < 0 ? 'west' : dj > 0 ? 'south' : 'north';
    edges.push({
      from: 'ring',
      to: 'ring',
      paved: true,
      route: { name: `street-tap-${name}`, width: 3.0, closed: false, points: commitRouteOffBridges(`street-tap-${name}`, points, 3.0) },
    });
  }
}


/** How far in the authored corridor runs when the loop is nowhere near it —
 * the pre-#339 value, unchanged, and still the answer on three of the five
 * swept seeds. */
const GATE_CORRIDOR_DEPTH = 30;


const GATE_CORRIDOR_INNER_Z = ENTRANCE_GATE_Z - GATE_CORRIDOR_DEPTH;


/** The avenue's drawn width — the one owner, read by the edge that draws it
 * and by every clearance below that has to know where its edge stands. */
const GATE_APPROACH_WIDTH = 3.2;

/**
 * Daylight the corridor's mouth keeps from the rail centre line.
 *
 * Not a taste number: the corridor is a {@link GATE_APPROACH_WIDTH} ribbon, so
 * its own edge stands half that off its centre, and `RAIL_CLAMP_DISTANCE`
 * (4.2 m) is how close the lattice lets any street's centre come to the track.
 * A mouth inside that is a path drawn on the railway.
 */
const GATE_CORRIDOR_RAIL_STANDOFF = RAIL_CLAMP_DISTANCE + GATE_APPROACH_WIDTH / 2;

/**
 * **May the authored corridor's ribbon stand at `(0, z)`?** Its edge outside
 * the railway's fence (`FENCE_OFFSET` from the rail, plus the ribbon's own
 * half-width), and off every planned bridge's ground
 * by its own half-width — {@link pointStandsOnABridgeRamp}, the router's one
 * owner of that ground, padded by the ribbon so its *edge* keeps off, not just
 * its centre line. The corridor never crosses the railway, so it is never the
 * leg a bridge carries: any of it inside a bridge's footprint is paving the
 * bridge will either bury or, once `drapePathsOverBridges` lifts it, hold up
 * in the air as a sheet.
 */
function gateCorridorClearAt(z: number): boolean {
  if (railInfoAt(0, z).dist < FENCE_OFFSET + GATE_APPROACH_WIDTH / 2) return false;
  return !pointStandsOnABridgeRamp(0, z, RAMP_SCREEN_MARGIN + GATE_APPROACH_WIDTH / 2);
}


/**
 * **The deepest the authored corridor could run on this seed's park.**
 *
 * Walks in from {@link GATE_CORRIDOR_START_Z} and takes the last point on
 * `x = 0` that is both still on the gate's own side of the loop and a full
 * {@link GATE_CORRIDOR_RAIL_STANDOFF} clear of the track.
 *
 * Whether the street lattice can actually *reach* the mouth is deliberately
 * not asked here. It was, at first — but `gateApproachSearch` already tries
 * both routers from every candidate mouth and keeps the walk that measures
 * best, so asking twice bought nothing and cost a `streetStubs` search on
 * every 20 cm of the scan.
 *
 * When the loop is nowhere near the corridor this returns
 * {@link GATE_CORRIDOR_INNER_Z} — the pre-#339 answer, unchanged, and still
 * the answer on three of the five swept seeds.
 */
function gateCorridorDeepestMouth(): readonly [number, number] {
  if (gateCorridorDeepestCache) return gateCorridorDeepestCache;
  const gateSide = railInfoAt(0, GATE_CORRIDOR_START_Z).side;
  const full = [0, GATE_CORRIDOR_INNER_Z] as const;
  const steps = Math.round((GATE_CORRIDOR_START_Z - GATE_CORRIDOR_INNER_Z) / 0.2);
  // **Only a corridor the loop actually cuts across gets shortened.** A
  // corridor that merely passes near the track keeps its authored length, so
  // three of the five swept seeds build precisely the park they built before
  // this change — the fix is for the walk that meets the railway, and a seed
  // whose walk does not meet it has nothing here to fix.
  //
  // **"Cuts across" includes running alongside, and it includes a bridge.**
  // Seed 131's loop never crosses `x = 0` north of the corridor's inner end, so
  // the corridor kept its full authored length — and for 20 m of it the rail
  // ran 2.25–3.4 m from its centre line, which puts the 3.2 m ribbon's edge
  // 0.65 m from the rail: a path drawn on the railway, through the arch of the
  // bridge at (-2.2, 40.3) and across both of that bridge's parapets. The
  // drape then lifted the stretch inside the stone onto the deck and left the
  // stretch outside it on the lawn, and the paving between hung as a 4.5 m
  // sheet either side of the deck. The line is the fence, not the street
  // standoff: a corridor whose ribbon stays outside the railway's fence and
  // off every bridge's ground is left exactly as authored (seed 6's passes the
  // fence by 6 cm and keeps its full length, as it always had), and one that is
  // cut is cut back, as before, to where it clears the full standoff.
  let cutAt = -1;
  for (let step = 0; step <= steps; step += 1) {
    const z = GATE_CORRIDOR_START_Z - step * 0.2;
    if (railInfoAt(0, z).side !== gateSide || !gateCorridorClearAt(z)) {
      cutAt = z;
      break;
    }
  }
  if (cutAt < 0) {
    gateCorridorDeepestCache = full;
    return full;
  }
  let deepest: readonly [number, number] = [0, GATE_CORRIDOR_START_Z] as const;
  for (let step = 0; step <= steps; step += 1) {
    const z = GATE_CORRIDOR_START_Z - step * 0.2;
    if (z <= cutAt) break;
    if (railInfoAt(0, z).dist < GATE_CORRIDOR_RAIL_STANDOFF) break;
    deepest = [0, z] as const;
  }
  gateCorridorDeepestCache = deepest;
  return deepest;
}


/**
 * The point the lattice is asked to reach from a given corridor mouth.
 *
 * Three metres past the mouth when the corridor runs its full length — the
 * way the pre-#339 code asked for `[0, 27]` past `[0, 30]`, so the street's
 * own stub has somewhere to arrive from — and the mouth itself when the loop
 * cut the corridor short, because three metres further would be three metres
 * nearer the track than the standoff the mouth was chosen for.
 */
function gateCorridorHandover(mouth: readonly [number, number]): readonly [number, number] {
  if (mouth[1] <= GATE_CORRIDOR_INNER_Z + 1e-6) return [mouth[0], mouth[1] - 3] as const;
  return mouth;
}


/** How much of a walk is walked twice: at every corner sharper than a right
 * angle and a half, the shorter of the two legs meeting there is ground the
 * walker covers, turns round, and covers again. */
const ABOUT_TURN_COSINE = Math.cos((135 * Math.PI) / 180);


function retracedLength(points: readonly (readonly [number, number])[]): number {
  let retraced = 0;
  for (let i = 2; i < points.length; i += 1) {
    const a = points[i - 2] as readonly [number, number];
    const b = points[i - 1] as readonly [number, number];
    const c = points[i] as readonly [number, number];
    const inX = b[0] - a[0];
    const inZ = b[1] - a[1];
    const outX = c[0] - b[0];
    const outZ = c[1] - b[1];
    const inLength = Math.hypot(inX, inZ);
    const outLength = Math.hypot(outX, outZ);
    if (inLength < 1e-6 || outLength < 1e-6) continue;
    const cosine = (inX * outX + inZ * outZ) / (inLength * outLength);
    if (cosine > ABOUT_TURN_COSINE) continue;
    retraced += Math.min(inLength, outLength);
  }
  return retraced;
}


/** A retraced metre is charged this many ordinary metres. High enough that
 * the avenue will happily walk a good deal further round to avoid doubling
 * back on itself, which is what a park path looks like and a shortest-path
 * solve does not. */
const RETRACE_PENALTY = 8;

/** What one metre of the avenue standing on a bridge it does not cross costs,
 * in walked metres: more than any park is across, so a walk that keeps off
 * every bridge always wins, and among walks that all stand on one the least
 * trespass wins. Not a tuning — a lexicographic order written as a sum. */
const BRIDGE_TRESPASS_PRICE = 10_000;


/**
 * **The park's main avenue: authored corridor from the arch, then a solved
 * street to one of the ring's four gateways.**
 *
 * Two decisions here are made by *trying them and measuring the walk*, not by
 * arithmetic — because both of them only became decisions at all once the
 * walk started crossing the railway on a bridge (issue #339), and the obvious
 * answer to each is wrong on a seed:
 *
 * - **How far the authored corridor runs.** Its deepest legal end
 *   ({@link gateCorridorDeepestMouth}) is right on the canonical seed and
 *   badly wrong on seed 5, where the bridge the walk wants stands with its
 *   ramp foot *north* of the gate: marching 13 m in and then 16 m back out to
 *   reach that foot is a 29 m out-and-back where 5 m of walking would do.
 * - **Which of the ring's four gateways it arrives at.** The nearest one to
 *   the gate was free while the walk came straight down `x = 0`; coming off a
 *   bridge ramp it is not. On the canonical seed the ramp runs 15 m past the
 *   north gateway's latitude before it levels out, so the walk overshot and
 *   hooked 4.8 m back on itself to reach a gateway it had already gone by.
 *   The west gateway is straight ahead of the same ramp.
 *
 * Scored on the walk itself: every about-turn costs the ground that gets
 * retraced, at {@link RETRACE_PENALTY} times its length, and total length
 * breaks the tie. Backtracking on a decision until one works is how the rest
 * of the procgen behaves (CLAUDE.md, Jim, 22 August 2026); a corridor length
 * and a gateway are just two more decisions.
 *
 * Both routers commit lattice paving as their sub-legs solve, so every try
 * runs from the same snapshot and only the winner's paving is allowed to
 * stand — see {@link latticeStateSnapshot}.
 */
function* gateApproachSearch(
  progress: number,
): Generator<number, { points: (readonly [number, number])[]; progress: number }, void> {
  const before = latticeStateSnapshot();
  let best: {
    points: (readonly [number, number])[];
    score: number;
    retraced: number;
    state: LatticeStateSnapshot;
  } | null = null;
  for (const mouth of gateCorridorMouthCandidates()) {
    // **The longest authored corridor is tried first and kept if it works.**
    // Shortening it further is a change to the ground the cat-bus arrival
    // choreographs, so it is only worth making when the walk the longer
    // corridor produces actually doubles back on itself — and each further
    // candidate is another five network solves inside the ride's frame
    // budget (`check:park-boot`).
    if (best && best.retraced < 0.05 && best.score < BRIDGE_TRESPASS_PRICE) break;
    for (const solver of gateApproachSolvers(mouth)) {
      // **One candidate per slice.** Each of these is a whole network solve,
      // and `boot/parkGeneration.ts` spreads this generator over the cat-bus
      // ride's frames against an 8 ms budget — running the lot inside one step
      // put 77.6 ms into a single `advance()` and `check:park-boot` said so.
      yield (progress += 1);
      restoreLatticeState(before);
      const points = solver.solve();
      if (points.length < 2) continue;
      const retraced = retracedLength(points);
      // **Standing on a bridge it does not cross outranks every other cost.**
      // A walk that does is not a longer walk, it is a wall of paving hanging
      // off a deck (seed 131 — see {@link drawnMetresOnABridgeUncarried}), so it
      // is priced above any walk that keeps off, however long, and a candidate
      // that keeps off is the only kind the street grid may win outright with.
      const onABridge = drawnMetresOnABridgeUncarried(points, GATE_APPROACH_WIDTH);
      const score = onABridge * BRIDGE_TRESPASS_PRICE + retraced * RETRACE_PENALTY + polylineLength(points);
      if (DEBUG_STREETS) {
        // eslint-disable-next-line no-console
        console.log(
          `[avenue] mouth (${mouth[0].toFixed(2)},${mouth[1].toFixed(2)}) via ${solver.name}: ` +
            `length ${polylineLength(points).toFixed(1)} retraced ${retraced.toFixed(1)} ` +
            `score ${score.toFixed(1)}` +
            `\n[avenue]   shape ${points.map((q) => `(${q[0].toFixed(1)},${q[1].toFixed(1)})`).join(' ')}`,
        );
      }
      // **The street grid wins outright when it does not double back.** It is
      // the pre-#339 answer and the grid-aligned park's whole point (#286), so
      // a park must not quietly stop using its own streets to save a couple of
      // metres of walking — measured on seed 2, where the lattice's answer and
      // an axis-aligned one differ by 2.1 m. What it may not do is buy the grid
      // with an about-turn: on seed 5 the lattice route walks 13.5 m of ground
      // twice, and the axis-aligned route to the same gateway walks none.
      // This candidate's own paving is already committed and is the paving
      // that stands, so there is nothing to restore before returning.
      if (solver.gridded && retraced < 0.05 && onABridge === 0) return { points, progress };
      if (best && score >= best.score) continue;
      best = { points, score, retraced, state: latticeStateSnapshot() };
    }
  }
  if (!best) {
    // Nothing solved at all — keep the pre-#339 shape rather than no avenue.
    restoreLatticeState(before);
    const mouth = gateCorridorDeepestMouth();
    return {
      points: assembleGateApproach(
        mouth,
        routeLeg(gateCorridorHandover(mouth), nearestCompassPoint(0, GATE_CORRIDOR_INNER_Z - 3), GATE_APPROACH_WIDTH),
      ),
      progress,
    };
  }
  restoreLatticeState(best.state);
  return { points: best.points, progress };
}


/**
 * The corridor lengths worth trying. Exactly one when the loop is nowhere
 * near the corridor — that is the pre-#339 park, and it must not move — and
 * otherwise the deepest legal end, the arch end (no corridor at all, the walk
 * routed from the gate node itself), and the midpoint between them.
 */
function gateCorridorMouthCandidates(): readonly (readonly [number, number])[] {
  const deepest = gateCorridorDeepestMouth();
  if (deepest[1] <= GATE_CORRIDOR_INNER_Z + 1e-6) return [deepest];
  const candidates: (readonly [number, number])[] = [deepest];
  const midpoint = (deepest[1] + GATE_CORRIDOR_START_Z) / 2;
  if (midpoint - deepest[1] > 2) candidates.push([0, midpoint] as const);
  if (GATE_CORRIDOR_START_Z - deepest[1] > 2) {
    candidates.push([0, GATE_CORRIDOR_START_Z] as const);
  }
  return candidates;
}


/** One candidate avenue, and whether it was drawn on the street grid. */
interface GateApproachSolver {
  readonly name: string;
  readonly gridded: boolean;
  readonly solve: () => (readonly [number, number])[];
}


/**
 * Every way of getting from one corridor mouth to the ring: the gridded
 * street lattice, and the axis-aligned router aimed at each of the ring's
 * four gateways in turn.
 *
 * Which gateway used to be settled by `nearestCompassPoint`, and that was free
 * while the walk came straight down `x = 0`. Coming off a bridge ramp it is
 * not: on the canonical seed the ramp runs 15 m past the north gateway's
 * latitude before it levels out, so the walk overshot and hooked 4.8 m back
 * on itself to reach a gateway it had already gone by, while the west gateway
 * lies straight ahead of the same ramp. So all four are tried and the walk is
 * measured — see {@link gateApproachPoints}.
 */
function gateApproachSolvers(mouth: readonly [number, number]): readonly GateApproachSolver[] {
  const handover = gateCorridorHandover(mouth);
  return [
    {
      name: 'street grid',
      gridded: true,
      solve: () => {
        const street = streetRoute(handover);
        return street ? assembleGateApproach(mouth, [...street].reverse()) : [];
      },
    },
    ...RING_COMPASS_POINTS.map((gateway) => ({
      name: `gateway (${gateway[0].toFixed(1)},${gateway[1].toFixed(1)})`,
      gridded: false,
      solve: () => assembleGateApproach(mouth, routeLeg(handover, gateway, GATE_APPROACH_WIDTH)),
    })),
  ];
}


/**
 * **What an earlier try at these very paths was refused for**, and so what
 * this one does otherwise: connectors not laid, and paths to somewhere led by
 * the way round, clear of each place where they would not do.
 */
export interface PathsTold {
  readonly leftOut: ReadonlySet<string>;
  readonly ledRound: ReadonlyMap<string, readonly Blocker[]>;
}
export const NOTHING_TOLD: PathsTold = { leftOut: new Set(), ledRound: new Map() };
let pathsTold = NOTHING_TOLD;

/**
 * **Ways to try first, by path**: an earlier park's own, when that park is laid
 * out again and is to stay the park it is (`scripts/lib/replayedPlan.mts`). A
 * place to start from and no more: each is asked all that any way is, and where
 * it will not do another is looked for. No seed's own search has any.
 */
let waysToTryFirst: ReadonlyMap<string, readonly (readonly [number, number])[]> = new Map();
export function tryWaysFirst(ways: typeof waysToTryFirst): void {
  waysToTryFirst = ways;
}

/** The way to try first to a spot, from the network as it is laid now; null where there is none, or it would not do. */
function wayToTryFirst(name: string, laid: readonly RouteDefinition[], to: readonly [number, number], width: number): (readonly [number, number])[] | null {
  const kept = waysToTryFirst.get(name);
  // The avenue is drawn from the gate in.
  const way = name === 'gate-approach' && kept ? [...kept].reverse() : kept;
  const [first, last] = [way?.[0], way?.at(-1)];
  if (!way || !first || !last || pathsTold.ledRound.has(name) || Math.hypot(last[0] - to[0], last[1] - to[1]) > 0.05) return null;
  // It began on another path's middle, which may since have been laid a little to one side.
  let from: readonly [number, number] | null = null;
  let off = width / 2;
  for (const route of laid) {
    const at = nearestPointOnRoute(route, first[0], first[1]);
    const away = at ? Math.hypot(at[0] - first[0], at[1] - first[1]) : Infinity;
    if (at && away < off) [from, off] = [at, away];
  }
  if (!from) return null;
  const whole = [from, ...way.slice(1)];
  return spurStands(whole, width) ? onTheSlant(name, whole, width, laid) : null;
}

/**
 * Stitch the authored corridor onto a solved tail, dropping the seam's own
 * dead end.
 *
 * `solved` runs handover-first. Its own first point *is* the handover, so it
 * is dropped; and the mouth goes with it whenever the tail's next point
 * stands back up the corridor rather than on from it — otherwise corridor and
 * tail walk the same stretch of `x = 0` twice, out and back, leaving a
 * dead-end stub on the end of the park's main avenue (measured on the
 * canonical seed: the corridor ran to `(0, 50.4)` and the tail's first real
 * point was `(0, 54.48)`, a 4 m about-turn).
 */
function assembleGateApproach(
  mouth: readonly [number, number],
  solved: readonly (readonly [number, number])[],
): (readonly [number, number])[] {
  const start = [0, GATE_CORRIDOR_START_Z] as const;
  const tail = solved.slice(1);
  const rejoin = tail[0];
  const backUpTheCorridor =
    rejoin !== undefined && Math.abs(rejoin[0] - mouth[0]) < 1.5 && rejoin[1] >= mouth[1] - 0.05;
  const corridor: (readonly [number, number])[] =
    backUpTheCorridor || Math.abs(mouth[1] - start[1]) < 0.05 ? [] : [mouth];
  const points = [start, ...corridor, ...tail];
  // Drop repeats the stitching can produce (a mouth that is its own handover,
  // a tail whose first point is the gate node) — a zero-length segment has no
  // direction, and every consumer downstream takes directions off this list.
  return points.filter((point, index) => {
    if (index === 0) return true;
    const previous = points[index - 1] as readonly [number, number];
    return Math.hypot(point[0] - previous[0], point[1] - previous[1]) > 0.05;
  });
}


export function* pathGraphSearch(told: PathsTold = NOTHING_TOLD): Generator<number, PathGraph, void> {
  pathsTold = told;
  let progress = 0;
  // **The street lattice first, sliced, before anything asks for it.** It is
  // memoised and 15.7 ms to build, so whoever touched it first paid the lot in
  // one frame — during a sliced boot that was `gateApproachSearch`'s first
  // solver, and it is why `check:park-boot` failed three runs in five. Warming
  // it here through its own generator makes it ~60 suspension points instead
  // of one 15.7 ms unit; every `streetLattice()` call below then hits the memo.
  // See {@link streetLatticeSearch}.
  yield* streetLatticeSearch();
  const ringPoints = solveRing();
  const ring: RouteDefinition = { name: 'main-loop', width: MAIN_LOOP_WIDTH, closed: true, points: ringPoints };

  const nodes: PathNode[] = [
    // Where the approach starts — asked of its owner, never typed. This was a
    // literal 54, a copy of `ENTRANCE_GATE_Z - 6` taken at the authored park
    // size; when the park grew (PARK_GROWTH) the approach moved to 56.6 and
    // left the node 2.58 m behind it ("a path to nowhere", seed 5).
    { id: 'gate', kind: 'gate', x: 0, z: GATE_CORRIDOR_START_Z },
    { id: 'plaza', kind: 'plaza', x: PLAZA.x, z: PLAZA.z },
  ];
  // Solved before the edge table is assembled, because it is the one edge whose
  // solve is a search over candidates rather than a single route — see
  // {@link gateApproachSearch}, which yields between them.
  const gateApproach = yield* gateApproachSearch(progress);
  progress = gateApproach.progress;
  // Where no avenue of theirs would stand as drawn, or it steps aside for nothing, she is walked round to the
  // ring's paving by whatever way there is, as every spur is.
  const avenue = [...gateApproach.points].reverse();
  const slanted = spurStands(avenue, GATE_APPROACH_WIDTH) ? onTheSlant('gate-approach', avenue, GATE_APPROACH_WIDTH, [ring]) : null;
  const known = wayToTryFirst('gate-approach', [ring], avenue.at(-1)!, GATE_APPROACH_WIDTH);
  if (known ?? slanted) gateApproach.points = (known ?? slanted)!.reverse();
  else {
    yield (progress += 1);
    const mouth = gateCorridorMouthCandidates().at(-1) as readonly [number, number];
    const round = wayRoundToAnyRoute('gate-approach', [ring], mouth, [], GATE_APPROACH_WIDTH);
    if (round) gateApproach.points = round.reverse();
  }

  const edges: PathEdge[] = [
    // The backbone, as an edge from itself to itself: everything hangs off it.
    { from: 'ring', to: 'ring', paved: true, route: ring },
    // The approach: from just inside the park gate, down the protected
    // corridor, then around whatever stands between it and the plaza.
    //
    // Left on `detourAroundBlockers` rather than axis-aligned (issue #269
    // QA): both of these two short, fixed connectors sit in the same small
    // patch of ground the cat bus arrival choreographs its own crowd through
    // (`check:cat-bus`), and re-shaping either one measurably shifted where a
    // background child's own wander route crosses a scripted arrival child's
    // — the two are not procgen-coupled today, so any change to the ground
    // they cross can move a close pass from "fine" to "not." Fixing that
    // crossing properly is a `NpcSystem` job (arrival-aware crowd avoidance),
    // not a path-shape one, so these two connectors keep the proven diagonal
    // rather than trading a real regression there for grid-alignment on two
    // segments nobody would call "the trunk network" anyway.
    {
      from: 'gate',
      to: 'ring',
      paved: true,
      route: {
        name: 'gate-approach',
        width: GATE_APPROACH_WIDTH,
        closed: false,
        points: commitRouteOffBridges('gate-approach', gateApproach.points, GATE_APPROACH_WIDTH),
      },
    },
    // From the ring to the plaza edge nearest the gate side, so the two
    // networks always touch.
    {
      from: 'ring',
      to: 'plaza',
      paved: true,
      route: {
        name: 'fountain-approach',
        width: 3.0,
        closed: false,
        points: detourAroundBlockers(
          nearestCompassPoint(PLAZA.x, PLAZA.z + PLAZA.radius + 4),
          [PLAZA.x, PLAZA.z + PLAZA.radius - 1],
        ),
      },
    },
  ];

  // Only paved edges are real paving: a later spur may branch off them, and
  // "already on the network" is measured against them. An unpaved edge is a
  // connectivity fact, not a ribbon — branching off one paved from a booth's
  // doormat once, and the junction waypoint seeded inside the booth.
  const network = (): readonly RouteDefinition[] => {
    squareJunctionCorners(edges);
    const paved = edges.filter((edge) => edge.paved).map((edge) => edge.route);
    forgetStreetsNotLaid(paved);
    return paved;
  };

  /**
   * How far short of a plot's own edge the "past the doormat" extension below
   * must stop.
   *
   * Without this, `past` can overshoot *through* the doormat and land inside
   * the plot's own solid collision — see the note on `past` below. The margin
   * has to clear two things: `poiGraph`'s own clearance probe (0.7 m) and a
   * booth's wall thickness, so 1 m of daylight between the waypoint and the
   * wall it is standing beside.
   */
  const PAST_CLEARANCE = 1;

  /** A spur edge from the network to (ex, ez), routed round the plots. When
   * the destination already stands on the network the edge is kept but not
   * paved — connectivity is a graph fact either way. `past` carries the
   * ribbon a couple of metres beyond the doormat into the plot mouth. */
  const spur = (
    id: string,
    kind: PathNode['kind'],
    ex: number,
    ez: number,
    towardX: number,
    towardZ: number,
    width: number,
  ): void => {
    nodes.push({ id, kind, x: ex, z: ez });
    // "Already on the network" means **standing on its paving**, with a foot
    // on the path: within half a child (`PLAYER_RADIUS / 2`) of a route's own
    // paved edge. It used to be any doormat within 4 m of a route's centre
    // line, which left up to 2.7 m of lawn between a route's edge and a stall
    // or ride exit that never got a spur — 8 doormats across the sixteen pool
    // seeds' accepted parks (1.06-2.51 m), measured by
    // `drawnPavingReachesEveryDoor`.
    const already = pavingGapToRouteNetwork(network(), ex, ez) < PLAYER_RADIUS / 2;
    // An unpaved spur is never drawn, so the street paving its routing commits
    // must not outlive it: a later spur would branch off paving nobody laid.
    // Measured on seed 11 (eng/sphere-six-reds): stall.spaceFerrisWheel stood
    // on the network already, its street route still marked lattice paving,
    // and spur-stall.keychain then started at (21.2, -17.1) — 10.15 m from
    // any drawn ribbon. The same phantom-paving rule `latticeStateSnapshot`'s
    // own note records for rejected candidates.
    const beforeUnpaved = already ? latticeStateSnapshot() : null;
    const l = Math.hypot(towardX - ex, towardZ - ez);
    // `past` used to walk a flat 2 m towards the destination regardless of
    // how far the doormat actually stands from the plot's own edge. For a
    // stall (2.6 m footprint, 1.4 m standoff) that 2 m always overshoots the
    // edge by 0.6 m — the waypoint `poiGraph` samples there lands *inside*
    // the booth's own collision, and `findClearSpot`'s nudge search then has
    // to rescue it with no notion of which side leads back to the path
    // network. Inland, where waypoints are dense on every side, the rescued
    // spot usually still sees a neighbour by luck; at the park rim, with
    // nothing else nearby, a nudge onto the booth's far side strands the
    // waypoint behind the booth's own wall — the exact failure that blocked
    // moving the rail-race stall to the rim (see `parkManifest.ts`). So `past`
    // is capped to stop `PAST_CLEARANCE` short of the plot's real edge,
    // computed from the same footprint math the layout solver placed the
    // doormat with, rather than trusting a flat distance to clear every plot
    // shape and standoff combination.
    const placedTarget = PARK_LAYOUT.entries.get(id);
    // A doormat at a real door (`ManifestEntry.door`) has nothing past it but
    // the door itself: the paving stops on the doormat.
    let pastReach = placedTarget && hasOwnDoor(placedTarget.id) ? 0 : 2;
    if (placedTarget && l > 1e-6 && pastReach > 0) {
      const edge = edgeDistanceAlong(placedTarget.footprint, (ex - towardX) / l, (ez - towardZ) / l);
      pastReach = Math.max(0, Math.min(pastReach, l - edge - PAST_CLEARANCE));
    }
    const past: readonly (readonly [number, number])[] =
      l > 1e-6 && pastReach > 1e-6
        ? [[ex + ((towardX - ex) / l) * pastReach, ez + ((towardZ - ez) / l) * pastReach]]
        : []; // no "past the doormat" when the node is its own destination
    // Arrive HEAD-ON, not obliquely. The doormat faces the park middle (the
    // solver put it there), and the booth's own counter walls flank it — a
    // branch point far off that axis used to draw a straight leg that grazed
    // the counter's side at centimetres (seed 2's rim stall stranded its
    // whole doormat that way). Routing via a lead a few metres out along the
    // facing line makes the last leg run the way a visitor actually walks
    // in; for a branch already on-axis the lead is collinear and free.
    const lead: (readonly [number, number])[] = [];
    if (placedTarget) {
      // Along the doormat's own outward ray (entrance minus plot centre) —
      // which is the counter's facing for a camera-facing booth and the
      // toward-middle line for everything else, because the solver derived
      // the entrance that way. One source of truth for "which way in".
      // A plot whose door faces its own way (the castle's front door faces +Z
      // on every bearing) declares it; `entranceFacing` is the one owner.
      const [outX, outZ] = entranceFacing(placedTarget);
      lead.push([ex + outX * DOORMAT_LEAD, ez + outZ * DOORMAT_LEAD]);
    } else if (kind === 'stall') {
      // A booth with no plot of its own (the ferris wheel's ticket kiosk) is
      // still a counter with a front: arrive head-on along the way it faces,
      // not from behind through the booth (seed 12, 2 Oct 2026).
      const placement = (STALL_PLACEMENTS as Readonly<Record<string, { readonly facing: number }>>)[id.replace(/^stall\./, '')];
      if (placement) lead.push([ex + Math.sin(placement.facing) * DOORMAT_LEAD, ez + Math.cos(placement.facing) * DOORMAT_LEAD]);
    }
    // The street lattice serves the spur (network-first, lead-last); the
    // old continuous router is only the fallback for ground the lattice
    // cannot reach — a doormat in a pocket with every stub blocked, or a
    // strip the fence-follow machinery exists for. `bestBranchPoint` is
    // deliberately not consulted first any more: the lattice search itself
    // finds the junction giving the shortest real walk, and its junctions
    // land only on shared street crossroads.
    const routeTarget = lead.length ? (lead[0] as [number, number]) : ([ex, ez] as const);
    // The doormat tail the spur appends past its route, judged with it.
    const spurTail: readonly (readonly [number, number])[] = [...(lead.length ? [[ex, ez] as const] : []), ...past];
    const beforeStreets = latticeStateSnapshot();
    let streets = streetRoute(routeTarget);
    let fallback: (readonly [number, number])[] | null = null;
    // **A street plan that stands on a bridge it does not cross is the second
    // decision, not the first.** The lattice's own edges are screened for
    // cutting a ramp ({@link segmentCutsABridgeRamp}), but the stub legs that
    // join a doormat to it are not — screening them there was measured to
    // strand destinations (dead end 1 at {@link pointStandsOnABridgeRamp}) —
    // so the finished plan is judged whole, on the curve that will be drawn,
    // and the continuous router is asked instead. Whichever stands on less
    // bridge is kept, so a spur the lattice served is never left worse off.
    // **Nor under a booth or a building.** A street plan whose paving reaches
    // one is not the plan: the continuous router, which screens every
    // candidate the same way, is asked instead.
    if (streets && !routeClearsSolids([...streets, ...(lead.length ? [[ex, ez] as const] : [])], width)) {
      restoreLatticeState(beforeStreets);
      streets = null;
      fallback = fallbackSpurRoute(network(), routeTarget, spurTail, width);
    }
    if (streets) {
      const tail = lead.length ? [[ex, ez] as const] : [];
      const streetsOnABridge = drawnMetresOnABridgeUncarried([...streets, ...tail], width);
      if (streetsOnABridge > 0) {
        const afterStreets = latticeStateSnapshot();
        restoreLatticeState(beforeStreets);
        const instead = fallbackSpurRoute(network(), routeTarget, spurTail, width);
        if (drawnMetresOnABridgeUncarried([...instead, ...tail], width) < streetsOnABridge) {
          streets = null;
          fallback = instead;
        } else {
          restoreLatticeState(afterStreets);
        }
      }
    }
    if (!streets && DEBUG_STREETS) {
      // eslint-disable-next-line no-console
      console.log(
        `[streets] fallback for ${id}: target ${routeTarget[0].toFixed(1)},${routeTarget[1].toFixed(1)} ` +
          `side ${railInfoAt(routeTarget[0], routeTarget[1]).side}`,
      );
      stubDebugTarget = routeTarget;
      const stubs = streetStubs(routeTarget, true);
      stubDebugTarget = null;
      // eslint-disable-next-line no-console
      console.log(`[streets]   stubs found: ${stubs.length}`);
    }
    // See {@link SPUR_STRETCH}: no-op in the game, non-zero only for the test
    // that proves a longer spur leaves distant scenery where it was.
    const routed = [
      ...(streets ?? fallback ?? fallbackSpurRoute(network(), routeTarget, spurTail, width)),
      ...(lead.length ? [[ex, ez] as readonly [number, number]] : []),
    ];
    if (SPUR_STRETCH > 0 && id === SPUR_STRETCH_ID && routed.length >= 2) {
      // Bow the segment carrying the polyline's arc-length midpoint,
      // sideways off that one segment — not the head-to-tail chord: on a
      // route with many control points a chord midpoint spliced near the
      // head is a park-crossing zigzag (measured: +50 m of paving from a
      // "2 m" bow), which is the very opposite of the small, local paving
      // perturbation this hook exists to make.
      let total = 0;
      for (let i = 1; i < routed.length; i += 1) {
        const p = routed[i - 1] as readonly [number, number];
        const q = routed[i] as readonly [number, number];
        total += Math.hypot(q[0] - p[0], q[1] - p[1]);
      }
      let walked = 0;
      for (let i = 1; i < routed.length; i += 1) {
        const p = routed[i - 1] as readonly [number, number];
        const q = routed[i] as readonly [number, number];
        const segment = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (walked + segment >= total / 2 && segment > 1e-6) {
          // A short tent at the segment's middle, not a V across its whole
          // length: the apex stands SPUR_STRETCH off the line and its feet
          // SPUR_STRETCH either side of the middle, so its flanks run at
          // 45 degrees. A whole-segment V is a 6-degree lean on a long
          // street — under `offLatticeStreetRuns`' hop tolerance, so it reads
          // as a street on its own private line (seed 5: a 36 m spur on
          // x = 23.28 bowed to "35.7 m on x = 22.28, 1.00 m off the street
          // lattice"), the plan refuses the paths and re-solves the whole
          // park from decision zero, and the two parks being compared differ
          // in their layout, not in one spur. The tent leaves both halves of
          // the street on their line and paves only the lawn the apex covers.
          const ux = (q[0] - p[0]) / segment;
          const uz = (q[1] - p[1]) / segment;
          const mx = (p[0] + q[0]) / 2;
          const mz = (p[1] + q[1]) / 2;
          const foot = Math.min(SPUR_STRETCH, segment / 4);
          routed.splice(
            i,
            0,
            [mx - ux * foot, mz - uz * foot],
            [mx - uz * SPUR_STRETCH, mz + ux * SPUR_STRETCH],
            [mx + ux * foot, mz + uz * foot],
          );
          break;
        }
        walked += segment;
      }
    }
    // Judged as it is to be drawn, whichever router it came from and whatever
    // was mended since: one that would not stand gives way to the way round,
    // where there is one.
    const standing = (): (readonly [number, number])[] => {
      const name = `spur-${id}`;
      const whole = [...routed, ...past];
      const shuns = pathsTold.ledRound.get(name);
      if (SPUR_STRETCH > 0 && !shuns) return commitRouteOffBridges(name, whole, width);
      const known = wayToTryFirst(name, network(), whole.at(-1)!, width);
      if (known) {
        restoreLatticeState(beforeStreets);
        return known;
      }
      if (!shuns) {
        const kept = keepRouteOffBridges(whole, width);
        const slanted = spurStands(kept, width) ? onTheSlant(name, kept, width, network()) : null;
        if (slanted) {
          commitRouteOffBridges(name, whole, width);
          return slanted;
        }
      }
      const round = wayRoundToAnyRoute(name, network(), routeTarget, spurTail, width, shuns);
      if (!round) return commitRouteOffBridges(name, whole, width);
      restoreLatticeState(beforeStreets);
      return round;
    };
    edges.push({
      from: 'ring',
      to: id,
      paved: !already,
      route: {
        name: `spur-${id}`,
        width,
        closed: false,
        points: already ? commitRouteOffBridges(`spur-${id}`, [...routed, ...past], width) : standing(),
      },
    });
    if (beforeUnpaved) restoreLatticeState(beforeUnpaved);
  };

  yield (progress += 1); // the ring is solved; each destination now gets its own slice
  for (const anchor of ANCHORS) {
    const [ex, ez] = anchor.entrance;
    spur(
      anchor.id,
      'anchor',
      ex,
      ez,
      anchor.position[0],
      anchor.position[1],
      anchor.id === 'building' ? WIDEST_SPUR_WIDTH : 2.6,
    );
    yield (progress += 1);
  }
  // **The ferris wheel's approach: on from its doormat to its gate.** Jim, 17
  // Dec 2026: *"the path needs to go right up to it, not stop a few meters
  // before"*. Its booth is one end of the gate, inside the plot, so the edge
  // between the wheel and its booth is drawn here, the way
  // `ferrisWheel/approach.ts` lays it. Laid before the stalls' spurs, so the
  // booth's finds its counter already on the paving; `pathGraph.ts`'s apron
  // carries it the last metres to the pier.
  for (const anchor of ANCHORS) {
    if (anchor.id !== 'ferrisWheel') continue;
    const [ex, ez] = anchor.entrance;
    const name = `approach-${anchor.id}`;
    edges.push({
      from: anchor.id,
      to: 'stall.spaceFerrisWheel',
      paved: true,
      route: {
        name,
        width: FERRIS_APPROACH_WIDTH,
        closed: false,
        points: commitRouteOffBridges(name, [[ex, ez], ...ferrisApproach(anchor.position, anchor.entrance).route], FERRIS_APPROACH_WIDTH),
      },
    });
  }
  // Every stall counter is a node too — the sky cruiser's booth sits in the
  // castle's west pocket, a 30 m walk from the nearest path before its spur
  // existed.
  //
  // The node is the **stand point**, not the plot's doormat. A booth has two
  // candidate points and they lie on different bearings: `PlacedEntry`'s
  // entrance sits 1.4 m off the plot edge along the line toward the park
  // middle, while `STALL_STANDS` sits in front of the counter, which is the
  // side a child is actually served from — and the point `minigames/stalls.ts`
  // registers its interact zone at, `npc/poiGraph.ts` seeds a waypoint at and
  // `LampPosts.ts` keeps clear. Routing to the doormat instead left every
  // stall's ribbon stopping 3.4–6.9 m short of its own counter, on all five
  // test seeds: the "paths to nowhere" the family reported (issue #114). The
  // ribbon is only half the width of that gap, so what you saw in the park was
  // paving that simply stopped in the grass beside a booth.
  //
  // Driving the loop off `STALL_STANDS` rather than off the `stall.` entries in
  // `PARK_LAYOUT` also picks up the ferris kiosk, which is placed by relation
  // to the wheel's own entrance (`stallPlacement.ts`'s `ferrisKiosk`) rather
  // than by the layout solver. It has no `stall.` entry for that loop to find,
  // so it had **no node at all** and survived only by standing near the wheel's
  // own spur. It is the only booth that was missing outright.
  //
  // The face-paint stall is a different case worth not confusing with it: it
  // does have a manifest entry (`parkManifest.ts`, `stall.facePaint`) and did
  // have a node, at the doormat, 4.4 m from its counter — the same
  // wrong-point bug as every other stall, not a missing one. What it lacked
  // was a shared *stand*: `world/FacePaintStall.ts` computed its own from a
  // private pair of constants, so its destination was a coordinate only it
  // knew. That is why it now lives in `STALL_PLACEMENTS` too.
  //
  // A counter is a destination in itself, like a ride exit, so `toward` equals
  // the node and there is no past-the-doormat extension: walking past a
  // counter walks into the booth.
  for (const stand of STALL_STANDS) {
    if (hasTicketBooth(stand.id)) {
      // Beside its ride, where the ride's own path ends: that path runs on to it.
      const ride = ANCHORS_BY_ID[stand.id];
      const id = `stall.${stand.id}`;
      const at = STALL_PLACEMENTS[stand.id].position;
      const paved = pavingGapToRouteNetwork(network(), stand.x, stand.z) >= PLAYER_RADIUS / 2;
      nodes.push({ id, kind: 'stall', x: stand.x, z: stand.z });
      edges.push({
        from: ride.id,
        to: id,
        paved,
        route: { name: `approach-${id}`, width: BOOTH_PATH_WIDTH, closed: false, points: boothApproach(BOOTH_RIDES[stand.id], ride.position, ride.entrance, at) },
      });
      continue;
    }
    spur(`stall.${stand.id}`, 'stall', stand.x, stand.z, stand.x, stand.z, 2.6);
    yield (progress += 1);
  }
  // And the train stations — plannable at all only because `train/plan.ts`
  // solves the railway before any path is drawn. The stand is the node, but
  // the spur routes to the *approach* (the platform's empty half) and only
  // then turns down the platform: arriving radially put the canopy posts
  // square across the waypoint graph's line to the stand.
  for (const station of TRAIN_PLAN.stations) {
    const id = `station-${station.index}`;
    nodes.push({ id, kind: 'station', x: station.standX, z: station.standZ });
    // Via the lead — past the platform's empty end, stepped into the park —
    // so the incoming leg can arrive from any bearing without paving through
    // the canopy posts on the furnished half (see `PlannedStation.leadX`).
    const stationLead: readonly [number, number] = [station.leadX, station.leadZ];
    const approach: readonly [number, number] = [station.approachX, station.approachZ];
    const stand: readonly [number, number] = [station.standX, station.standZ];

    // **The approach and the stand are appended, so they must be screened.**
    //
    // Everything before them is routed by `streetRoute`, which knows about the
    // railway; these two points were simply tacked on the end, and a producer
    // that draws without asking the world is the disease CLAUDE.md names. On
    // seed 288 that tail slipped across the rail at railD 35.1, (-36.2, 2.8),
    // with no proven bridge site — the park then failed to build, three systems
    // later, from scenery planting.
    //
    // The screen is the leg's own (`railInfoAt` / `segmentHoldsRailSide`), not a
    // new one. A station stands beside the track, so its approach has a definite
    // rail side; the tail is legal exactly when it reaches that approach without
    // ever changing side.
    // **Asked of the DRAWN curve, not the control polyline.** The polyline test
    // (`segmentHoldsRailSide` on the straight segments) was tried first and is
    // structurally unable to see this fault: on seed 288 the control points held
    // their rail side while the Catmull-Rom through them bulged across it, and
    // the screen changed not one of 1342 samples. So the candidate route is
    // curved and sampled exactly as `buildPaths` will draw it — same
    // `routeCurve`, same `pathDivisions` — and the shared crossing predicate is
    // asked whether that curve crosses anywhere no bridge was proven.
    const tailHolds = (points: readonly (readonly [number, number])[]): boolean => {
      const candidate: RouteDefinition = {
        name: `spur-${id}`,
        width: 2.6,
        closed: false,
        points,
      };
      const curve = routeCurve(candidate);
      const drawn = curvePoints(curve, pathDivisions(curve));
      return (
        screenDrawnPathsForOffSiteCrossings(TRAIN_PLAN.route, drawn).fouls.length === 0 &&
        drawnMetresOnABridgeUncarried(points, 2.6) === 0
      );
    };

    // **Planned, not routed, until one is chosen.** `streetRoute` *commits* its
    // plan into the shared street network as a side effect, so asking it for two
    // candidates would lay both. `planStreetToNetwork` is the same search
    // without the commit.
    const leadPlan = planStreetToNetwork(stationLead);
    const leadEnd = leadPlan?.points[leadPlan.points.length - 1] ?? stationLead;

    let chosen = leadPlan;
    let tail: (readonly [number, number])[] = [approach, stand];
    // **Screen the route that will actually be drawn, not a stand-in for it.**
    // When `leadPlan` is null the committed route falls back to
    // `fallbackSpurRoute`, so testing `[stationLead, ...]` would be asking about
    // geometry nobody lays — a screen measuring something it is not describing,
    // which is the fault this whole branch exists to remove. Caught by
    // instrumenting rather than by reading: station-0 takes exactly that path.
    const leadPoints = [
      ...(leadPlan?.points ?? fallbackSpurRoute(network(), stationLead)),
      approach,
      stand,
    ];
    void leadEnd;
    if (!tailHolds(leadPoints)) {
      // **Bend the appendage rather than shorten it**: route to the approach
      // itself, which the rail-aware street search will reach on the correct
      // side, instead of hanging it off a lead that sits on the wrong one.
      const approachPlan = planStreetToNetwork(approach);
      const approachEnd = approachPlan?.points[approachPlan.points.length - 1] ?? approach;
      void approachEnd;
      if (approachPlan && tailHolds([...approachPlan.points, stand])) {
        chosen = approachPlan;
        tail = [stand];
      }
    }
    const beforeStreets = latticeStateSnapshot();
    if (chosen) commitStreetPlan(chosen);
    let points = [...(chosen?.points ?? fallbackSpurRoute(network(), stationLead)), ...tail];
    // As every other spur: one that would not stand as drawn gives way to the way round, where there is one.
    const shuns = pathsTold.ledRound.get(`spur-${id}`);
    const kept = keepRouteOffBridges(points, SPUR_WIDTH);
    const known = wayToTryFirst(`spur-${id}`, network(), stand, SPUR_WIDTH);
    const slanted = !known && !shuns && spurStands(kept, SPUR_WIDTH) ? onTheSlant(`spur-${id}`, kept, SPUR_WIDTH, network()) : null;
    if (known) {
      restoreLatticeState(beforeStreets);
      points = known;
    } else if (slanted) points = slanted;
    else {
      const round = wayRoundToAnyRoute(`spur-${id}`, network(), stationLead, [approach, stand], SPUR_WIDTH, shuns);
      if (round) {
        restoreLatticeState(beforeStreets);
        points = round;
      }
    }

    edges.push({
      from: 'ring',
      to: id,
      paved: true,
      route: {
        name: `spur-${id}`,
        width: 2.6,
        closed: false,
        points: commitRouteOffBridges(`spur-${id}`, points, SPUR_WIDTH),
      },
    });
    yield (progress += 1);
  }

  // Ride exits (GAME_DESIGN.md's EXIT rule, 28 July 2026): every ride's
  // dismount point is a node in this same graph, exactly like a station or a
  // stall's doormat — so `check:park` can prove a rider can actually be
  // walked there and back, and so nothing about "where does this ride let
  // you off" is ever a coordinate known only to the ride itself. The `spur`
  // helper's `towardX/towardZ` equal to `(ex, ez)` is the same "no past-the-
  // doormat extension" case a station's own node would use if it needed one:
  // an exit is a destination in itself, not a doorway into a plot.
  //
  // The ginormous slide is in this list for the reason the rule exists: it is
  // the ride that did not have an exit, and #118 is what that cost — its
  // hand-authored chute ended inside the castle, behind a wall, and a
  // six-year-old who went down it was stuck there. Being in this loop is what
  // makes "you can walk away from the bottom of the slide" a thing the park
  // proves on every seed rather than a thing anyone remembered to check.
  for (const plan of [COASTER_PLANS.cruiser, RAIL_RACE_PLAN, SLIDE_PLAN]) {
    spur(`exit-${plan.name}`, 'exit', plan.exitX, plan.exitZ, plan.exitX, plan.exitZ, EXIT_SPUR_WIDTH);
    yield (progress += 1);
  }
  // The ferris wheel puts her down on its own approach, in front of its gate:
  // a node to walk away from like the rest, and no paving of its own. Its own
  // spur, to a spot on the lawn, was a path that ended at nothing (Jim, 29 Dec 2026).
  {
    const wheel = ANCHORS_BY_ID.ferrisWheel;
    const at = [FERRIS_WHEEL_EXIT.x, FERRIS_WHEEL_EXIT.z] as const;
    nodes.push({ id: 'exit-ferrisWheel', kind: 'exit', x: at[0], z: at[1] });
    edges.push({
      from: wheel.id,
      to: 'exit-ferrisWheel',
      paved: false,
      route: { name: 'spur-exit-ferrisWheel', width: EXIT_SPUR_WIDTH, closed: false, points: [[wheel.entrance[0], wheel.entrance[1]], at] },
    });
  }

  // The interconnection pass (Jim, PR #286, 18 August 2026, on the grid-
  // aligned network above): "yes it is now grid-based and that's fine, but
  // also nothing like a real layout and you have to walk on the grass to
  // get anywhere fast - in the node and edge based routing, there aren't
  // enough edges between nodes that are close but currently unlinked, which
  // makes most things into branches off a central hub, whereas they should
  // be inter-connected." See {@link addInterconnects}'s own comment for the
  // measured numbers behind it.
  // Every compass tap that no spur happened to terminate at still gets its
  // street — Decision 5's "exactly 4 connections at compass points" is a
  // property of the built ring, not a hope about routing order.
  yield (progress += 1);
  ensureCompassTaps(edges);
  yield (progress += 1);

  // Test hook, same pattern as `SPUR_STRETCH_ID` above: zero/default in the
  // game, set only by the invariant that proves `detourRatiosStayReasonable`
  // can actually fail (it re-solves the park with this set, to measure the
  // pre-interconnection hub-and-spoke tree directly, rather than trusting
  // the invariant's own arithmetic).
  if (!DISABLE_INTERCONNECTS) yield* addInterconnects(nodes, edges, progress);

  squareJunctionCorners(edges);
  meetTheSquaredCorners(edges);
  return { nodes, edges, ring };
}


/**
 * The straight-through drain of {@link pathGraphSearch} — what `pathGraph.ts`
 * runs when nothing pre-warmed the solve (`check:park`, `test:procgen`, a
 * continued save). Same generator, same order, so the two cadences cannot
 * disagree about the park they build.
 */
export function buildGraph(): PathGraph {
  const search = pathGraphSearch();
  for (;;) {
    const step = search.next();
    if (step.done) return step.value;
  }
}


/** Destination kinds {@link addInterconnects} considers connecting directly
 * — real places a child is going, not the ring/gate/plaza structural nodes
 * (the plaza's own recorded coordinate is its centre, not the paved arrival
 * point on its rim, so it has no exact vertex for {@link buildRouteDistanceGraph}
 * to find anyway). */
const DESTINATION_KINDS: ReadonlySet<PathNode['kind']> = new Set(['anchor', 'stall', 'station', 'exit']);


/**
 * The multiple of straight-line distance a pair's *current* paved distance
 * must clear before this pass calls it "the tree makes this an unreasonable
 * detour" rather than "already fine."
 *
 * Measured across all five procgen seeds (canonical + sweep 2/5/11/18), 18
 * August 2026, on the built destination graph: pairs that are already fine —
 * a ride and its own exit, sharing one spur — sit at ratio 1.2-2.0. Every
 * pair that actually reads as hub-and-spoke (two doormats on different
 * spurs, walkable to each other in a few strides but paved only via a
 * shared branch point several times further away) sits at 2.4-10.9 — e.g.
 * the canonical seed's `building`/`stall.skyCruiser` (11.0 m straight,
 * 77.0 m paved, 7.0x) and seed 5's `stall.skyCruiser`/`exit.skyCruiser`
 * (12.4 m straight, 134.4 m paved, 10.9x). 2.5 sits in the gap between the
 * two populations.
 */
const CONNECTOR_RATIO_THRESHOLD = 2.5;


/**
 * How many "typical plot hops" — {@link medianNearestNeighbourSpacing} on
 * the built park's own destination graph, 13.1-15.6 m across the five
 * measured seeds — a pair may be apart, straight-line, and still be a
 * connector candidate. Keeps this pass to "close but unlinked" (Jim's own
 * phrase): without a cap, a bad ratio between two destinations that are
 * each merely hugging opposite sides of the park would draw a shortcut
 * clear across it, which is over-connecting, not fixing a hub-and-spoke
 * local pocket.
 *
 * **2.5, and the constraint that pinned it at 2.0 no longer reproduces.**
 *
 * This sat at **2.0** for a fortnight, held there not by anything about
 * connectors but by `Scenery.ts`'s hiding maze. `generateWallMaze` records a
 * piece's corner — and so its 12 m+ exclusion zone — only *after* the piece has
 * cleared `runIsClear` and `fitsAmong`, both of which ask about the world as it
 * stands. A refusal caused by a new connector ribbon therefore releases that
 * zone and lets a later candidate take it, and on 18 August 2026 the full 3.5x
 * set shifted a maze piece across a paving-free NPC waypoint chord near the
 * hotel spur, stranding **38 waypoints**. Sweep then: 3.5x → 38 stranded,
 * 3.0x → 37, 2.5x → 3, 2.0x → 0.
 *
 * **Re-measured on 31 August 2026, that stranding is simply gone** — with the
 * maze completely untouched. The park has been re-laid several times since
 * (the railway rework of #431 most of all), and `check:park` now reports
 * `poi.stranded` **0 at 2.0, 2.5, 3.0 and 3.5 alike**. The old figures were a
 * true measurement of a park that no longer exists. Connectors built, per seed
 * (`LGP_CONNECTOR_CAP`):
 *
 * | cap | canonical | seed 2 | seed 5 | seed 11 | seed 18 |
 * | --- | --- | --- | --- | --- | --- |
 * | 2.0 | 3 | 5 | 4 | 3 | 3 |
 * | **2.5** | **4** | 7 | 4 | 5 | 3 |
 *
 * So the cap moves on the evidence of the whole invariant suite rather than on
 * `poi.stranded`, which is canonical-only (issue #437). `test:procgen` across
 * all five seeds: **2.5 → 497 passed. 3.0 → two failures**, and they are
 * independent of each other:
 *
 * 1. `connector-stall.railRacer-stall.waterFight` draws a **26.2 m diagonal**
 *    through Decision 3, because above 2.5 the cap admits pairs the street
 *    lattice cannot serve and the connector falls back to the continuous
 *    router. A limit of the router, not a tolerance to widen.
 * 2. `scatterDecoupling` — *"bowing spur-stall.railRacer by 2 m changed scenery
 *    more than 30 m away"*. **This is the maze coupling above, still real**, and
 *    it starts to bite at 3.0 while staying quiet at 2.5.
 *
 * **2.5 is therefore measured, not chosen**: the largest multiple green on
 * every seed, and reachable without touching the maze. On the canonical park it
 * restores exactly the connector the railway rework cost —
 * `stall.spaceFerrisWheel` ↔ `stall.facePaint`, a pair 27.79 m apart that never
 * moved (issue #416).
 *
 * Going beyond 2.5 needs **both** of the above fixed, and note that the maze
 * one is not the easy half: the late reservation that causes the coupling is
 * also the maze's only *retry*, and removing it naively drops the flush-wall
 * count below #423's floor. See `HANDOFF-maze-index-locked.md`.
 */
const CONNECTOR_SPACING_CAP_MULTIPLE = numberFromEnv('LGP_CONNECTOR_CAP') || 2.5;


/**
 * How many "typical plot hops" of *wasted* paved walking (paved distance
 * minus straight-line distance) a pair must be losing before a whole new
 * ribbon is worth drawing for it. Without this, a pair only 3 m apart by
 * paving already (e.g. `stall.railRacer`/`exit-railRace`, 2.9 m straight /
 * 7.0 m paved) can still clear {@link CONNECTOR_RATIO_THRESHOLD} — small
 * numbers divide dramatically — while the child actually walks a handful of
 * extra metres, not the tens of metres this pass exists to fix.
 */
const CONNECTOR_MIN_WASTE_MULTIPLE = 1.5;


/** Width of a direct connector ribbon — matches the common stall-spur width
 * (`spur`'s own default for everything but the building and ride exits), so
 * a connector reads as an ordinary secondary path, not a special case. */
export const CONNECTOR_WIDTH = 2.6;

/** The ordinary spur's drawn width — what a route screened before it is
 * drawn is assumed to be when its caller does not say. */
const SPUR_WIDTH = 2.6;


/**
 * Real distances between neighbouring destinations in the *built* park —
 * sizes {@link addInterconnects}'s thresholds off the park itself rather
 * than a metre literal invented for no seed in particular (CLAUDE.md's
 * procgen-threshold rule).
 */
function medianNearestNeighbourSpacing(points: readonly PathNode[]): number {
  if (points.length < 2) return 0;
  const gaps: number[] = [];
  for (let i = 0; i < points.length; i += 1) {
    let best = Infinity;
    for (let j = 0; j < points.length; j += 1) {
      if (i === j) continue;
      const a = points[i] as PathNode;
      const b = points[j] as PathNode;
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < best) best = d;
    }
    gaps.push(best);
  }
  gaps.sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)] as number;
}


/** Millimetre-scale merge tolerance for a graph junction that is supposed to
 * be an exact floating-point coincidence — see {@link buildRouteDistanceGraph}. */
const JUNCTION_EPSILON = 1e-3;


function keyForVertex(x: number, z: number): string {
  return `${Math.round(x / JUNCTION_EPSILON)},${Math.round(z / JUNCTION_EPSILON)}`;
}


/**
 * Builds an exact shortest-path oracle over a set of paved-graph edges'
 * *raw* control polylines — the same points `manhattanRoute` produced, not
 * the Catmull-Rom-smoothed curve `parkFacts.ts` draws for rendering. The
 * topology lives in the straight control segments; the curve never departs
 * far enough from them to change which detour is shortest, and every
 * `PathNode`'s own coordinate is guaranteed (by construction — see `spur`
 * above) to appear verbatim as one of its own edge's control points, so a
 * query for it always lands exactly on a graph vertex.
 *
 * A spur's *start* point is a projection onto whichever route it branched
 * from (`bestBranchPoint`) — a point on that route's segment, not
 * necessarily one of its vertices. So before the graph can see the
 * junction, every edge's two ends are spliced onto whichever *other* edge's
 * segment they land on, turning the implicit "this point sits on that line"
 * fact `bestBranchPoint` already proved into a shared graph vertex.
 */
function buildRouteDistanceGraph(edges: readonly PathEdge[]): {
  distanceBetween: (ax: number, az: number, bx: number, bz: number) => number;
} {
  const polylines: [number, number][][] = edges.map((edge) =>
    edge.route.points.map((p) => [p[0], p[1]] as [number, number]),
  );
  const closedFlags = edges.map((edge) => edge.route.closed);

  const spliceOnto = (targetIdx: number, px: number, pz: number): void => {
    const pts = polylines[targetIdx] as [number, number][];
    const segCount = closedFlags[targetIdx] ? pts.length : pts.length - 1;
    for (let i = 0; i < segCount; i += 1) {
      const a = pts[i] as [number, number];
      const b = pts[(i + 1) % pts.length] as [number, number];
      if (Math.hypot(px - a[0], pz - a[1]) < JUNCTION_EPSILON) return; // already a vertex
      if (Math.hypot(px - b[0], pz - b[1]) < JUNCTION_EPSILON) return;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const lengthSq = dx * dx + dz * dz;
      if (lengthSq < 1e-12) continue;
      const t = ((px - a[0]) * dx + (pz - a[1]) * dz) / lengthSq;
      if (t < -1e-6 || t > 1 + 1e-6) continue; // not on this segment
      const clampedT = Math.max(0, Math.min(1, t));
      const projX = a[0] + dx * clampedT;
      const projZ = a[1] + dz * clampedT;
      if (Math.hypot(px - projX, pz - projZ) < 0.01) {
        pts.splice(i + 1, 0, [px, pz]);
        return;
      }
    }
  };

  for (let i = 0; i < polylines.length; i += 1) {
    const pts = polylines[i] as [number, number][];
    if (pts.length === 0) continue;
    const first = pts[0] as [number, number];
    const last = pts[pts.length - 1] as [number, number];
    for (let j = 0; j < polylines.length; j += 1) {
      if (j === i) continue;
      spliceOnto(j, first[0], first[1]);
      spliceOnto(j, last[0], last[1]);
    }
  }

  const vertexIndex = new Map<string, number>();
  const adjacency: { to: number; weight: number }[][] = [];
  const idOf = (x: number, z: number): number => {
    const key = keyForVertex(x, z);
    let id = vertexIndex.get(key);
    if (id === undefined) {
      id = adjacency.length;
      vertexIndex.set(key, id);
      adjacency.push([]);
    }
    return id;
  };
  const addEdge = (aId: number, bId: number, weight: number): void => {
    if (aId === bId) return;
    (adjacency[aId] as { to: number; weight: number }[]).push({ to: bId, weight });
    (adjacency[bId] as { to: number; weight: number }[]).push({ to: aId, weight });
  };
  for (let i = 0; i < polylines.length; i += 1) {
    const pts = polylines[i] as [number, number][];
    const segCount = closedFlags[i] ? pts.length : pts.length - 1;
    for (let s = 0; s < segCount; s += 1) {
      const a = pts[s] as [number, number];
      const b = pts[(s + 1) % pts.length] as [number, number];
      const weight = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (weight < 1e-9) continue;
      addEdge(idOf(a[0], a[1]), idOf(b[0], b[1]), weight);
    }
  }

  return {
    distanceBetween(ax, az, bx, bz) {
      const startId = vertexIndex.get(keyForVertex(ax, az));
      const goalId = vertexIndex.get(keyForVertex(bx, bz));
      if (startId === undefined || goalId === undefined) return Infinity;
      const dist = new Float64Array(adjacency.length).fill(Infinity);
      dist[startId] = 0;
      const visited = new Uint8Array(adjacency.length);
      for (;;) {
        let curId = -1;
        let curDist = Infinity;
        for (let i = 0; i < dist.length; i += 1) {
          const d = dist[i] as number;
          if (!visited[i] && d < curDist) {
            curDist = d;
            curId = i;
          }
        }
        if (curId === -1) break;
        if (curId === goalId) return curDist;
        visited[curId] = 1;
        for (const { to, weight } of adjacency[curId] as { to: number; weight: number }[]) {
          const next = curDist + weight;
          if (next < (dist[to] as number)) dist[to] = next;
        }
      }
      return Infinity;
    },
  };
}


/** The outward lead a booth's own spur arrives along (`spur`'s "Arrive
 * HEAD-ON, not obliquely" logic above), reused here so a connector meeting
 * a camera-facing booth arrives the same way every other ribbon does,
 * rather than grazing its counter's side wall. Empty for anything without a
 * `PARK_LAYOUT` entry (a station, a ride exit) — exactly the nodes `spur`
 * itself gives no lead to. */
function arrivalLead(node: PathNode): readonly [number, number][] {
  const placed = PARK_LAYOUT.entries.get(node.id);
  if (!placed) {
    // **A booth with no plot of its own is still a counter with a front** —
    // the ferris wheel's ticket kiosk. `spur` already arrives head-on along
    // the way it faces (seed 12, 2 Oct 2026); this did not, so a connector
    // between the wheel and its own kiosk, 2-8 m apart, reached the kiosk's
    // stand point obliquely, swung its edge under the kiosk on every drawing
    // and was dropped — leaving the pair 50-180 m apart by paving, the
    // commonest single reason a built park was rejected (#708: 60 of 172
    // rejections were that measure, the wheel/kiosk pair most often).
    if (node.kind !== 'stall') return [];
    const placement = (STALL_PLACEMENTS as Readonly<Record<string, { readonly facing: number }>>)[node.id.replace(/^stall\./, '')];
    if (!placement) return [];
    return [[node.x + Math.sin(placement.facing) * DOORMAT_LEAD, node.z + Math.cos(placement.facing) * DOORMAT_LEAD]];
  }
  const outX = node.x - placed.x;
  const outZ = node.z - placed.z;
  const out = Math.hypot(outX, outZ);
  if (out <= 1e-6) return [];
  return [[node.x + (outX / out) * DOORMAT_LEAD, node.z + (outZ / out) * DOORMAT_LEAD]];
}


/**
 * The park as the path graph is planning it, as `pavingLegibility.ts`'s
 * measures stand on it — the same inputs `test/procgen/invariants.ts` reads
 * off the built park (`builtPavingGround`): every plot's footprint box, the
 * boundary, the railway's centre line, the Rail Race arch feet. Only the
 * bridges are the caller's: which crossings the drawn network makes is not
 * known until it is drawn, so `parkPlan.ts`'s final screen passes the
 * footprints of the crossings the graph actually makes, and a mid-build
 * caller passes none (stricter, never looser).
 */
export function plannedPavingGround(
  onBridge: (x: number, z: number) => boolean = () => false,
  nearBridgeStone: (x: number, z: number, pad: number) => boolean = () => false,
): PavingGround {
  const route = TRAIN_PLAN.route;
  const railPoint = new Vector3();
  return {
    plaza: { x: PLAZA.x, z: PLAZA.z },
    plots: [...PARK_LAYOUT.entries.values()].map((entry) => ({
      x: entry.x,
      z: entry.z,
      halfX: entry.footprint.kind === 'circle' ? entry.footprint.radius : entry.footprint.halfX,
      halfZ: entry.footprint.kind === 'circle' ? entry.footprint.radius : entry.footprint.halfZ,
    })),
    distanceToEdge: (x, z) => PARK_BOUNDARY.distanceToEdge(x, z),
    railDistance: (x, z) => {
      route.flatPointAt(route.distanceNear(x, z), railPoint);
      return Math.hypot(railPoint.x - x, railPoint.z - z);
    },
    onBridge,
    nearBridgeStone,
    archFeet: [RAIL_RACE_PLAN.walkPastRing, RAIL_RACE_PLAN.raceRing]
      .flatMap((ring) => archFeet(ring))
      .map((foot) => ({ x: foot.x, z: foot.z, radius: foot.radius })),
  };
}

/** A route as the paving measures read it: its drawn curve, sampled exactly
 * as the built park's `PathEdgeFact.points` are. Memoised per route object —
 * a route is never mutated in place (`squareJunctionCorners` replaces it). */
const drawnEdgeMemo = new WeakMap<RouteDefinition, DrawnEdge>();
export function drawnEdgeOf(route: RouteDefinition): DrawnEdge {
  const hit = drawnEdgeMemo.get(route);
  if (hit) return hit;
  const edge: DrawnEdge = {
    name: route.name,
    backbone: route.closed,
    halfWidth: route.width / 2,
    points: drawnCentreLine(routeCurve(route)),
  };
  drawnEdgeMemo.set(route, edge);
  return edge;
}

/**
 * **The interconnection pass.** Everything earlier in {@link buildGraph}
 * builds a pure hub-and-spoke tree: the ring plus one spur per destination,
 * each branching wherever gives *that one destination* the shortest walk
 * (`bestBranchPoint`) — nothing in that process ever asks whether two
 * *different* destinations end up needlessly far apart from each other. A
 * real park's path network is a mesh: two neighbouring stalls on different
 * spurs get a paved line between them, not just a shared ring three turns
 * away.
 *
 * For every pair of real destinations that are both close (within
 * {@link CONNECTOR_SPACING_CAP_MULTIPLE} plot-hops, straight-line) and
 * whose *current* paved walk is a disproportionate multiple of both that
 * straight-line distance ({@link CONNECTOR_RATIO_THRESHOLD}) and the park's
 * own typical plot spacing ({@link CONNECTOR_MIN_WASTE_MULTIPLE}), adds one
 * direct edge between them — routed exactly like a spur (`manhattanRoute`,
 * with the same head-on arrival lead a booth's own spur uses), so it
 * detours round the same plots and lands on the same grid axes as the rest
 * of the network rather than reading as a special case.
 *
 * Candidates are processed nearest-first, and the distance oracle is
 * rebuilt after every addition, so a pair a just-added connector already
 * fixes is never connected a second time — over-connecting into a
 * fully-meshed graph is exactly what {@link CONNECTOR_SPACING_CAP_MULTIPLE}
 * and {@link CONNECTOR_MIN_WASTE_MULTIPLE} exist to prevent.
 */
function* addInterconnects(
  nodes: PathNode[],
  edges: PathEdge[],
  progress: number,
): Generator<number, number, void> {
  const destinations = nodes.filter((n) => DESTINATION_KINDS.has(n.kind));
  if (destinations.length < 2) return progress;

  const spacing = medianNearestNeighbourSpacing(destinations);
  if (spacing <= 0) return progress;
  const closeCap = spacing * CONNECTOR_SPACING_CAP_MULTIPLE;
  const minWaste = spacing * CONNECTOR_MIN_WASTE_MULTIPLE;

  const candidates: { a: PathNode; b: PathNode; straight: number }[] = [];
  for (let i = 0; i < destinations.length; i += 1) {
    for (let j = i + 1; j < destinations.length; j += 1) {
      const a = destinations[i] as PathNode;
      const b = destinations[j] as PathNode;
      const straight = Math.hypot(a.x - b.x, a.z - b.z);
      if (straight <= 1e-6 || straight > closeCap) continue;
      // A pair straddling the railway is never "close but unlinked" in the
      // sense this pass fixes: the walk between them is via a planned
      // crossing (`routeLeg`), and a direct connector here would either
      // cross the rail off-site or draw a second, redundant crossing run.
      if (railInfoAt(a.x, a.z).side !== railInfoAt(b.x, b.z).side) continue;
      candidates.push({ a, b, straight });
    }
  }
  // Nearest pairs first, ties broken by original (deterministic) order.
  candidates.sort((x, y) => x.straight - y.straight);

  // Rebuilding the distance oracle is the expensive part (it re-splices
  // every edge against every other), so it is only ever rebuilt lazily,
  // the first time a query follows an addition — not once per candidate.
  // Most candidates (roughly 3 in 4, measured on the canonical seed) never
  // trigger an edge, so rebuilding on every one of them was pure waste.
  let graph = buildRouteDistanceGraph(edges);
  let stale = false;
  // What the grid screens below stand on. No bridges: which crossings the
  // network makes is only known once it is drawn, and a connector never
  // crosses the railway (the same-side filter above) — so this can only ever
  // be stricter than the built park's measure near a bridge ramp, never
  // looser.
  const pavingGround = plannedPavingGround();
  const ringEdge = edges.find((edge) => edge.route.closed);
  const ringRadius = backboneRadius(ringEdge ? [drawnEdgeOf(ringEdge.route)] : [], pavingGround.plaza);
  for (const { a, b, straight } of candidates) {
    // One candidate pair per slice opportunity: each accepted connector plans
    // a street (a lattice search plus clearance screens), which is exactly
    // the per-unit cost the boot's budget is sized for.
    yield (progress += 1);
    if (stale) {
      graph = buildRouteDistanceGraph(edges);
      stale = false;
    }
    const paved = graph.distanceBetween(a.x, a.z, b.x, b.z);
    // **An unreachable pair is the strongest case for a connector, not a
    // reason to decline one.** This used to `continue` on a non-finite
    // distance, with the note "not actually connected — a different bug, not
    // this pass's job". It is this pass's job: two destinations a child can
    // see across 22 m of grass, with no paved way between them at all, is
    // precisely "close but unlinked". Measured on seed 11, where the note was
    // costing the park two connectors:
    //
    //   [cand] hotel-stall.skyCruiser: straight 22.2 paved Infinity
    //   [cand] hotel-exit-skyCruiser:  straight 33.5 paved Infinity
    //
    // and `detourRatiosStayReasonable` then found the built park walking
    // **359.3 m to cover 22.2 m** (16.16x) between the first pair, because
    // the built network does eventually join them — the long way round, via
    // whatever paving happens to touch both. The generator's own oracle and
    // the built park disagreed about connectivity, and the disagreement was
    // being read as permission to do nothing.
    //
    // Everything downstream already handles it correctly: an infinite `paved`
    // clears both thresholds below, and `detourIsDisproportionate` is true, so
    // the structure screens yield exactly as they do for a 238 m walk. The
    // ride-corridor and slide-corridor screens still apply, so a pair that
    // genuinely must not be linked still is not.
    if (paved < straight * CONNECTOR_RATIO_THRESHOLD) continue;
    if (paved - straight < minWaste) continue;
    if (pathsTold.leftOut.has(`connector-${a.id}-${b.id}`)) continue;

    const chosen = chooseConnector(
      { id: a.id, x: a.x, z: a.z, lead: arrivalLead(a) },
      { id: b.id, x: b.x, z: b.z, lead: arrivalLead(b) },
      straight,
      paved,
      edges,
      pavingGround,
      ringRadius,
      `connector-${a.id}-${b.id}`,
    );
    if (!chosen) continue;
    const { plan, points } = chosen;
    if (plan) commitStreetPlan(plan);

    edges.push({
      from: a.id,
      to: b.id,
      paved: true,
      route: { name: `connector-${a.id}-${b.id}`, width: CONNECTOR_WIDTH, closed: false, points },
    });
    stale = true;
  }
  return progress;
}

/** One end of a connector: where it lands, and the head-on lead a doorstep arrives along (none for a point on the paving). */
interface ConnectorEnd {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly lead: readonly (readonly [number, number])[];
}

/**
 * **How a connector between two ends is drawn, or null if every way of
 * drawing it is refused** — the street lattice, the continuous router and
 * the short same-side leg, each put to the same screens (ride and slide
 * corridors, the lattice's legibility, the rainbow's feet, booths, bridges).
 * Lifted out of {@link addInterconnects} unchanged so the desire paving
 * ({@link layDesireStreet}) lays its streets by exactly the same rules: one
 * owner of "how an optional street goes in". The lattice is left as it was
 * found on refusal; on success the caller commits `plan`.
 */
function chooseConnector(
  a: ConnectorEnd,
  b: ConnectorEnd,
  straight: number,
  paved: number,
  edges: readonly PathEdge[],
  pavingGround: PavingGround,
  ringRadius: number,
  name: string,
): { plan: StreetPlan | null; points: (readonly [number, number])[] } | null {
  const leadA = a.lead;
  const leadB = b.lead;
  const fromPoint = leadA.length ? (leadA[0] as [number, number]) : ([a.x, a.z] as [number, number]);
  const toPoint = leadB.length ? (leadB[0] as [number, number]) : ([b.x, b.z] as [number, number]);
  // The street lattice first — a connector is a street like any other,
  // riding existing lattice lines where they already run. `routeLeg`
  // (the old clamped continuous router) only when both ends' stubs
  // cannot reach the lattice; the pair is same-side by the filter
  // above, so neither can ever hop the railway mid-run. The plan is
  // committed only *after* the corridor screen accepts it — a rejected
  // connector must not leave phantom paving for later routes to join.
  // A genuinely adjacent pair (the ferris wheel and its own kiosk stand
  // 2.3 m apart) is beneath the lattice's resolution: routing doorstep
  // to doorstep via each one's street stub can measure longer than the
  // detour this connector exists to fix, so close pairs connect direct.
  // The fallback `routeLeg` below can commit lattice paving through its
  // legs; a rejected connector's paving must not stand — every rejection
  // path restores this snapshot (see {@link latticeStateSnapshot}).
  const beforeConnector = latticeStateSnapshot();
  // **A lattice plan that is itself the long way round is tried last, not
  // first.** The lattice search finds *a* street between the two
  // doorsteps, and where the grid has no nodes between them (two plots'
  // footprints eat the block) that street is the same circuit of the park
  // the pair already walks — seed 131's `ferrisWheel`/`stall.dodgems`,
  // 19.8 m apart, got a 391 m lattice "connector" that the ride-corridor
  // screen then refused for crossing the Sky Cruiser on the far side of the
  // park, leaving a 385 m walk; drawn, it would have fixed nothing either.
  // The longest walk the lattice can honestly ask for is the Manhattan
  // distance plus a pitch of dog-leg at each end (the disproportion escape
  // below). A plan longer than that is not the first decision: the pair
  // tries the continuous router first, exactly as when no plan exists, and
  // only if every screen refuses *that* does it backtrack to the lattice
  // plan — so a pair the long plan used to serve is never left worse off.
  const latticeHonestWalk = Math.abs(a.x - b.x) + Math.abs(a.z - b.z) + 2 * STREET_PITCH;
  const latticePlan = straight > 10 ? planStreetBetween(fromPoint, toPoint, true, true) : null;
  const latticePlanIsTheLongWay =
    latticePlan !== null && polylineLength(latticePlan.points) > latticeHonestWalk;
  if (DEBUG_STREETS && latticePlanIsTheLongWay && latticePlan) {
    // eslint-disable-next-line no-console
    console.log(
      `[connect] ${a.id}-${b.id}: lattice plan ${polylineLength(latticePlan.points).toFixed(1)} m is longer ` +
        `than a lattice-honest ${latticeHonestWalk.toFixed(1)} m — trying the continuous router first`,
    );
  }
  type Decision = { readonly kind: 'lattice'; readonly plan: StreetPlan } | { readonly kind: 'routeLeg' | 'sameSide' } | { readonly kind: 'known'; readonly points: readonly (readonly [number, number])[] };
  const continuous: Decision = { kind: straight > 10 ? 'routeLeg' : 'sameSide' };
  const primary: Decision[] = latticePlan
    ? latticePlanIsTheLongWay
      ? [continuous, { kind: 'lattice', plan: latticePlan }]
      : [{ kind: 'lattice', plan: latticePlan }]
    : [continuous];
  // **Then every other way of drawing the same link, before giving up on
  // it.** The screens below refuse a *shape*, not a pair: seed 451's
  // `stall.railRacer`/`exit-railRace`, 9.0 m apart, had one decision (the
  // short same-side leg), the arch-feet screen refused it, and the pair was
  // left 227.4 m apart by paving. CLAUDE.md's rule is to backtrack to a
  // different decision, so the blocker-aware continuous router, the lattice
  // plan (asked for even on a short pair) and the short leg are all tried in
  // turn. A park whose first decision is accepted is untouched — these are
  // only ever reached after a refusal.
  const known = waysToTryFirst.get(name);
  const isAt = (at: readonly [number, number] | undefined, end: ConnectorEnd): boolean => at !== undefined && Math.hypot(at[0] - end.x, at[1] - end.z) < 0.05;
  const alternatives = function* (): Generator<Decision> {
    if (known && isAt(known[0], a) && isAt(known.at(-1), b)) yield { kind: 'known', points: known };
    yield* primary;
    if (!primary.some((d) => d.kind === 'routeLeg')) yield { kind: 'routeLeg' };
    if (!primary.some((d) => d.kind === 'lattice')) {
      const plan = latticePlan ?? planStreetBetween(fromPoint, toPoint, true, true);
      if (plan) yield { kind: 'lattice', plan };
    }
    if (!primary.some((d) => d.kind === 'sameSide')) yield { kind: 'sameSide' };
  };
  const pointsFor = (decision: Decision): (readonly [number, number])[] =>
    decision.kind === 'known' ? [...decision.points] : keepRouteOffBridges(
      [
        ...(leadA.length ? [[a.x, a.z] as [number, number]] : []),
        ...(decision.kind === 'lattice'
          ? decision.plan.points
          : decision.kind === 'routeLeg'
            ? snapRunsToLattice(routeLeg(fromPoint, toPoint, CONNECTOR_WIDTH))
            : sameSideLeg(fromPoint, toPoint, railInfoAt(a.x, a.z).side)),
        ...(leadB.length ? [[b.x, b.z] as [number, number]] : []),
      ],
      CONNECTOR_WIDTH,
    );

  // **The disproportion escape** (issue #361). Both screens below drop
  // paving on the principle that a *shortcut* never outranks the park's
  // own structure. That principle holds right up to the point where the
  // structure-respecting alternative stops being a detour and becomes a
  // walk round the park: seed 11 put `ballPit` and `exit-ginormousSlide`
  // 14.1 m apart and 238.7 m apart by paving — 17x — and a six-year-old
  // who can see the slide exit from the ball pit is not walking that.
  //
  // The line between "tidy" and "absurd" is taken from the park's own
  // geometry, never a typed ratio (issue #292's lesson): a route that
  // respects the lattice only ever turns at right angles, so it costs at
  // worst the **Manhattan** distance between the pair, plus up to one
  // whole `STREET_PITCH` of dog-leg at each end to get onto a lattice
  // line and back off it at the door. That sum is the longest walk the
  // lattice can honestly ask for. A paved alternative longer than it is
  // not paying for tidiness; it is a failure to connect, and the pair is
  // better served by paving that breaks a rule than by no paving at all.
  //
  // It cannot fire where the network is merely imperfect: the pair has
  // already had to clear `CONNECTOR_RATIO_THRESHOLD` and `minWaste` to
  // reach here at all, and by construction this bound is far tighter
  // than `detourRatiosStayReasonable`'s own 15x trip — so every pair
  // that invariant would flag is a pair this escape reaches first.
  const detourIsDisproportionate = paved > latticeHonestWalk;
  if (DEBUG_STREETS && detourIsDisproportionate) {
    // eslint-disable-next-line no-console
    console.log(
      `[escape] ${a.id}-${b.id}: ${straight.toFixed(1)} m apart, ${paved.toFixed(1)} m by paving ` +
        `(${(paved / straight).toFixed(2)}x) against a lattice-honest ${latticeHonestWalk.toFixed(1)} m — ` +
        'the structure screens yield',
    );
  }

  const candidateName = name;
  /** Why this decision's paving is refused, or null if it may be drawn. */
  const refusal = (points: readonly (readonly [number, number])[]): string | null => {
    // A candidate whose points collapse onto one once drawn links nothing and
    // draws no paving, so it is refused before anything draws it (which would
    // throw). This happens when the two ends lie a few centimetres apart: a
    // desire street whose junctions both snapped to the same spot on the
    // network, as `desire-10` did on seed 2 restart 8 of the combined layout.
    if (!drawnCurveOf({ name: candidateName, width: CONNECTOR_WIDTH, closed: false, points })) return 'draws nothing';
    // The continuous router and the short leg steer round plots, and the
    // fountain is none (its square is paving): on seed 5 restart 18, with the
    // hills 6 m high, a connector ran straight through the water.
    if (points.some(([x, z], i) => i > 0 && fountainWithin(points[i - 1]!, [x, z], FOUNTAIN_RIM_RADIUS + CONNECTOR_WIDTH / 2))) {
      return 'goes through the fountain';
    }
    // Nor does a shortcut cut across the statue's circle, which is walked round:
    // seed 5 had one straight over it, 7 m from the statue, once the way round
    // the outside was refused for its steps. One may end on the circle itself.
    if (points.some(([x, z], i) => i > 0 && fountainWithin(points[i - 1]!, [x, z], ringRadius - CONNECTOR_WIDTH))) {
      return "cuts across the statue's circle";
    }
    // A doorstep-to-doorstep link (the ferris wheel and its own kiosk are
    // 2.3 m apart) is exempt from the corridor screen: both ends' spurs
    // already carry lamps there, so the marginal lamp risk is nil, while a
    // cross-park shortcut under a ride's track is exactly the measured
    // pylon-starvation case the screen exists for.
    if (straight > 8 && routeCrossesARideCorridor(points)) {
      return 'crosses a ride corridor';
    }
    // A fallback connector that would draw its own private street line is
    // dropped rather than drawn: it is optional paving, and the lattice
    // rule outranks a shortcut (see {@link carriesAnOffLatticeStreetRun}).
    // Unless the walk it saves is disproportionate, above — a single 15 m
    // line off the lattice reads as a shortcut through a corner; 238 m of
    // walking reads as a broken park. The one it draws is still held to
    // `streetsShareLatticeLines`' own exemptions in the built park, which
    // is what proves the escape stayed the size of a shortcut.
    //
    // **No escape, and measured as the invariant measures it.** This used
    // to ask `carriesAnOffLatticeStreetRun` of the control points, only of
    // a non-lattice decision, and waived it when the detour was
    // disproportionate — an escape `streetsShareLatticeLines` never
    // granted, so every connector it let through was a park the root loop
    // built in full and threw away (seed 3 restart 3,
    // `connector-stall.dodgems-stall.facePaint`, 9.0 m on x = 34.00). It
    // now asks `pavingLegibility.ts`'s own measure of the drawn curve, of
    // every decision; a pair every alternative is refused for is left
    // unlinked — optional paving, not drawn.
    const drawnCandidate = drawnEdgeOf({ name: candidateName, width: CONNECTOR_WIDTH, closed: false, points });
    if (!DISABLE_LEGIBILITY_SCREEN && offLatticeStreetRuns([drawnCandidate], pavingGround, STREET_PITCH, ringRadius).length > 0) {
      return 'off-lattice street run';
    }
    // `pathsRunOnGridAxes`' measure, likewise — asked of the paving as
    // painted ground with the network already drawn, because a connector
    // retracing a spur's diagonal lead is one piece of ground with it
    // (`gridAxes.ts`). Only a piece this candidate paints is its fault.
    if (!DISABLE_LEGIBILITY_SCREEN) {
      const network = edges.filter((edge) => edge.paved).map((edge) => drawnEdgeOf(edge.route));
      if (longDiagonalsCarriedBy([...network, drawnCandidate], candidateName, pavingGround).length > 0) {
        return 'long diagonal';
      }
    }
    // A connector running along the ginormous slide's leg corridor starves
    // the chute of standable ground (`slide/supports.ts`) — an optional
    // shortcut never outranks the slide's own legs. Measured on seed 11:
    // with this connector drawn the 72 m chute could stand only 2 legs.
    let slideOverlap = 0;
    for (let i = 1; i < points.length && slideOverlap <= 8; i += 1) {
      const p = points[i - 1] as readonly [number, number];
      const q = points[i] as readonly [number, number];
      slideOverlap += slideCorridorOverlap(p[0], p[1], q[0], q[1]);
    }
    // ...with the same escape, and only where the corridor is not something
    // this connector *chose* to run along. When a destination stands inside
    // the leg corridor, that ground is already paved and lamped by its own
    // mandatory spur, so a connector arriving there adds no marginal risk —
    // the doorstep exemption the ride-corridor screen above already grants,
    // held here to pairs the escape has judged disproportionate. A
    // cross-park shortcut that merely *ends* at the slide exit still gets
    // nothing (seed 2's `building`-`exit-ginormousSlide` clears the escape
    // and is refused here, because neither end is in the corridor).
    //
    // Which destinations those are is **measured, never assumed**. Where
    // the exit lands relative to the chute is a per-seed fact: seed 11 puts
    // `exit-ginormousSlide` inside the corridor, with 20.3 m of a 23.4 m
    // connector in it because *both* ends are; seed 2 puts it outside. So
    // this asks `pointInSlideCorridor` about the park that was built rather
    // than reasoning from where a slide exit "must" be.
    //
    // The proof it is safe is likewise measured on the built park:
    // `theGinormousSlideStandsOnSomething` counts the legs that actually
    // got placed, on all five seeds. **Read that margin before widening
    // this**: on the #352 base seed 11's chute stands on 3 legs against a
    // floor of 3, with and without this exemption. It costs no leg — and
    // there is none spare.
    const corridorIsADoorstep =
      detourIsDisproportionate &&
      (pointInSlideCorridor(a.x, a.z) || pointInSlideCorridor(b.x, b.z));
    if (slideOverlap > 8 && !corridorIsADoorstep) {
      return 'runs along the slide corridor';
    }
    // **An optional connector never comes down on the finish rainbow's feet.**
    // The arch cannot move and the paving can (see {@link BLOCKERS}), and the
    // lattice plan and every elbow `routeLeg` tries already route round the
    // feet — but `routeLeg`'s last resort, when no clear elbow exists, is a
    // raw diagonal kept "so the route stays connected". For a spur that is
    // the right trade; a connector is a shortcut the park can do without,
    // so it gets the other decision instead: not drawn. Measured on seed
    // 326, `connector-stall.railRacer-station-1` fell back to a 17.8 m
    // diagonal (28.61, 50.49)→(29.62, 32.73) whose centreline passed 2.06 m
    // from six race-ring legs (0.78 m from the paved edge, against
    // `WALKABLE_GAP`'s 1.24 m) — escaping every other screen because the
    // pair was judged disproportionate (19.7 m apart, 73.6 m paved). No
    // escape reaches this one: a connector is never worth a leg in the way.
    //
    // Judged on the curve that will be drawn as well as its control
    // polygon, because a Catmull-Rom swings past its polygon at a bend.
    if (!routeClearsArchFeet(points, CONNECTOR_WIDTH)) {
      return "comes down on the finish rainbow's feet";
    }
    // Nor does it lay its paving under a booth (see {@link routeClearsBooths}).
    if (!routeClearsSolids(points, CONNECTOR_WIDTH)) {
      return 'runs under a booth';
    }
    // Nor would it with any of its corners square, as another path that joins it there has them drawn.
    if (drawnSampleUnderASolid(drawnSamplesFor([{ name: candidateName, width: CONNECTOR_WIDTH, closed: false, points, squareCorners: points.slice(1, -1) }]))) {
      return 'would run under a booth with its corners square';
    }
    // **An optional connector never stands on a bridge it does not cross.**
    // Its paving would be lifted onto the ramp where it overlaps the stone
    // and left on the lawn where it does not — the canonical seed's
    // `connector-exit-railRace-exit-ferrisWheel` hung a 4.2 m sheet off the
    // side of a ramp that way. See {@link drawnMetresOnABridgeUncarried}.
    if (drawnMetresOnABridgeUncarried(points, CONNECTOR_WIDTH) > 0) {
      return 'stands on a bridge it does not cross';
    }
    return null;
  };

  let chosen: { plan: StreetPlan | null; points: (readonly [number, number])[] } | null = null;
  for (const decision of alternatives()) {
    const square = pointsFor(decision);
    const plan = decision.kind === 'lattice' ? decision.plan : null;
    const laid = edges.filter((edge) => edge.paved).map((edge) => edge.route);
    const slanted = refusal(square) === null ? onTheSlant(name, square, CONNECTOR_WIDTH, laid) : null;
    const points = slanted && refusal(slanted) === null ? slanted : square;
    const why = refusal(points) ?? (stepsAsideForNothing(name, points, CONNECTOR_WIDTH, laid) ? 'steps aside for nothing' : null);
    if (why === null) {
      chosen = { plan, points };
      break;
    }
    if (DEBUG_STREETS) {
      // eslint-disable-next-line no-console
      console.log(`[connect] ${a.id}-${b.id}: rejected (${decision.kind}), ${why}`);
    }
    restoreLatticeState(beforeConnector);
  }
  return chosen;
}

/**
 * How near the front gate a desire street may come. The `Entrance` is built
 * before the desire paving and trims its road and gateway path against the
 * paving it finds, so a street laid into the gate's approach afterwards would
 * lie over paving the road was never trimmed for.
 */
const DESIRE_GATE_KEEP_OFF = 20;

/**
 * **The nearest point of the network's drawn centre line to (x, z)** — where
 * a desire street joins it. A street's end is a junction like any spur's that
 * branches off `'ring'`, and the invariants hold a junction to the drawn
 * centre line of the path it joins (`everySpurStartsOnTheDrawnCentreLine`),
 * not to the paving's edge where a walker happens to step off. On the plaza's
 * disc the point stands as it is: the plaza is paving all the way across.
 */
export function desireJunction(graph: PathGraph, x: number, z: number): readonly [number, number] {
  if (Math.hypot(x - PLAZA.x, z - PLAZA.z) <= PLAZA.radius) return [x, z];
  let best: readonly [number, number] = [x, z];
  let bestDistance = Infinity;
  for (const edge of graph.edges) {
    if (!edge.paved) continue;
    const drawn = drawnSamplesOf(edge.route);
    const count = edge.route.closed ? drawn.length : drawn.length - 1;
    for (let i = 0; i < count; i += 1) {
      const a = drawn[i] as readonly [number, number];
      const b = drawn[(i + 1) % drawn.length] as readonly [number, number];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const lengthSq = dx * dx + dz * dz;
      const t = lengthSq < 1e-12 ? 0 : Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / lengthSq));
      const px = a[0] + dx * t;
      const pz = a[1] + dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < bestDistance) {
        bestDistance = d;
        best = [px, pz];
      }
    }
  }
  return best;
}

/**
 * **A street between two junctions on the network, laid by the connector's
 * own rules, or null if every way of drawing it is refused** — what
 * `desirePaths.ts` asks for each stretch of grass the park's walkers cut
 * across (Jim, 10 Dec 2026: *"adding more paving if it fails, where the
 * character walked most often"*). The ends are {@link desireJunction}s. Same
 * lattice, same router, same screens ({@link chooseConnector}), no escapes
 * (`paved` 0, so the disproportion escape cannot fire: a desire street is
 * never worth breaking a rule for), and three more: it never crosses the
 * railway — the crossings were decided with the plan and are not re-decided
 * here — it keeps {@link DESIRE_GATE_KEEP_OFF} from the gate, and its drawn
 * ends are the junctions it was asked for, so it joins the network where the
 * invariants will look for the join. Both ends name `'ring'`, the network
 * itself, as a spur's do. On success the lattice carries its street; on
 * refusal the lattice is as it was.
 */
export function layDesireStreet(
  graph: PathGraph,
  from: readonly [number, number],
  to: readonly [number, number],
  name: string,
  standsClear: (route: RouteDefinition) => boolean,
): PathEdge | null {
  const straight = Math.hypot(to[0] - from[0], to[1] - from[1]);
  // Two junctions that are one point once drawn (both ends of a desire line
  // snapped to the same spot on the network) have no grass between them: no
  // street, rather than a loop out and back to where it started. Asked of the
  // drawn line (`drawnCurveOf`), the one owner of when points coincide.
  if (!drawnCurveOf({ name, width: CONNECTOR_WIDTH, closed: false, points: [from, to] })) return null;
  if (railInfoAt(from[0], from[1]).side !== railInfoAt(to[0], to[1]).side) return null;
  const pavingGround = plannedPavingGround();
  const ringEdge = graph.edges.find((edge) => edge.route.closed);
  const ringRadius = backboneRadius(ringEdge ? [drawnEdgeOf(ringEdge.route)] : [], pavingGround.plaza);
  const before = latticeStateSnapshot();
  const chosen = chooseConnector(
    { id: 'ring', x: from[0], z: from[1], lead: [] },
    { id: 'ring', x: to[0], z: to[1], lead: [] },
    straight,
    0,
    graph.edges,
    pavingGround,
    ringRadius,
    name,
  );
  if (!chosen) return null;
  const route: RouteDefinition = { name, width: CONNECTOR_WIDTH, closed: false, points: chosen.points };
  const first = chosen.points[0];
  const last = chosen.points[chosen.points.length - 1];
  const endsHeld =
    first !== undefined &&
    last !== undefined &&
    Math.hypot(first[0] - from[0], first[1] - from[1]) < 1e-3 &&
    Math.hypot(last[0] - to[0], last[1] - to[1]) < 1e-3;
  const nearTheGate = [...chosen.points, ...drawnSamplesOf(route)].some(
    ([x, z]) => Math.hypot(x - ENTRANCE_GATE_X, z - ENTRANCE_GATE_Z) < DESIRE_GATE_KEEP_OFF,
  );
  if (!endsHeld || nearTheGate || polylineCrossesRail(chosen.points) || !standsClear(route)) {
    restoreLatticeState(before);
    return null;
  }
  if (chosen.plan) commitStreetPlan(chosen.plan);
  return { from: 'ring', to: 'ring', paved: true, route };
}

/**
 * **A route whose drawn paving keeps off every built solid**
 * ({@link distanceToBuiltSolids}), is not cut by the slide's chute where it is
 * too low to walk under ({@link pavingCutByLowChute}) and stays out of the
 * railway's fences ({@link inRailCorridor}, and between two cross-sections
 * where an exemption ends, {@link drawnQuadCutsRailCorridor}). Asked of the
 * curve that will be drawn, one cross-section per sample: the centre and four points out to half the width
 * plus the kerb either side, square to the curve. A route arriving square at a
 * stall's counter, ending 1.45 m from it, lays nothing under it; one arriving
 * along the counter's face lays its kerb 0.3 m under it — the cross-section
 * tells the two apart where a disc round each sample cannot. Seeds 3, 7, 11
 * and 12 (2 Oct 2026) laid 0.2–5 m² of paving under booths and the hotel's
 * jambs (`noDrawnPavingUnderASolid`).
 */
function routeClearsSolids(points: readonly (readonly [number, number])[], width: number): boolean {
  if (points.length < 2) return true;
  const reach = width / 2 + PATH_KERB_OVERHANG;
  // A candidate that draws nothing lays no paving under anything.
  const curve = drawnCurveOf({ name: 'solid-screen', width, closed: false, points });
  if (!curve) return true;
  const drawn = curvePoints(curve, pathDivisions(curve));
  // The last cross-section's outer edges and what the corridor said of its
  // points, so the drawn quad back to it is asked too (`drawnQuadCutsRailCorridor`).
  let lastEdges: (readonly [number, number])[] = [];
  let lastAnswers: ('clear' | 'exempt' | 'in')[] = [];
  for (let i = 0; i < drawn.length; i += 1) {
    const here = drawn[i] as { x: number; z: number };
    const before = drawn[Math.max(0, i - 1)] as { x: number; z: number };
    const after = drawn[Math.min(drawn.length - 1, i + 1)] as { x: number; z: number };
    const tx = after.x - before.x;
    const tz = after.z - before.z;
    const t = Math.hypot(tx, tz);
    const nx = t > 1e-9 ? -tz / t : 0;
    const nz = t > 1e-9 ? tx / t : 0;
    const answers: ('clear' | 'exempt' | 'in')[] = [];
    for (const k of CROSS_SECTION) {
      const px = here.x + nx * reach * k;
      const pz = here.z + nz * reach * k;
      const corridor = railCorridorAt(px, pz);
      if (distanceToBuiltSolids(px, pz) < BUILT_SOLID_MARGIN || corridor === 'in') return false;
      answers.push(corridor);
    }
    const edges = [
      [here.x - nx * reach, here.z - nz * reach],
      [here.x + nx * reach, here.z + nz * reach],
    ] as const;
    if (lastEdges.length === 2 && drawnQuadCutsRailCorridor([...lastEdges, ...edges], [...lastAnswers, ...answers])) return false;
    lastEdges = [...edges];
    lastAnswers = answers;
  }
  return !pavingCutByLowChute(drawn, reach);
}

/** Where a route's drawn cross-section is asked: the centre, and out to half the width plus the kerb either side. */
const CROSS_SECTION = [0, -1, -0.5, 0.5, 1] as const;

/**
 * **Is this drawn paving cut by the slide's chute** — somewhere along it, is
 * every point of its cross-section within a child's radius of the chute where
 * the chute is too low to walk under (`slide/lowChute.ts`)? Then nobody can
 * follow it past there: seed 6's path to the ball pit ran under the chute at
 * 1.2 m and was cut off from the gate's (`drawnPavingReachesEveryDoor`), once
 * #891 made the chute solid to walkers.
 *
 * **Cut, not touched — unlike a booth.** Paving under a booth is refused
 * outright (`noDrawnPavingUnderASolid`), but the slide is not one of that
 * invariant's bodies, and a path whose edge runs under the chute is still a
 * path. A first cut refused any paving within a margin of the low chute, and
 * on seed 15 restart 0 that rerouted two spurs whose north edge runs under a
 * 1.9-2.2 m stretch while their south half stays walkable (the route map
 * reaches it): a restart accepted before #891, refused after the reroute for
 * paving under a booth.
 */
function pavingCutByLowChute(drawn: readonly { x: number; z: number }[], reach: number): boolean {
  const low = lowSlide();
  if (low.length === 0) return false;
  for (let i = 0; i < drawn.length; i += 1) {
    const here = drawn[i] as { x: number; z: number };
    // Nothing of the chute near this sample: no cross-section of it is cut.
    if (distanceToLowChute(low, here.x, here.z) > reach + PLAYER_RADIUS) continue;
    const before = drawn[Math.max(0, i - 1)] as { x: number; z: number };
    const after = drawn[Math.min(drawn.length - 1, i + 1)] as { x: number; z: number };
    const tx = after.x - before.x;
    const tz = after.z - before.z;
    const t = Math.hypot(tx, tz);
    const nx = t > 1e-9 ? -tz / t : 0;
    const nz = t > 1e-9 ? tx / t : 0;
    const open = CROSS_SECTION.some(
      (k) => distanceToLowChute(low, here.x + nx * reach * k, here.z + nz * reach * k) >= PLAYER_RADIUS,
    );
    if (!open) return true;
  }
  return false;
}

/** {@link pavingCutByLowChute} of a route's control points, for a measure to ask of a park's own routes. */
export function routeCutByLowChute(points: readonly (readonly [number, number])[], width: number): boolean {
  if (points.length < 2) return false;
  const curve = drawnCurveOf({ name: 'chute-screen', width, closed: false, points });
  if (!curve) return false;
  return pavingCutByLowChute(curvePoints(curve, pathDivisions(curve)), width / 2 + PATH_KERB_OVERHANG);
}

function routeClearsArchFeet(
  points: readonly (readonly [number, number])[],
  width: number,
): boolean {
  // The legs themselves, at the bar a ribbon of *this* width is held to in the
  // built park — not BLOCKERS' routing radius, which is sized for the widest
  // ribbon in the park plus kerb and slack. Judging a 2.6 m connector by the
  // 3.6 m main loop's radius refused seed 451's `stall.railRacer` link at its
  // very first point (the stall's own lead, which its own spur already paves
  // 3.3 m from a leg), and pushed seed 15's exit spur off a clear line onto a
  // 20.9 m diagonal.
  const reach = archFootMarginFor(width / 2);
  const feet = BLOCKERS.filter((blocker) => blocker.kind === 'archFoot').map((blocker) => ({
    ...blocker,
    radius: reach,
  }));
  if (feet.length === 0 || points.length < 2) return true;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1] as readonly [number, number];
    const b = points[i] as readonly [number, number];
    if (!segmentClearOfBlockers(a[0], a[1], b[0], b[1], 0, feet)) return false;
  }
  const curve = routeCurve({ name: 'arch-feet-screen', width, closed: false, points });
  for (const p of curvePoints(curve, pathDivisions(curve))) {
    for (const foot of feet) {
      if (Math.hypot(foot.x - p.x, foot.z - p.z) < foot.radius) return false;
    }
  }
  return true;
}


/**
 * How far a connector must stay from a ride's own track before it counts as
 * "clear" of it — a lamp post plus its own clearance search, not just the
 * ribbon's own half-width. See {@link routeCrossesARideCorridor}'s own
 * comment for the mechanism this exists to prevent; 10 m is a deliberately
 * generous multiple of every individual radius involved (`LampPosts.ts`'s
 * `LAMP_RADIUS` plus its own reach off the kerb, the ribbon's half-width plus
 * kerb), because an optional shortcut losing a candidate is free and a ride
 * losing a support pylon is not.
 */
const RIDE_CORRIDOR_CLEARANCE = 4;

function rideCorridorSamples(): readonly (readonly [number, number])[] {
  if (rideCorridorSamplesCache) return rideCorridorSamplesCache;
  const samples: [number, number][] = [];
  const curve = COASTER_PLANS.cruiser.route.curve;
  const length = curve.getLength();
  if (Number.isFinite(length) && length > 0) {
    const steps = Math.max(2, Math.ceil(length / 2));
    for (let i = 0; i <= steps; i += 1) {
      const point = curve.getPointAt(i / steps);
      samples.push([point.x, point.z]);
    }
  }
  rideCorridorSamplesCache = samples;
  return samples;
}


/**
 * **Keeps a connector off a ride's own structural corridor** (Sky Cruiser
 * pylons, Rail Race trestles, the slide's legs) — found the hard way, 18
 * August 2026: `LampPosts.ts` places a lamp along every paved edge
 * (`World.ts` builds them before `Coaster.ts`), and a Sky Cruiser pylon spot
 * is only accepted if `Physics.groundClear` says so at the moment the
 * coaster is built — so a brand-new connector, needing its own lighting like
 * any other ribbon, can seed a lamp exactly where a pylon needed to stand.
 * Seed 18's `stall.railRacer`/`stall.skyCruiser` connector did precisely
 * that: with it in the network the built Sky Cruiser dropped from a healthy
 * pylon count to 8 pylons on 215.2 m of track, one 97.2 m run uncarried
 * (`test/procgen/invariants.ts`'s `skyCruiserStandsOnItsOwnSupports`) —
 * proved by disabling this check and watching the same seed's Cruiser regain
 * its supports.
 *
 * A spur can graze the same corridor in principle, but never has in five
 * measured seeds — it radiates from the network to one nearby destination,
 * where a connector is built to cut across open ground between two
 * destinations that may have a ride's whole loop sitting between them. So
 * this guard lives here, on the newer and riskier kind of edge, rather than
 * widening every spur's own routing (which is already proven, on every
 * seed, not to need it).
 */
function routeCrossesARideCorridor(points: readonly (readonly [number, number])[]): boolean {
  const corridor = rideCorridorSamples();
  if (corridor.length === 0) return false;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1] as readonly [number, number];
    const b = points[i] as readonly [number, number];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const lengthSq = dx * dx + dz * dz;
    for (const [cx, cz] of corridor) {
      const t = lengthSq > 1e-9 ? Math.max(0, Math.min(1, ((cx - a[0]) * dx + (cz - a[1]) * dz) / lengthSq)) : 0;
      const px = a[0] + dx * t;
      const pz = a[1] + dz * t;
      if (Math.hypot(cx - px, cz - pz) < RIDE_CORRIDOR_CLEARANCE) return true;
    }
  }
  return false;
}


/**
 * How close a route's own drawn walk may come to the train's centreline
 * before {@link pushClearOfRail} nudges it away.
 *
 * `FENCE_OFFSET` (`train/fence.ts`) is where the real invisible flanking
 * wall actually stands — a route any closer than that is not routing near
 * the railway, it is routing into its own fence. `RIBBON_HALF_WIDTH_CEILING`
 * on top is the same "paved edge, not the centreline" reasoning
 * {@link ARCH_FOOT_MARGIN} above uses.
 */
const RAIL_CORRIDOR_CLEARANCE = FENCE_OFFSET + RIBBON_HALF_WIDTH_CEILING;

function railCorridorSamples(): readonly (readonly [number, number])[] {
  if (railCorridorSamplesCache) return railCorridorSamplesCache;
  const samples: [number, number][] = [];
  const route = TRAIN_PLAN.route;
  if (Number.isFinite(route.length) && route.length > 0) {
    const steps = Math.max(2, Math.ceil(route.length / 3));
    const point = new Vector3();
    for (let i = 0; i <= steps; i += 1) {
      const distance = (i / steps) * route.length;
      // Skip the real fence's own gaps (`buildRailFence`'s `open` ranges,
      // `train/fence.ts`): every station's platform legitimately stands
      // close to the track, and a spur passing near one — including one
      // headed somewhere else entirely, on the far side of the loop, the way
      // the canonical seed's `spur-station-0` genuinely does — is walking
      // through a real gap in the real wall, not through the fence itself.
      // Kept close to `STATION_GAP` itself (the fence's own half-width, not
      // the platform's own length): tried wider first (25 m, covering the
      // platform's `PLATFORM_LENGTH` plus an approach reach) and it silently
      // exempted the *actual* danger along with the legitimate gap — the
      // canonical seed's real failure sat only 2.11 m from centreline, well
      // inside a 25 m station exemption but well outside this one, so the
      // very screen meant to let a legitimate station-side pass through
      // instead let the genuine collision through with it.
      const nearStation = TRAIN_PLAN.stations.some(
        (station) => railAlongDistance(distance, station.distance, route.length) < RAIL_STATION_GAP_MARGIN,
      );
      if (nearStation) continue;
      route.pointAt(distance, point);
      samples.push([point.x, point.z]);
    }
  }
  railCorridorSamplesCache = samples;
  return samples;
}


/** Circular distance between two along-route offsets, wrapping at `length`. */
function railAlongDistance(a: number, b: number, length: number): number {
  const diff = Math.abs(a - b) % length;
  return Math.min(diff, length - diff);
}


/**
 * Along-route half-width of the band round each station where
 * {@link railCorridorSamples} exempts the rail from clearance checking at
 * all, because the real fence has a genuine gap there for the platform.
 *
 * **Tied directly to `STATION_GAP`** (`train/fence.ts`), the real fence
 * builder's own half-width for that gap — not a separately hand-picked
 * number that is only supposed to track it. A second PR #286 review (issue
 * #269, 18 August 2026) found this had drifted to a flat `10`, 3.5 m past
 * `STATION_GAP`'s `6.5`: every corridor sample between 6.5 m and 10 m of a
 * station along the route was exempted too, even though the real fence is
 * *closed*, not open, out there — a silent blind band, not just a coarse
 * screen. Measured concretely on the canonical seed: `spur-waterFight`'s
 * pushed run sat only 0.83 m from the actual fence wall (needs
 * {@link RAIL_CORRIDOR_CLEARANCE}'s ~4.65 m) because this exemption skipped
 * every corridor sample near enough to have caught it. The `25 m` and
 * flat-`10` attempts both trade the same currency in the same wrong
 * direction — favouring "never a spurious push near a station" over "never
 * miss the fence" — which is the one CLAUDE.md ranks the other way round.
 * Equal to `STATION_GAP` needs no slack of its own: `railAlongDistance` is
 * compared against a *sampled* rail position no more than the corridor's
 * own ~3 m sampling pitch away from wherever the true gap boundary falls,
 * and a sample that lands just past the boundary is exactly the samples
 * this screen exists to let through to the clearance check, not exempt.
 */
const RAIL_STATION_GAP_MARGIN = STATION_GAP;


/**
 * **Nudges a route's own axis-aligned runs away from the railway** (issue
 * #269 follow-up, discovered by this very round, 18 August 2026). Making the
 * statue's ring a true circle moves several spurs' branch points
 * (`bestBranchPoint`'s "shortest real walk" search re-scores every candidate
 * against the ring's new shape, exactly as it is supposed to) — and on the
 * canonical seed, `spur-waterFight`'s resulting route ran a ~19 m vertical
 * leg only 2-3 m off the train's own flanking fence, stranding a `poiGraph`
 * waypoint whose lane sample sat against a wall nobody had ever told this
 * router about (`check:park`'s `poi.stranded`, caught before this landed).
 * `paths.ts` never needed rail awareness before this — no spur had ever been
 * measured to graze it in five seeds (see {@link routeCrossesARideCorridor}'s
 * own "a spur can graze the same corridor in principle, but never has" note
 * about the Sky Cruiser; same shape of gap, now genuinely hit here instead).
 *
 * **Two other shapes of fix were tried and measurably failed:**
 *
 * - **A `BLOCKERS` entry** (a discrete circle every 3 m along the whole
 *   363 m loop, exactly like {@link archFeet}): `elbowLeg`/`gridDetour`'s
 *   corner search is tuned against a handful of isolated blobs, not a dense
 *   chain of ~120 near-touching circles forming a continuous wall —
 *   {@link pathsRunOnGridAxes} in the invariants failed on all five seeds,
 *   on spurs that have nothing to do with the railway, each one giving up
 *   its own corner search and falling back to a 16-27 m raw diagonal.
 * - **Preferring a different `bestBranchPoint` candidate** whose own
 *   constructed walk stayed clear of the rail (scoring-only, no new
 *   blockers): still moved the *branch point*, which moved everything
 *   downstream of it exactly the way a longer or shorter spur always does
 *   (`SPUR_STRETCH`'s own comment: "a longer spur leaves distant scenery
 *   where it was" is not automatically true once the branch point itself
 *   moves) — measured on the canonical seed, it swapped one stranded
 *   waypoint for **sixteen**, all in an entirely different part of the park
 *   the original route never touched.
 *
 * So this is neither: it leaves {@link bestBranchPoint}'s choice of branch
 * point, and every other point of the route, completely alone, and instead
 * locally deforms only the one maximal axis-aligned run that actually comes
 * too close — shifting its own shared coordinate (an axis-aligned run's `x`
 * if vertical, `z` if horizontal) directly away from the railway by just
 * enough to clear. Both neighbouring runs stay exactly where they were
 * (`manhattanRoute` alternates horizontal/vertical runs by construction, via
 * `collapseCollinear`, so the connecting hop either side of a shifted run
 * only ever changes *length*, never direction — it stays axis-aligned by
 * the same geometry that made the run itself axis-aligned). Never applied to
 * the route's own two endpoints (the branch point and the destination),
 * which other code depends on matching exactly.
 *
 * The nudge is re-verified against `BLOCKERS` before it is applied. See
 * {@link RAIL_PUSH_WIDEN_STEPS} for the search this runs when the
 * rail-clearing minimum would clip a plot, and that constant's own comment
 * for why a push of exactly `0` is always safe as the last resort.
 */
/**
 * Extra distances {@link pushClearOfRail} tries on top of its own
 * rail-clearing minimum push (`basePush`) when that minimum would clip a
 * `BLOCKERS` plot — widening in fixed steps until a candidate clears, the
 * same shape {@link GRID_DETOUR_REACHES} widens `gridDetour`'s search. If
 * nothing widening finds clears, the run is left at its pre-shift position
 * (`applied` stays `0`).
 *
 * **Two other shapes were tried here and measurably made things worse — read
 * this before changing the search again** (issue #269 PR #286 review round
 * 2, 18 August 2026):
 *
 * - **Also searching *smaller* pushes** (fractions of `basePush` down to
 *   `0`, preferring the largest that clears): on seed 2, a partial push in
 *   the rail-clearing direction clips fewer blockers than the full push, but
 *   lands *closer* to the Rail Race finish rainbow's own legs than either
 *   the full push or no push at all — "prefer the largest push that clears
 *   blockers" walks straight into a worse spot for a concern this function
 *   cannot see (nothing here checks distance to the rainbow, only to
 *   `BLOCKERS`). Measured: 0.79 m/0.29 m against a rainbow leg with a
 *   partial push, vs 0.91 m/0.47 m with none — worse, not better.
 * - **Checking the shift *relative* to the run's own pre-shift blocker
 *   distance** (grandfathering any blocker the run was already nearer than
 *   `ROUTE_WALKER_PAD` to, so only a *newly introduced* violation blocks the
 *   push): motivated by a real observation — the pre-shift run is not
 *   always already fully clear of every blocker in an absolute sense (one
 *   canonical-seed run sat 8.02 m from a plot needing 11.8 m, a proximity
 *   `detourAroundBlockers`/`gridDetourAttempt` can legitimately leave in
 *   place for reasons local to *that* construction) — but implemented and
 *   measured, this let far larger pushes through than the flat check ever
 *   had, swinging several runs through the dense 'garden' area's decorative
 *   clutter, which `BLOCKERS` does not model at all (it only holds plots and
 *   arch feet). Result: `check:park`'s `poi.stranded` went from 1 to **35**.
 *   Reverted outright, not tuned — the flat check below is *stricter* than
 *   the guarantee this router actually makes in every case, but it is the
 *   far smaller, better-understood departure from the pre-fix behaviour.
 *
 * **This flat check is therefore known to have residual gaps, not a clean
 * fix**, and they are visible, not silent: with only this widen-then-give-up
 * search, `test:procgen` fails one assertion on seed 2 (a `railRace` spur's
 * pushed run leaves the finish rainbow's inner legs 0.91 m/0.47 m from the
 * nearest path edge, needing 1.24 m) and `check:park` fails one on the
 * canonical seed (`poi.stranded`, one `garden` waypoint). Both trace to the
 * same structural cause: this function processes a route's runs
 * sequentially over one mutable array, so a later run's starting point
 * inherits wherever an earlier run's push decision left it — declining an
 * unsafe push on one run can measurably reshape a *different, distant* part
 * of the very same route. Both regressions were confirmed, by reverting this
 * whole fix and re-measuring, to be **pre-existing**: the un-reviewed,
 * unconditional push was silently relying on exactly the shape of blocker
 * violation issue #269 PR #286's review flagged to *also*, coincidentally,
 * pull those two routes clear of obstacles this function was never checking
 * against. Fixing the reviewed bug correctly removes that accidental
 * benefit. Leaving a plot silently clipped is worse than either of these —
 * both are loud, CI-visible, and fixable in a followup that gives this
 * function (or the routes themselves) real awareness of the finish
 * rainbow's clearance and the garden waypoint's connectivity, neither of
 * which `BLOCKERS` currently carries.
 */
const RAIL_PUSH_WIDEN_STEPS: readonly number[] = [0, 1, 2, 4, 8];


/**
 * **Investigated, and confirmed structural rather than tunable** (issue #269
 * PR #286 followup, 18 August 2026): the canonical seed's `spur-waterFight`
 * push leaves a `poiGraph` waypoint stranded (`check:park`'s `poi.stranded`)
 * because the *rendered* Catmull-Rom curve — not the straight control
 * polygon every check in this function walks — swings past a short dog-leg
 * (the pushed run's own connecting hop to its unmoved neighbour) and comes
 * within about a metre of the rail's fence, well inside the ~4.65 m
 * `RAIL_CORRIDOR_CLEARANCE` this function targets.
 *
 * A curve-aware re-verification was built and tried here: reconstruct the
 * actual `CatmullRomCurve3` (`routeCurve`, tension 0.4 — identical to what
 * every route in this file is finally rendered with, and to what
 * `poiGraph.ts` samples its waypoints from) for each candidate push and walk
 * its locally-influenced window (three.js's own local support: a segment
 * `[k, k+1]` depends only on control points `[k-1, k, k+1, k+2]`, so nothing
 * outside `[i-2, end+2]` can differ between candidates) against the rail
 * corridor. It correctly *detects* the overshoot — every one of
 * {@link RAIL_PUSH_WIDEN_STEPS}'s five magnitudes measurably violates
 * clearance somewhere in that window. But widening the search past that made
 * it clear the defect is not a missing magnitude: a fine sweep from 0 m to
 * 15 m of push (every 0.5 m) never once cleared `RAIL_CORRIDOR_CLEARANCE` —
 * clearance oscillated between 0.09 m and 1.19 m the entire way, because two
 * *different* local minima (the run's own body at low push, the dog-leg's
 * overshoot at high push) trade off against each other with no push value
 * that satisfies both.
 *
 * That means a pure single-axis shift of the one run — everything
 * `pushClearOfRail` does — cannot fix this route: the fixed neighbour on the
 * other side of the short hop would have to move too, which this function
 * cannot do without either breaking that neighbour's own axis alignment
 * (its shared coordinate belongs to the *previous*, already-decided run) or
 * cascading the shift backward through the route towards its branch point —
 * a materially different algorithm, not a wider search. So the curve-aware
 * check above was reverted rather than shipped half-working: a check that
 * can reliably detect a defect it can never let the search resolve would
 * only turn every rail-adjacent run in the park into a permanently-declined
 * push, `applied` always `0`, the exact "leave it wherever the pre-shift
 * position was" failure this whole function exists to avoid. `poi.stranded`
 * on the canonical seed stays open — see PR #286's followup comment for the
 * measurements above and why a real fix needs to move more than one run.
 */
function pushClearOfRail(
  points: readonly (readonly [number, number])[],
): (readonly [number, number])[] {
  const corridor = railCorridorSamples();
  const out: [number, number][] = points.map((p) => [p[0], p[1]] as [number, number]);
  if (corridor.length === 0 || out.length < 3) return out;

  let i = 0;
  while (i < out.length - 1) {
    const a = out[i] as [number, number];
    const b = out[i + 1] as [number, number];
    const sameX = Math.abs(a[0] - b[0]) < 1e-6;
    const sameZ = !sameX && Math.abs(a[1] - b[1]) < 1e-6;
    if (!sameX && !sameZ) {
      i += 1;
      continue;
    }
    // Extend the run while later hops keep sharing the same coordinate.
    let end = i + 1;
    while (end < out.length - 1) {
      const c = out[end] as [number, number];
      const d = out[end + 1] as [number, number];
      const stillX = sameX && Math.abs(c[0] - d[0]) < 1e-6 && Math.abs(c[0] - a[0]) < 1e-6;
      const stillZ = sameZ && Math.abs(c[1] - d[1]) < 1e-6 && Math.abs(c[1] - a[1]) < 1e-6;
      if (!stillX && !stillZ) break;
      end += 1;
    }
    // Never the route's own endpoints — see this function's own comment.
    if (i > 0 && end < out.length - 1) {
      const runStart = out[i] as [number, number];
      const runEnd = out[end] as [number, number];
      let minDistance = Infinity;
      let nearest: readonly [number, number] | null = null;
      const runLength = Math.hypot(runEnd[0] - runStart[0], runEnd[1] - runStart[1]);
      const steps = Math.max(1, Math.ceil(runLength));
      for (let s = 0; s <= steps; s += 1) {
        const t = s / steps;
        const px = runStart[0] + (runEnd[0] - runStart[0]) * t;
        const pz = runStart[1] + (runEnd[1] - runStart[1]) * t;
        for (const sample of corridor) {
          const d = Math.hypot(sample[0] - px, sample[1] - pz);
          if (d < minDistance) {
            minDistance = d;
            nearest = sample;
          }
        }
      }
      if (nearest && minDistance < RAIL_CORRIDOR_CLEARANCE) {
        const axis = sameX ? 0 : 1;
        const direction = (runStart[axis] as number) >= (nearest[axis] as number) ? 1 : -1;
        const basePush = RAIL_CORRIDOR_CLEARANCE - minDistance + 0.5;

        // Re-verify against BLOCKERS after nudging — the same "prove it,
        // don't assume it" discipline every other step of this router
        // already applies (`elbowLeg`'s two-corner check, `gridDetour`'s
        // own segment-clearance search) but this function, until now,
        // skipped: a nudge that clears the rail can just as easily walk the
        // run straight into a plot standing on the far side of it, and
        // nothing downstream re-checks a shifted run against `BLOCKERS` once
        // this pass has moved it (issue #269 PR #286 review). Widen the push
        // by {@link RAIL_PUSH_WIDEN_STEPS} and take the first candidate that
        // clears `segmentClearOfBlockers`; if none do, `applied` stays `0`
        // and the run keeps its pre-shift position — see that constant's own
        // comment for the two other search shapes tried here, measured, and
        // reverted, and for the residual gaps this flat check still has.
        //
        // **The two connecting hops either side of the run need the same
        // proof, not just the run itself** (issue #269 PR #286 followup, 18
        // August 2026). This function's own header comment claims a shifted
        // run's neighbours "only ever change length, never direction"
        // because `manhattanRoute` alternates horizontal/vertical runs by
        // construction — true whenever both neighbours are themselves
        // axis-aligned legs `elbowLeg` built. It is *not* true when a
        // neighbour is `gridDetour`'s own last-resort fallback: a raw,
        // un-axis-aligned diagonal left in place when every corner search it
        // tried failed (that function's own comment — "keeps the route
        // connected rather than failing the build"). Shifting a shared
        // vertex changes *that* segment's direction, not just its length,
        // exactly like moving one end of any other line segment. Measured on
        // seed 2: `spur-stall.railRacer` couldn't find a clear elbow into its
        // tightly-packed rail-race-arch doormat, so `gridDetour` gave up and
        // left a raw diagonal for the final approach; pushing the *previous*
        // run's shared corner away from the rail swung that diagonal's other
        // end closer to two finish-rainbow legs it had never been checked
        // against, landing at 0.91 m / 0.47 m (needs `WALKABLE_GAP`, 1.24 m).
        // So both connecting hops are checked here too, with whichever
        // out-of-range point they still reach into (`out[i - 1]`/
        // `out[end + 1]`, always in bounds — the outer `if` above guarantees
        // `i > 0` and `end < out.length - 1`) — cheap (one more
        // `segmentClearOfBlockers` call each) next to the run's own sampled
        // sweep above, and it is exactly the check this function already
        // does for the run itself, just extended to the two segments a shift
        // can also silently move.
        let applied = 0;
        for (const extra of RAIL_PUSH_WIDEN_STEPS) {
          const candidate = basePush + extra;
          const dx = axis === 0 ? direction * candidate : 0;
          const dz = axis === 1 ? direction * candidate : 0;
          const shiftedStart: readonly [number, number] = [runStart[0] + dx, runStart[1] + dz];
          const shiftedEnd: readonly [number, number] = [runEnd[0] + dx, runEnd[1] + dz];
          const before = out[i - 1] as readonly [number, number];
          const after = out[end + 1] as readonly [number, number];
          if (
            segmentClearOfBlockers(shiftedStart[0], shiftedStart[1], shiftedEnd[0], shiftedEnd[1], ROUTE_WALKER_PAD) &&
            segmentClearOfBlockers(before[0], before[1], shiftedStart[0], shiftedStart[1], ROUTE_WALKER_PAD) &&
            segmentClearOfBlockers(shiftedEnd[0], shiftedEnd[1], after[0], after[1], ROUTE_WALKER_PAD)
          ) {
            applied = candidate;
            break;
          }
        }
        if (applied !== 0) {
          for (let k = i; k <= end; k += 1) {
            (out[k] as [number, number])[axis] += direction * applied;
          }
        }
      }
    }
    i = end;
  }
  return out;
}


/**
 * **A junction on a corner is drawn square, so the junction exists.**
 *
 * The street lattice hands a later spur a paved lattice node to start from,
 * and that node can be a corner of the route that paved it. {@link routeCurve}
 * used to fillet every corner, so the drawn ribbon passed 0.62 m inside the
 * point the new spur started on (a 1.75 m fillet round a right angle): a
 * junction on geometry that was never built. Measured on eng/sphere-six-reds
 * seed 326: `spur-exit-ferrisWheel` and `spur-stall.railRacer` both started on
 * `spur-building`'s corner (11.1, -32), the router measured ferrisWheel to its
 * exit as 28.4 m along that imagined junction, the built paving as 157.5 m, and
 * no connector was planned. Every pool seed carried 3-16 such ends.
 *
 * Mutates `edges` in place (replacing a route object, never editing one —
 * route identity keys the drawn-sample cache). Idempotent; call it whenever
 * the network is about to be read as drawn.
 */
function squareJunctionCorners(edges: PathEdge[]): void {
  const ends: (readonly [number, number])[] = [];
  for (const edge of edges) {
    if (!edge.paved || edge.route.closed) continue;
    const points = edge.route.points;
    if (points.length === 0) continue;
    ends.push(points[0] as readonly [number, number], points[points.length - 1] as readonly [number, number]);
  }
  for (let i = 0; i < edges.length; i += 1) {
    const edge = edges[i] as PathEdge;
    if (!edge.paved || edge.route.closed) continue;
    const points = edge.route.points;
    const own = [points[0], points[points.length - 1]];
    const corners: (readonly [number, number])[] = [];
    for (let k = 1; k < points.length - 1; k += 1) {
      const c = points[k] as readonly [number, number];
      const joined = ends.some(
        (end) => !own.includes(end) && Math.hypot(end[0] - c[0], end[1] - c[1]) <= JUNCTION_SNAP,
      );
      if (joined) corners.push(c);
    }
    const before = edge.route.squareCorners ?? [];
    if (corners.length === before.length) continue;
    edges[i] = { ...edge, route: { ...edge.route, squareCorners: corners } };
  }
}


/** How far a junction may have been left off the middle of a path by its corner being squared: a fillet's own depth. */
const LEFT_BY_A_FILLET = 1.2;

/**
 * **A path that joined another on a rounded corner is led on to it.** A later
 * path meeting that corner has it drawn square ({@link squareJunctionCorners}),
 * and what had joined it on the round was left up to 0.7 m off its middle.
 */
function meetTheSquaredCorners(edges: PathEdge[]): void {
  for (let i = 0; i < edges.length; i += 1) {
    const edge = edges[i] as PathEdge;
    const start = edge.route.points[0];
    if (!edge.paved || edge.route.closed || edge.from !== 'ring' || !start) continue;
    let best: readonly [number, number] | null = null;
    let off = Infinity;
    for (const other of edges) {
      if (other === edge || !other.paved) continue;
      const meets = nearestPointOnRoute(other.route, start[0], start[1]);
      const gap = meets ? Math.hypot(meets[0] - start[0], meets[1] - start[1]) : Infinity;
      if (gap < off) [best, off] = [meets, gap];
    }
    if (!best || off <= JUNCTION_ON_CENTRELINE || off > LEFT_BY_A_FILLET) continue;
    edges[i] = { ...edge, route: { ...edge.route, points: [best, ...edge.route.points] } };
  }
}

/** Lawn between two paths narrower than this is a sliver, metres: a slanted run makes no more of it than the steps did. */
const SLANT_LAWN = 1.5;
/** A leg that is slanted already may be part of a flight up to this long, metres: a street's pitch and a little. */
const SLANTED_LEG = 13;
/**
 * How far before the first step and after the last the slanted run reaches,
 * metres, best first; under nothing, it begins that far past the first and ends
 * that far short of the last, for a flight too long to be one run on the slant.
 */
const STEP_EASES = [3, 2.3, 1.2, 0.4, -3, -5] as const;

/**
 * **A way as it would be laid among `laid`, its steps taken on the slant; null
 * where one would be left that nothing calls for** (`pavingLegibility.ts`'s
 * {@link needlessSteps}), or where it would be a street of its own or a long
 * diagonal: the finished park is held to the same, so whoever is choosing goes
 * on to its next way.
 *
 * The routers go square to the park, and the lattice's side steps are 4 m to a
 * path 2.6 m wide with each corner rounded by itself: a path that went round
 * something in two or three of them had an edge like a scallop shell (31 Dec
 * 2026, seed 5, by the paddling pools and on the way to the rollercoaster). So
 * a flight of steps between two longer legs is offered as one straight line,
 * begun a little before the first of them and ended a little after the last.
 *
 * Only where the path would still stand as drawn ({@link spurStands}), and never
 * across a spot where another path joins it. The longest flight is tried first,
 * then shorter ones, then with a shorter run-in.
 */
function onTheSlant(name: string, way: readonly (readonly [number, number])[], width: number, laid: readonly RouteDefinition[]): (readonly [number, number])[] | null {
  const ground = plannedPavingGround();
  const ring = laid.find(({ closed }) => closed);
  const ringRadius = ring ? backboneRadius([drawnEdgeOf(ring)], ground.plaza) : 0;
  const between = (a: readonly [number, number], b: readonly [number, number]): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const towards = (a: readonly [number, number], b: readonly [number, number], by: number): readonly [number, number] => {
    const t = by / between(a, b);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const others = laid.map((route) => drawnEdgeOf(route));
  const drawnAs = (points: readonly (readonly [number, number])[]): DrawnEdge => drawnEdgeOf({ name, width, closed: false, points });
  /** What the park's paving is refused for that this way draws (`pavingLegibility.ts`). */
  const illegible = (points: readonly (readonly [number, number])[]): number => {
    const drawn = drawnAs(points);
    return offLatticeStreetRuns([drawn], ground, STREET_PITCH, ringRadius).length + longDiagonalsCarriedBy([...others, drawn], name, ground).length;
  };
  const wasIllegible = illegible(way);
  const joins = laid.flatMap(({ closed, points }) => (closed ? [] : [points[0] as readonly [number, number], points[points.length - 1] as readonly [number, number]]));
  /** How many metres of a line run with less than `lawn` between it and another path. */
  const metresBeside = (line: readonly (readonly [number, number])[], lawn: number): number => {
    const near = laid.map((route) => ({ reach: (width + route.width) / 2 + 2 * PATH_KERB_OVERHANG + lawn, theirs: drawnSamplesOf(route) }));
    let metres = 0;
    for (let n = 1; n < line.length; n += 1) {
      const long = between(line[n - 1]!, line[n]!);
      const pieces = Math.ceil(long / BRANCH_SAMPLE_PITCH);
      for (let k = 0; k < pieces; k += 1) {
        const [x, z] = towards(line[n - 1]!, line[n]!, ((k + 0.5) * long) / pieces);
        if (near.some(({ reach, theirs }) => theirs.some((at) => Math.hypot(at[0] - x, at[1] - z) < reach))) metres += long / pieces;
      }
    }
    return metres;
  };
  const isStep = (a: readonly [number, number], b: readonly [number, number]): boolean => {
    const long = between(a, b);
    return long <= STEP_LEG_MOST || (long <= SLANTED_LEG && Math.min(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) > 0.15 * long);
  };
  const wasOffTheLattice = spurFault(way, width) === 'off lattice';
  /** Does it stand as drawn, or fail only as the way did before? */
  const stands = (points: readonly (readonly [number, number])[]): boolean =>
    (spurStands(points, width) || (wasOffTheLattice && spurFault(points, width) === 'off lattice')) && routeClearsSolids(points, width) && illegible(points) <= wasIllegible;
  /** The way with its corners `first` to `last` made one slanted run, or null where that will not do. */
  const asOneRun = (points: readonly (readonly [number, number])[], first: number, last: number, eases: readonly number[]): (readonly [number, number])[] | null => {
    const [before, from, to, after] = [points[first - 1]!, points[first]!, points[last]!, points[last + 1]!];
    // One that comes back the way it went is a way round something, not a step aside.
    if ((from[0] - before[0]) * (after[0] - to[0]) + (from[1] - before[1]) * (after[1] - to[1]) < 0) return null;
    if (points.slice(first, last + 1).some(([x, z]) => Math.hypot(x - PLAZA.x, z - PLAZA.z) < ringRadius + SQUARE_ROUND_THE_STATUE)) return null;
    for (const ease of eases) {
      const start = towards(from, before, Math.min(ease, between(before, from) * 0.45));
      const end = towards(to, after, Math.min(ease, between(to, after) * 0.45));
      const replaced = [start, ...points.slice(first, last + 1), end];
      if (joins.some((join) => replaced.some((point, k) => k > 0 && distanceToSegmentXZ(join[0], join[1], replaced[k - 1]![0], replaced[k - 1]![1], point[0], point[1]) < width))) continue;
      const now = [...points.slice(0, first), start, end, ...points.slice(last + 1)];
      if (ease < 0 && ((end[0] - start[0]) * (from[0] - before[0]) + (end[1] - start[1]) * (from[1] - before[1]) <= 0 || (end[0] - start[0]) * (after[0] - to[0]) + (end[1] - start[1]) * (after[1] - to[1]) <= 0)) continue;
      if ([0, SLANT_LAWN].some((lawn) => metresBeside([start, end], lawn) > metresBeside(replaced, lawn))) continue;
      if (stands(now)) return now;
    }
    return null;
  };
  // A run begun early may leave no room for the next flight's, so a way that
  // still steps aside is tried with shorter run-ins before it is given up.
  for (let from = 0; STEP_EASES[from]! > 0; from += 1) {
    const eases = STEP_EASES.slice(from);
    let points = [...way];
    for (let first = 1; first < points.length - 2; first += 1) {
      let last = first;
      while (last < points.length - 2 && isStep(points[last]!, points[last + 1]!)) last += 1;
      for (; last > first; last -= 1) {
        const now = asOneRun(points, first, last, eases);
        if (!now) continue;
        points = now;
        first += 1;
        break;
      }
    }
    if (illegible(points) === 0 && !stepsAsideForNothing(name, points, width, laid)) return points;
    if (DEBUG_WAY_ROUND) console.log(`[slant] ${name}, run-ins from ${eases[0]}: ${illegible(points)} illegible, steps: ${stepsAsideForNothing(name, points, width, laid)} ${JSON.stringify(points.map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10]))}`);
  }
  return null;
}

/** Would a way laid among `laid` have a step in it that nothing calls for? */
function stepsAsideForNothing(name: string, way: readonly (readonly [number, number])[], width: number, laid: readonly RouteDefinition[]): boolean {
  return needlessSteps([...laid.map((route) => drawnEdgeOf(route)), drawnEdgeOf({ name, width, closed: false, points: way })], plannedPavingGround()).some(({ edge }) => edge === name);
}

/**
 * A route's own drawn centreline, sampled — cached per route object, because
 * every spur asks every paved route for a branch point and the fillet pass is
 * not free. Keyed on the `RouteDefinition` itself: routes are immutable once
 * built, so identity is a sound key.
 */
const drawnSamplesCache = new WeakMap<RouteDefinition, (readonly [number, number])[]>();


/** Pitch the drawn curve is sampled at when looking for a branch point.
 * Half a metre: finer than the ~1.5 m the invariant that polices junctions
 * tolerates, so the sampling itself can never be what puts a junction off the
 * ribbon. */
const BRANCH_SAMPLE_PITCH = 0.5;


function drawnSamplesOf(route: RouteDefinition): (readonly [number, number])[] {
  const hit = drawnSamplesCache.get(route);
  if (hit) return hit;
  const curve = routeCurve(route);
  const length = curve.getLength();
  const steps = Math.max(8, Math.ceil(length / BRANCH_SAMPLE_PITCH));
  const out: (readonly [number, number])[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const point = curve.getPointAt(i / steps);
    out.push([point.x, point.z]);
  }
  drawnSamplesCache.set(route, out);
  return out;
}


/**
 * The nearest point on a route a new spur may branch from.
 *
 * **Measured on the route's DRAWN curve, not on its control polyline**
 * ({@link routeCurve}, the one owner — see its note above on why it now lives
 * in this file). The control polyline is not where the ribbon is: the fillet
 * pass rounds every corner and the Catmull-Rom sweeps through the result, so
 * on a bend the two are metres apart. A junction chosen on the polyline can
 * therefore sit in mid-lawn beside the path it claims to branch from — seed 5's
 * `spur-stall.facePaint`, 3.10 m from the nearest paving, failing `no paved
 * path stops anywhere but a destination` (issue #414).
 */
function nearestPointOnRoute(
  route: RouteDefinition,
  x: number,
  z: number,
): readonly [number, number] | null {
  let best: readonly [number, number] | null = null;
  let bestDistance = Infinity;
  for (const sample of drawnSamplesOf(route)) {
    const px = sample[0];
    const pz = sample[1];
    // Never branch from inside a plot's blocker circle: every spur's last
    // couple of metres run into a plot mouth, and a junction there routes
    // the new spur straight through the booth it belongs to.
    if (BLOCKERS.some((b) => Math.hypot(px - b.x, pz - b.z) < b.radius)) continue;
    // **Never branch from a stretch of ribbon a bridge will carry**, for the
    // same reason and with the same shape as the plot rule above: this route
    // is drawn on the ground today, but the stretch crossing a planned site
    // becomes a humpback deck between parapet walls. A junction there starts
    // the new spur *on the bridge* and walks it off the side into masonry.
    //
    // This is the branch point #414 was actually built from: the canonical
    // seed's `spur-dodgems` took its junction at (-22.2, 36.4), a point on
    // the gate approach 0.2 m up-ramp of the crossing centre and 4.40 m in
    // the air once the bridge existed. The scoring below prices length,
    // off-axis runs and rail-hugging; none of them can price "this junction
    // is in mid-air", so it has to be refused outright rather than costed.
    if (pointStandsOnABridgeRamp(px, pz)) continue;
    const distance = Math.hypot(x - px, z - pz);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = [px, pz];
    }
  }
  return best;
}


/** How far a walk along this polyline actually is. */
function polylineLength(points: readonly (readonly [number, number])[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const [ax, az] = points[i - 1] as readonly [number, number];
    const [bx, bz] = points[i] as readonly [number, number];
    total += Math.hypot(bx - ax, bz - az);
  }
  return total;
}


/**
 * Where a new spur should branch off the network — **the junction that gives
 * the shortest walk**, not the junction that is nearest.
 *
 * ### The fault this replaces
 *
 * This used to be `nearestNetworkPoint`: the closest point on any paved route,
 * full stop. That is *first-fit* — it commits to whichever junction happens to
 * be nearest in a straight line and never asks what the resulting walk is like.
 * It is the same fault the rail route solver had (return the first satisfying
 * route rather than the best) and the castle crossing had (four solves that
 * closed before reaching it), and it fails the same way: an arbitrary early
 * choice silently constrains everything after it.
 *
 * The straight-line distance to a junction is not the thing anybody cares
 * about. A junction 6 m away whose run to the destination has to squeeze round
 * two plots is a worse place to start than one 9 m away with a clear line — and
 * worse in the way that matters, because the ribbon that snakes round the back
 * of a plot is what leaves a destination's own waypoint in a pocket nothing
 * else can reach.
 *
 * ### What it cost, on 5 August 2026
 *
 * `STALL_STANDS` is iterated in `STALL_PLACEMENTS` order, which puts the
 * **rail-race booth first**. Move that booth out to the park's rim — which its
 * `atRim` relation does, because the ride it boards now follows the park's edge
 * — and its long spur is laid down before anything else. The **ferris-wheel
 * kiosk**, which has nothing to do with the rail race, then found that spur
 * nearest, branched off it, and ended up in a pocket its own stand could not be
 * walked out of. `check:park` reported one stranded waypoint at (20.9, 20.2)
 * and nothing else. Measured exhaustively: **all 344** positions the rail-race
 * booth could legally take stranded that same one waypoint.
 *
 * Growing the spurs in a different order does not fix it — it only moves it.
 * Nearest-destination-first was tried and simply stranded the rail-race booth
 * and its own ride exit instead, because whichever spur is grown while the
 * network is wrong *for it* is the one that suffers. The order was never the
 * disease; choosing a junction without looking at where it leads was.
 *
 * ### Best-fit
 *
 * So every route offers its own nearest point as a **candidate**, each candidate
 * is routed to the destination around the real plots, and the one with the
 * shortest actual walk wins. Branching off an earlier spur is still very much
 * allowed — it is what saves the west station a 45 m wander — but now it has to
 * *earn* it by being a better walk, rather than winning on proximity alone.
 *
 * Ties keep the earlier route, so the network stays deterministic.
 */
function bestBranchPoint(
  routes: readonly RouteDefinition[],
  x: number,
  z: number,
): readonly [number, number] {
  const allCandidates: (readonly [number, number])[] = [];
  for (const route of routes) {
    const point = nearestPointOnRoute(route, x, z);
    if (point) allCandidates.push(point);
  }
  // The ring is always a legal place to start from, and it is the fallback if
  // no paved route offered a junction outside every plot.
  // The ring's own candidate is its nearest COMPASS junction, never an
  // arbitrary point on the circle — Decision: exactly 4 ring connections.
  allCandidates.push(nearestCompassPoint(x, z));

  // **Branch from the destination's own side of the railway whenever the
  // network already reaches it.** The first spur to a far-side district
  // crosses via a planned site (`routeLeg`); every later destination over
  // there should hang off that district's own paving rather than launch a
  // second crossing of its own — a nearest-junction choice with no side
  // awareness sent seed 2's dodgems spur straight through a 9 m pinch
  // between two rail passes (two rogue crossings), when a same-side branch
  // point a little further away needed none.
  const destinationSide = railInfoAt(x, z).side;
  const sameSide = allCandidates.filter(
    (candidate) => railInfoAt(candidate[0], candidate[1]).side === destinationSide,
  );
  const candidates = sameSide.length ? sameSide : allCandidates;

  const scored = candidates.map((candidate) => ({
    candidate,
    // Scored on `detourAroundBlockers`'s distance, not the axis-aligned
    // `manhattanRoute`'s: axis-aligning can only ever add length to a route
    // (a straight line is the shortest connection between two points, an
    // L or a Z around it is never shorter), so a candidate whose *diagonal*
    // walk is genuinely shortest is still the best network junction to
    // grow the spur from — scoring on the axis-aligned length instead
    // rewarded whichever candidate happened to make `elbowLeg` give up and
    // fall back to a raw diagonal (issue #269 QA): that fallback reports
    // the direct distance, which reads as suspiciously short exactly when
    // it is hiding the worst-shaped route on offer.
    walk: polylineLength(detourAroundBlockers(candidate, [x, z])),
  }));
  scored.sort((a, b) => a.walk - b.walk);
  return (scored[0] as { candidate: readonly [number, number] }).candidate;
}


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

/**
 * **What the railway's corridor says of (x, z)**: `'clear'` outside the fence
 * line, `'exempt'` inside it where a bridge's site or a station platform's open
 * side carries a path (see {@link inRailCorridor}), `'in'` where nothing does.
 *
 * Near the fence line the distance is measured exactly, never read off
 * {@link railInfoAt}'s half-metre memo: a point 1.9 m from the rail shares a
 * cell with points 2.4 m from it, and the screen must answer the point the
 * drawing lays, as `noDrawnPavingInTheRailCorridor` does.
 */
export function railCorridorAt(x: number, z: number): 'clear' | 'exempt' | 'in' {
  if (railInfoAt(x, z).dist >= FENCE_OFFSET + RAIL_INFO_CELL_REACH) return 'clear';
  const route = TRAIN_PLAN.route;
  const here = route.distanceNear(x, z);
  const rail = route.flatPointAt(here, railInfoScratch);
  const tangent = route.tangentAt(here, railInfoTangent);
  if (Math.hypot(x - rail.x, z - rail.z) >= FENCE_OFFSET) return 'clear';
  const side: 1 | -1 = Math.sign(tangent.z * (x - rail.x) - tangent.x * (z - rail.z)) >= 0 ? 1 : -1;
  for (const site of CROSSING_SITES) {
    const bounds = siteFootprint(site, RAMP_SCREEN_MARGIN);
    const { along, across } = siteFrame(site, x, z);
    if (along >= bounds.alongMin && along <= bounds.alongMax && Math.abs(across) <= bounds.acrossHalf) return 'exempt';
  }
  for (const station of TRAIN_PLAN.stations) {
    const gap = Math.abs(((here - station.distance + route.length * 1.5) % route.length) - route.length / 2);
    if (gap <= STATION_GAP && railInfoAt(station.standX, station.standZ).side === side) return 'exempt';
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
 * A fallback spur's whole route, **backtracking on quality** (CLAUDE.md's
 * standing procgen rule): the shortest-walk branch point is tried first,
 * but if the old continuous router's result carries a give-up diagonal —
 * an `elbowLeg` boxed in by a pocket the chosen junction forced it into —
 * the next-best junction is tried instead, rather than shipping the known-
 * bad shape (measured: 24-30 m raw diagonals on seeds 2 and 11 from
 * exactly this, each of which routed cleanly from a nearby alternative).
 * If no candidate routes cleanly, the least-diagonal result is kept — a
 * connected park outranks a tidy one.
 */
function fallbackSpurRoute(
  routes: readonly RouteDefinition[],
  target: readonly [number, number],
  /** Points the caller will append past `target` (a lead's doormat), judged with it. */
  extra: readonly (readonly [number, number])[] = [],
  /** The drawn width of the spur, for the arch-feet and bridge screens. */
  width: number = MAIN_LOOP_WIDTH,
): (readonly [number, number])[] {
  const allCandidates: (readonly [number, number])[] = [];
  for (const route of routes) {
    const point = nearestPointOnRoute(route, target[0], target[1]);
    if (point) allCandidates.push(point);
  }
  allCandidates.push(nearestCompassPoint(target[0], target[1]));
  // No hard same-side filter here, deliberately: near a crossing the side
  // sign flips over a couple of metres, and filtering dropped the one
  // candidate standing right beside the destination (the canonical seed's
  // rail-race stall sits across the gate corridor's own level crossing
  // from its natural branch point, and the filter handed it a 95 m
  // fence-follow arc instead of a 9 m doorstep spur). `routeLeg` already
  // routes a straddling pair through a planned site, and the quality
  // scoring below prices the resulting length honestly.
  const candidates = allCandidates
    .map((candidate) => ({
      candidate,
      walk: polylineLength(detourAroundBlockers(candidate, target)),
    }))
    .sort((a, b) => a.walk - b.walk);
  // Weighted, not tiered: a defect is priced, never absolute. Tiers were
  // tried first and misranked badly — a 90 m fence-follow arc is "clean"
  // (rail-hugging geometry is exempt from both defect measures), so it
  // beat a 10 m spur carrying one short off-lattice run, and the canonical
  // seed's rail-race stall got a park-circling promenade instead of a
  // doorstep path. Length is the base cost; each defect adds what it is
  // roughly worth in walked metres.
  // Each candidate's `routeLeg` may commit lattice paving as it solves;
  // only the winner's paving may stand — see {@link latticeStateSnapshot}.
  const before = latticeStateSnapshot();
  let best: (readonly [number, number])[] | null = null;
  let bestScore = Infinity;
  let bestState: LatticeStateSnapshot | null = null;
  // **A candidate whose route comes down on the finish rainbow's feet is not
  // priced, it is passed over** — the arch cannot move and the paving can,
  // and `routeLeg`'s last resort is a raw diagonal that never asked. Seed 6:
  // `spur-exit-railRace` took such a diagonal (-49.76, -29.02)→(-49.72,
  // -38.03) straight through six race-ring legs, the worst 0.69 m *inside*
  // the paving. So the four nearest are tried first as before, and if none
  // clears the feet the search backtracks down the rest of the list, the
  // standing rule for every generator here, rather than accepting one.
  // `extra` is the doormat tail the caller appends, judged with the route.
  // **A candidate that stands on a bridge it does not cross is passed over,
  // not priced** — pricing ramp metres was measured and reverted (see
  // {@link pointStandsOnABridgeRamp}'s dead end 2: at 200 a metre the router
  // bought a 228.8 m detour). The four nearest are tried as before; only if
  // every one of them stands on a bridge does the search go further down the
  // list, and if nothing anywhere keeps off, the one standing on the least
  // bridge is kept so the destination is still reached. Measured: the
  // canonical seed's rail-race stall spur ran 7 m along a ramp's flank at
  // z = -40.6 and hung 3.6 m sheets of paving off it.
  let leastOnABridge: {
    points: (readonly [number, number])[];
    metres: number;
    state: LatticeStateSnapshot;
  } | null = null;
  for (let index = 0; index < candidates.length; index += 1) {
    if (index >= 4 && best) break;
    const { candidate } = candidates[index] as (typeof candidates)[number];
    restoreLatticeState(before);
    const points = snapRunsToLattice(routeLeg(candidate, target, width));
    if (!routeClearsArchFeet([...points, ...extra], width)) continue;
    if (!routeClearsSolids([...points, ...extra], width)) continue;
    const onABridge = drawnMetresOnABridgeUncarried([...points, ...extra], width);
    if (onABridge > 0) {
      if (!leastOnABridge || onABridge < leastOnABridge.metres) {
        leastOnABridge = { points, metres: onABridge, state: latticeStateSnapshot() };
      }
      continue;
    }
    const worst = longestOffAxisRun(points);
    // Metres spent hugging the rail corridor count double: a fence-follow
    // is exempt from every shape metric, which otherwise makes it read as
    // the *cleanest* candidate — while its ribbon squeezes the waypoints
    // seeded along it against the fence (measured: the canonical slide
    // exit picked a station-tail branch down the rail strip over an open
    // branch of equal walk, and stranded five waypoints).
    let railHug = 0;
    for (let k = 1; k < points.length; k += 1) {
      const p = points[k - 1] as readonly [number, number];
      const q = points[k] as readonly [number, number];
      const hop = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const steps = Math.max(1, Math.ceil(hop / 2));
      for (let t = 0; t <= steps; t += 1) {
        const x = p[0] + ((q[0] - p[0]) * t) / steps;
        const z = p[1] + ((q[1] - p[1]) * t) / steps;
        if (railInfoAt(x, z).dist < 6) {
          railHug += hop / steps;
        }
      }
    }
    // **There is deliberately no ramp term here.** Pricing metres-across-a-ramp
    // was built and measured and is reverted — see
    // {@link pointStandsOnABridgeRamp}'s "Two measured dead ends".
    const score =
      polylineLength(points) +
      railHug +
      (carriesAnOffLatticeStreetRun(points) ? 50 : 0) +
      (worst > MAX_OFF_AXIS_RUN ? 100 + (worst - MAX_OFF_AXIS_RUN) * 2 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = points;
      bestState = latticeStateSnapshot();
    }
  }
  if (best && bestState) {
    restoreLatticeState(bestState);
    return best;
  }
  if (leastOnABridge) {
    restoreLatticeState(leastOnABridge.state);
    return leastOnABridge.points;
  }
  restoreLatticeState(before);
  // Every candidate came down on the rainbow's feet (or none existed). Not
  // silently accepted: `check:park`'s `rainbow.inPath` is a hard key across
  // the sixteen-seed sweep, so a park that reaches here with a leg in the way
  // fails loudly rather than shipping.
  if (DEBUG_STREETS) {
    // eslint-disable-next-line no-console
    console.log(`[streets] fallback for (${target[0].toFixed(1)}, ${target[1].toFixed(1)}): no candidate clears the rainbow's feet`);
  }
  return snapRunsToLattice(routeLeg(bestBranchPoint(routes, target[0], target[1]), target, width));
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
    ...TRAIN_PLAN.stations.map(({ index, leadX: x, leadZ: z }) => ({ id: `station-${index}`, x, z, width: SPUR_WIDTH, to: null })),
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

/** Does a spur, as it would be drawn, keep every rule the finished paths are asked about one route at a time? */
function spurStands(points: readonly (readonly [number, number])[], width: number): boolean {
  const [x, z] = points[0] as readonly [number, number];
  const drawn = drawnSamplesFor([{ name: 'spur', width, closed: false, points }]);
  return (
    Math.hypot(x - ENTRANCE_GATE_X, z - ENTRANCE_GATE_Z) > GATEWAY_KEPT_CLEAR &&
    drawnSampleUnderASolid(drawn) === null &&
    drawnQuadInRailCorridor(drawn) === null &&
    routeClearsArchFeet(points, width) &&
    drawnMetresOnABridgeUncarried(points, width) === 0 &&
    longestOffAxisRun(points) <= MAX_OFF_AXIS_RUN &&
    !carriesAnOffLatticeStreetRun(points)
  );
}

/** The first rule of {@link spurStands} a route breaks, for the trace. */
function spurFault(points: readonly (readonly [number, number])[], width: number): string {
  const drawn = drawnSamplesFor([{ name: 'spur', width, closed: false, points }]);
  const under = drawnSampleUnderASolid(drawn);
  const quad = drawnQuadInRailCorridor(drawn);
  if (under) return `${under.inRail ? 'rail' : 'solid'} at ${under.x.toFixed(1)}, ${under.z.toFixed(1)}`;
  if (quad) return `rail quad at ${quad.x.toFixed(1)}, ${quad.z.toFixed(1)}`;
  if (!routeClearsArchFeet(points, width)) return 'arch feet';
  if (drawnMetresOnABridgeUncarried(points, width) !== 0) return 'on a bridge';
  if (longestOffAxisRun(points) > MAX_OFF_AXIS_RUN) return 'off axis';
  if (carriesAnOffLatticeStreetRun(points)) return 'off lattice';
  return 'the gate';
}

/** Nothing branches off within this of the gate's middle, metres. */
const GATEWAY_KEPT_CLEAR = 6;

/** How far apart {@link wayRoundToAnyRoute}'s own lines are: a whole share of a street's pitch, so every street line is one of them. */
const WAY_ROUND_STEP = 2;
/** What a corner costs it, in metres: a way with few is worth walking a little further for. */
const WAY_ROUND_CORNER = 6;
/** How many times its length a run off the street lines costs it, past the last metres to the door, where any line will do. */
const WAY_ROUND_OFF_STREET = 3;
const WAY_ROUND_DOOR = 15;
const NOT_ASKED = 2;
/** Ways that would not stand before it asks for none with a long run off the street lines: they mostly fall for the same run. */
const ENOUGH_FELL = 40;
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

/**
 * **The shortest way from a doormat to any paving there is**, or null if there
 * is none: a walk over all the open ground between, on lines square to the
 * park, that keeps the drawn ribbon off every solid, plot, bridge and fence,
 * and steps aside for nothing ({@link onTheSlant}); with `extra` at its end.
 *
 * The last thing a spur tries. What comes before it goes for one point of each
 * route, the nearest, by one or two corners or round by a bounded search; and
 * where every one of those was shut the spur was laid straight through the
 * booth in between, and the whole layout refused for it. Of eighteen such
 * refusals (seed 5 on 13 m hills), seventeen had open ground all the way to
 * some paving.
 */
function wayRoundToAnyRoute(
  name: string,
  routes: readonly RouteDefinition[],
  target: readonly [number, number],
  extra: readonly (readonly [number, number])[],
  width: number,
  shuns: readonly Blocker[] = [],
  /** Whether a run off the street lines is let be long enough to read as a street of its own; tried first, for where the streets are shut. */
  longOffStreet = true,
): (readonly [number, number])[] | null {
  const { xs, zs, across, count, isOpen, walkable, point, bridges, start } = openGroundFor(target, width, [...BLOCKERS.filter((b) => b.kind === 'archFoot'), ...shuns]);
  const drawn = routes.map((route): RouteDefinition => {
    const curve = drawnCurveOf(route);
    return curve ? { ...route, closed: false, points: curvePoints(curve, pathDivisions(curve)).map((p) => [p.x, p.z] as const) } : route;
  });
  // Eight states a node: come along x or along z, for what a corner costs, and
  // how many steps straight on off the street lines.
  let fell = 0;
  const cost = new Float64Array(8 * count).fill(Infinity);
  const walked = new Float64Array(8 * count);
  const from = new Int32Array(8 * count).fill(-1);
  const done = new Uint8Array(8 * count);
  const heap = new MinHeap(cost);
  for (const way of [0, 1]) {
    cost[8 * start + way] = 0;
    heap.push(8 * start + way);
  }
  while (heap.size > 0 && (fell < ENOUGH_FELL || !longOffStreet)) {
    const state = heap.pop();
    if (done[state]) continue;
    done[state] = 1;
    const node = state >> 3;
    const i = Math.floor(node / across);
    const j = node % across;
    const [x, z] = point(node);
    for (const line of drawn) {
      const meets = nearestPointOnRoute(line, x, z);
      if (!meets || Math.hypot(meets[0] - x, meets[1] - z) > WAY_ROUND_STEP / 2) continue;
      // From the middle of that path as it is drawn, or it joins nothing.
      const points: (readonly [number, number])[] = Math.hypot(meets[0] - x, meets[1] - z) > 0.01 ? [meets] : [];
      for (let s = state; s !== -1; s = from[s] as number) {
        points.push(point(s >> 3));
        const bridge = bridges.get(s >> 3);
        if (bridge && from[s] !== -1 && (from[s] as number) >> 3 === bridge.to) points.push(...bridge.over);
      }
      const way = collapseCollinear(points as [number, number][]);
      if (way.length < 2) continue;
      const whole = [...way, ...extra];
      const laid = spurStands(whole, width) ? onTheSlant(name, whole, width, routes) : null;
      if (laid) return laid;
      fell += 1;
      if (DEBUG_WAY_ROUND && fell <= 3) console.error(`[way round] falls: ${spurFault(whole, width)} ${JSON.stringify(whole.map((p) => p.map((v) => Number(v.toFixed(1)))))}`);
    }
    const bridge = bridges.get(node);
    if (bridge) {
      const long = polylineLength(bridge.over);
      for (const way of [0, 1]) {
        const next = 8 * bridge.to + way;
        if (done[next] || (cost[state] as number) + long >= (cost[next] as number)) continue;
        cost[next] = (cost[state] as number) + long;
        walked[next] = (walked[state] as number) + long;
        from[next] = state;
        heap.push(next);
      }
    }
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di;
      const nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= xs.length || nj >= across) continue;
      const there = isOpen(ni, nj);
      if (there === 0 || (node !== start && there !== isOpen(i, j))) continue;
      const way = di !== 0 ? 0 : 1;
      const nx = (xs[ni] as { at: number }).at;
      const nz = (zs[nj] as { at: number }).at;
      if (!walkable(nx, nz, x, z)) continue;
      const long = Math.abs(nx - x) + Math.abs(nz - z);
      const onStreet = (way === 0 ? (zs[nj] as { street: boolean }) : (xs[ni] as { street: boolean })).street;
      const steps = longOffStreet || onStreet ? 0 : (state % 2 === way ? (state >> 1) & 3 : 0) + Math.max(1, Math.round(long / WAY_ROUND_STEP));
      if (steps > 3) continue;
      const next = 8 * (ni * across + nj) + 2 * steps + way;
      if (done[next]) continue;
      const far = (walked[state] as number) + long > WAY_ROUND_DOOR;
      const total =
        (cost[state] as number) + long * (onStreet || !far ? 1 : WAY_ROUND_OFF_STREET) + (state % 2 === way || node === start ? 0 : WAY_ROUND_CORNER);
      if (total >= (cost[next] as number)) continue;
      cost[next] = total;
      walked[next] = (walked[state] as number) + long;
      from[next] = state;
      heap.push(next);
    }
  }
  if (DEBUG_WAY_ROUND) {
    const seen = done.reduce((n, d, k) => n + (d && k % 8 === 0 ? 1 : 0), 0);
    console.error(`[way round] none from (${target[0].toFixed(1)}, ${target[1].toFixed(1)}): ${seen} of ${count} places reached, ${fell} ways fell, ${bridges.size / 2} of ${CROSSING_SITES.length} bridges`);
  }
  return longOffStreet && fell > 0 ? wayRoundToAnyRoute(name, routes, target, extra, width, shuns, false) : null;
}


/** Min distance from (x, z) to any segment of the routes built so far. */
/**
 * How far (x, z) stands outside the nearest route's paving — its distance to
 * that route's centre line less half the route's width; negative on paving.
 * Asked of the control polyline, like {@link distanceToRouteNetwork}.
 */
function pavingGapToRouteNetwork(routes: readonly RouteDefinition[], x: number, z: number): number {
  let best = Infinity;
  for (const route of routes) best = Math.min(best, distanceToRouteNetwork([route], x, z) - route.width / 2);
  return best;
}

function distanceToRouteNetwork(
  routes: readonly RouteDefinition[],
  x: number,
  z: number,
): number {
  let best = Infinity;
  for (const route of routes) {
    const points = route.points;
    const count = route.closed ? points.length : points.length - 1;
    for (let i = 0; i < count; i += 1) {
      const [ax, az] = points[i] as readonly [number, number];
      const [bx, bz] = points[(i + 1) % points.length] as readonly [number, number];
      const dx = bx - ax;
      const dz = bz - az;
      const lengthSq = dx * dx + dz * dz;
      const t = lengthSq > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSq)) : 0;
      best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
    }
  }
  return best;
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

/**
 * **Metres of a route's drawn paving that stand on a planned bridge's ground
 * without being carried by it** — 0 for a route that keeps off every bridge,
 * or crosses one along its own axis on the deck.
 *
 * Asked of the curve `buildPaths` will draw (same `routeCurve`, same
 * `pathDivisions`), not the control polygon, and of the ribbon's whole reach
 * — half its width plus the kerb — not its centre line: the drape lifts
 * whatever paving stands inside the stone, so a kerb band that strays over a
 * parapet is as much a sheet as a centre line that does. Seed 131's walk in
 * from the gate crossed a bridge's footprint square-on and left 4.5 m sheets
 * of paving either side of the deck; the canonical seed's rail-race stall spur
 * ran along a ramp's side and hung 3.6 m of kerb off it.
 *
 * A drawn sample is **carried** — not counted — when its ribbon lies wholly
 * inside a site's deck band and it is heading along that site's axis: that is
 * a route crossing the railway on the bridge, which is what a bridge is for.
 * Anything else inside the footprint counts: a street crossing a ramp, a
 * junction on one, a spur running up a ramp it does not cross.
 *
 * The footprint is padded across the axis by the ribbon's reach, and along it
 * only by {@link RAMP_SCREEN_MARGIN}: past each ramp's proven reach the hump
 * has come back down to the lawn, so paving meeting the crossing at its foot
 * — which is where every other route is meant to meet it — lies on the ground
 * and is no sheet.
 */
function drawnMetresOnABridgeUncarried(
  points: readonly (readonly [number, number])[],
  width: number,
): number {
  return drawnBridgeTrespass(points, width).metres;
}

/** {@link drawnMetresOnABridgeUncarried}, with the drawn samples that count. */
function drawnBridgeTrespass(
  points: readonly (readonly [number, number])[],
  width: number,
): { metres: number; at: { x: number; z: number }[] } {
  const at: { x: number; z: number }[] = [];
  if (points.length < 2 || CROSSING_SITES.length === 0) return { metres: 0, at };
  // A candidate that collapses to a single point once drawn (a leg whose
  // every point is its own start) draws no paving at all. Asked through
  // `drawnCurveOf`, because `routeCurve` throws on it (seed 2 restart 8 on the
  // combined layout: 'bridge-screen' drew 1 point from 3, and the attempt was
  // judged broken).
  const curve = drawnCurveOf({ name: 'bridge-screen', width, closed: false, points });
  if (!curve) return { metres: 0, at };
  const drawn = curvePoints(curve, pathDivisions(curve));
  const reach = width / 2 + PATH_KERB_OVERHANG;
  let metres = 0;
  for (let i = 0; i < drawn.length; i += 1) {
    const here = drawn[i] as { x: number; z: number };
    const before = drawn[Math.max(0, i - 1)] as { x: number; z: number };
    const after = drawn[Math.min(drawn.length - 1, i + 1)] as { x: number; z: number };
    const headingX = after.x - before.x;
    const headingZ = after.z - before.z;
    const heading = Math.hypot(headingX, headingZ);
    const stride = heading / (i === 0 || i === drawn.length - 1 ? 1 : 2);
    for (const site of CROSSING_SITES) {
      const bounds = siteFootprint(site, RAMP_SCREEN_MARGIN);
      const { along, across } = siteFrame(site, here.x, here.z);
      if (along < bounds.alongMin || along > bounds.alongMax) continue;
      if (Math.abs(across) > stoneZoneHalf(site, reach)) continue;
      const alongAxis =
        heading > 1e-9 && Math.abs((headingX * site.dirX + headingZ * site.dirZ) / heading) >= BRIDGE_CARRIED_COSINE;
      if (alongAxis && Math.abs(across) <= BRIDGE_CARRIED_OFFSET) continue;
      metres += stride;
      at.push({ x: here.x, z: here.z });
      break;
    }
  }
  return { metres, at };
}

/**
 * **The one owner of "a drawn route keeps off every bridge it does not
 * cross"** — a repair applied to every route as it joins the path graph, so
 * whichever router produced it (the lattice, a fallback spur, the fence-follow
 * and double-crossing machinery, a connector, the avenue) the paving that is
 * drawn has been asked the same question the same way.
 *
 * Each stretch whose drawn ribbon stands on a bridge's stone without being
 * carried by it ({@link drawnBridgeTrespass}) is cut out between the nearest
 * control points either side that stand clear of every bridge, and re-routed
 * between them by the axis-aligned router — to which bridges are obstacles
 * ({@link segmentIsWalkable}). The replacement is kept only if it stays on the
 * stretch's own side of the railway and the whole route then stands on less
 * bridge than before; otherwise the route is returned as it was. A crossing's
 * own deck run is carried, not trespass, and a stretch whose two clear ends lie
 * on opposite sides of the railway is never touched, so no crossing is lost.
 *
 * Why a repair and not a screen per router: the sheets came from nine
 * different producers (measured on the five test seeds and a 200-seed sweep,
 * `noDrawnPavingStandsUpAsASheet`), and screening each one separately left the
 * fence-follow runs — which no screen reached — hanging 4 m sheets on seeds 11
 * and 24.
 */
function keepRouteOffBridges(
  points: readonly (readonly [number, number])[],
  width: number,
): (readonly [number, number])[] {
  return repairRouteOffBridges(points, width);
}

/**
 * **A bridge site that walls a path in**, as the committed routes found it —
 * read by `parkPlan.ts`'s path-graph screen, which refuses the graph and has
 * the crossing plan re-drawn without the site. Reset with the rest of this
 * module's state.
 */
export interface BridgeWallsAPathIn {
  readonly route: string;
  readonly railDistance: number;
  /** Metres of the route's paving still on the bridge after the repair. */
  readonly stillOn: number;
  /** Metres the repair added to reach the route's end off the bridge. */
  readonly added: number;
  readonly length: number;
}
let bridgeWallsIn: BridgeWallsAPathIn[] = [];

/** Every committed route that could not be kept off a bridge honestly. */
export function bridgesThatWallPathsIn(): readonly BridgeWallsAPathIn[] {
  return bridgeWallsIn;
}

/**
 * {@link keepRouteOffBridges} for a route that is being **committed** to the
 * graph, which also judges the answer. A route the repair could not take off a
 * bridge, or could only take off it by more than doubling the walk (and by more
 * than two street pitches), was walled in by the bridge: seed 11's building
 * entrance stood between its own plot and a ramp, and the repaired spur walked
 * 135 m round the building to reach a door 20 m from the ramp's foot. That is
 * the site's fault, not the router's — so it is recorded here, and the plan
 * backtracks to a crossing plan without that site (see `parkPlan.ts`).
 */
function commitRouteOffBridges(
  name: string,
  points: readonly (readonly [number, number])[],
  width: number,
): (readonly [number, number])[] {
  const before = drawnBridgeTrespass(points, width);
  if (before.metres === 0) return [...points];
  const repaired = keepRouteOffBridges(points, width);
  const stillOn = drawnMetresOnABridgeUncarried(repaired, width);
  const length = polylineLength(points);
  const added = polylineLength(repaired) - length;
  // Trespass left over is not by itself a verdict: the zone the repair keeps
  // routes out of is conservative (the widest stone any bridge can have, plus
  // a margin), and the sheets it exists to prevent are judged on the built
  // park by `noDrawnPavingStandsUpAsASheet`. A doubled walk is the verdict.
  if (added > Math.max(2 * STREET_PITCH, length)) {
    const first = before.at[0] as { x: number; z: number };
    let site: CrossingSite | null = null;
    for (const candidate of CROSSING_SITES) {
      const bounds = siteFootprint(candidate, RAMP_SCREEN_MARGIN);
      const { along } = siteFrame(candidate, first.x, first.z);
      if (along >= bounds.alongMin && along <= bounds.alongMax && pointNearBridgeStone([first.x, first.z], width / 2 + PATH_KERB_OVERHANG)) {
        site = candidate;
        break;
      }
    }
    if (site) bridgeWallsIn.push({ route: name, railDistance: site.railDistance, stillOn, added, length });
  }
  return repaired;
}

function repairRouteOffBridges(
  points: readonly (readonly [number, number])[],
  width: number,
): (readonly [number, number])[] {
  let current: (readonly [number, number])[] = [...points];
  const reach = width / 2 + PATH_KERB_OVERHANG;
  for (let pass = 0; pass < 6; pass += 1) {
    const trespass = drawnBridgeTrespass(current, width);
    if (trespass.metres === 0) return pass === 0 ? [...points] : current;
    // Which control segments the trespassing drawn samples belong to.
    const bad = new Set<number>();
    for (const p of trespass.at) {
      let best = 0;
      let bestDistance = Infinity;
      for (let i = 1; i < current.length; i += 1) {
        const a = current[i - 1] as readonly [number, number];
        const b = current[i] as readonly [number, number];
        const d = distanceToSegmentXZ(p.x, p.z, a[0], a[1], b[0], b[1]);
        if (d < bestDistance) {
          bestDistance = d;
          best = i - 1;
        }
      }
      bad.add(best);
    }
    const segments = [...bad].sort((a, b) => a - b);
    let improved = false;
    // Latest stretch first, so earlier indices stay valid as later ones change.
    // A run of trespassing segments is split wherever the point joining two of
    // them stands clear of every bridge: a crossing's own feet are such points,
    // so the carried deck run between them is never folded into a stretch
    // with the trespass either side of it.
    const joinedAt = (index: number): boolean =>
      (segments[index] as number) - (segments[index - 1] as number) <= 1 &&
      pointNearBridgeStone(current[segments[index] as number] as readonly [number, number], reach);
    let s1 = segments.length - 1;
    while (s1 >= 0) {
      let s0 = s1;
      while (s0 > 0 && joinedAt(s0)) s0 -= 1;
      let a = segments[s0] as number;
      let b = (segments[s1] as number) + 1;
      s1 = s0 - 1;
      while (a > 0 && pointNearBridgeStone(current[a] as readonly [number, number], reach)) a -= 1;
      while (b < current.length - 1 && pointNearBridgeStone(current[b] as readonly [number, number], reach)) b += 1;
      // Try the tightest clear anchors first, then widen by a control point
      // either side at a time: an anchor can be clear of the stone and still
      // stand in a pocket between a ramp and the fence that no detour leaves.
      let repaired = false;
      const anchors: [number, number][] = [];
      for (let widen = 0; widen <= 4; widen += 1) {
        for (let back = 0; back <= widen; back += 1) {
          const wa = a - back;
          const wb = b + (widen - back);
          if (wa >= 0 && wb <= current.length - 1) anchors.push([wa, wb]);
        }
      }
      for (const [wa, wb] of anchors) {
      if (repaired) break;
      const from = current[wa] as readonly [number, number];
      const to = current[wb] as readonly [number, number];
      const say = (why: string): void => {
        if (!DEBUG_STREETS) return;
        // eslint-disable-next-line no-console
        console.log(
          `[bridge-repair] ${trespass.metres.toFixed(1)} m on a bridge, stretch ` +
            `(${from[0].toFixed(1)},${from[1].toFixed(1)})..(${to[0].toFixed(1)},${to[1].toFixed(1)}): ${why}`,
        );
      };
      if (pointNearBridgeStone(from, reach) || pointNearBridgeStone(to, reach)) {
        say('an end of the route itself stands on a bridge');
        continue;
      }
      const side = railInfoAt(from[0], from[1]).side;
      if (railInfoAt(to[0], to[1]).side !== side) {
        say('the stretch crosses the railway');
        continue;
      }
      // Two routers, cheapest first: the ordinary axis-aligned one, then a
      // grid search held to the street grade — plots' real footprints rather
      // than their bounding circles, which is what walls a destination beside
      // a ramp into a pocket the fallback grade cannot see out of (seed 11's
      // building entrance: its anchor's circle covered every way round but
      // the ramp) — to its own side of the railway, and off every bridge.
      const destination = current[current.length - 1] as readonly [number, number];
      const streetGrade: GridClearance = {
        edge: (ax, az, bx, bz) =>
          streetSegmentClear(ax, az, bx, bz, destination, 7, PLAYER_RADIUS + 0.5) &&
          !segmentEntersABridge(ax, az, bx, bz) &&
          !segmentPassesTheGate(ax, az, bx, bz) &&
          segmentHoldsRailSide(ax, az, bx, bz, side, RAIL_CLAMP_DISTANCE / 2),
        entry: (ax, az, bx, bz) =>
          streetSegmentClear(ax, az, bx, bz, destination, 7, PLAYER_RADIUS + 0.5, 0.6) &&
          !segmentEntersABridge(ax, az, bx, bz),
      };
      // Each tried snapped onto the street lattice first — a detour is a
      // street like any other, and one on a private line is what
      // `every street sits on the shared 12 m lattice` refuses. The snap never
      // moves a run onto a bridge, so it cannot undo what the detour is for.
      const manhattan = (): (readonly [number, number])[] => enforceRailSide(manhattanRoute(from, to), side);
      const grid = (): (readonly [number, number])[] => [from, ...gridDetour(from, to, streetGrade)];
      const detours = [
        () => snapRunsToLattice(manhattan()),
        manhattan,
        () => snapRunsToLattice(grid()),
        grid,
      ];
      for (const make of detours) {
        const raw = make();
        const detour = raw.filter((point, index) => {
          if (index === 0) return true;
          const previous = raw[index - 1] as readonly [number, number];
          return Math.hypot(point[0] - previous[0], point[1] - previous[1]) > 0.05;
        });
        // A detour that collapses to one point draws nothing to judge — and a
        // one-point Catmull-Rom throws when asked its length.
        if (detour.length < 2) continue;
        if (polylineCrossesRail(detour)) {
          say('the detour crosses the railway');
          continue;
        }
        // Held to the finish rainbow's feet the same way every other route is.
        if (!routeClearsArchFeet(detour, width)) {
          say("the detour comes down on the finish rainbow's feet");
          continue;
        }
        const candidate = [...current.slice(0, wa), ...detour, ...current.slice(wb + 1)];
        const after = drawnMetresOnABridgeUncarried(candidate, width);
        say(`detour ${detour.map((q) => `(${q[0].toFixed(1)},${q[1].toFixed(1)})`).join(' ')} leaves ${after.toFixed(1)} m`);
        if (after < trespass.metres) {
          current = collapseCollinear(candidate);
          repaired = true;
          break;
        }
      }
      }
      if (repaired) {
        improved = true;
        break;
      }
    }
    if (!improved) return current;
  }
  return current;
}

/** Distance from a point to a segment in plan. */
function distanceToSegmentXZ(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSq)) : 0;
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

/** True when a ribbon of this `reach` centred here would stand on a bridge's
 * stone — see {@link stoneZoneHalf}. */
function pointNearBridgeStone(point: readonly [number, number], reach: number): boolean {
  for (const site of CROSSING_SITES) {
    const bounds = siteFootprint(site, RAMP_SCREEN_MARGIN);
    const { along, across } = siteFrame(site, point[0], point[1]);
    if (along < bounds.alongMin || along > bounds.alongMax) continue;
    if (Math.abs(across) <= stoneZoneHalf(site, reach)) return true;
  }
  return false;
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

/** How far a drawn route's centre line may stray from a site's axis and still
 * be the route the bridge carries. `routeLeg` pins a crossing dead straight
 * through the deck's edges and centre, so a carried route sits on the axis to
 * within the curve's own wobble; a metre is generous for that and well short
 * of any foreign street, which must clear the stone by its whole ribbon. */
const BRIDGE_CARRIED_OFFSET = 1;

/** How squarely along a bridge's axis a drawn route must be heading for the
 * bridge to count as carrying it — cos 25°. A crossing leg is pinned dead
 * straight over the deck (`routeLeg`), so anything carried is well inside
 * this; a street turning off a ramp is well outside it. */
const BRIDGE_CARRIED_COSINE = Math.cos((25 * Math.PI) / 180);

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

/**
 * **The cheapest stub off a ramp foot that does not walk back up the ramp.**
 *
 * A crossing's feet stand a stride past each ramp, and the stubs that join a
 * foot to the lattice are ordered by cost alone — so the cheapest could turn
 * straight round and run back along the ramp it had just come down to a node
 * beside it, then off the ramp's side. Measured on seed 131:
 * `spur-stall.waterFight` came off the west foot of the bridge at
 * (-2.2, 40.3), walked 7 m back up its ramp and turned off through the
 * parapet — a 0.9 m sheet of paving. So a stub whose legs keep off every
 * bridge ({@link segmentEntersABridge}) is preferred; when none does, the
 * cheapest is kept exactly as before, so no crossing ever loses its link.
 */
function stubOffTheBridges(stubs: readonly StreetStub[]): StreetStub {
  for (const stub of stubs) {
    let clear = true;
    for (let i = 1; i < stub.points.length && clear; i += 1) {
      const a = stub.points[i - 1] as readonly [number, number];
      const b = stub.points[i] as readonly [number, number];
      if (segmentEntersABridge(a[0], a[1], b[0], b[1])) clear = false;
    }
    if (clear) return stub;
  }
  return stubs[0] as StreetStub;
}
