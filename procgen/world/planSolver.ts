import { Vector3 } from 'three';
import { DISABLE_LEGIBILITY_SCREEN, STREET_PITCH, bridgesThatWallPathsIn, drawnEdgeOf, plannedPavingGround } from './paths';
import { type PlannedFootprint } from '../../src/world/train/bridgeFootprint';
import { computeCrossings } from '../../src/world/train/crossings';
import { describeStep, longDiagonals, needlessSteps, offLatticeStreetRuns } from '../../src/world/pavingLegibility';
import { expectedBridgeFootprints, planBridgeFootprints } from './train/bridgeSearch';
import { refuseBridgeSiteForPaths } from './train/crossingPlanSolve';
/**
 * **The park plan's search** — the seven coarse builders the backtracking
 * driver runs when a park has no prebuilt file, and the only place they exist
 * (`docs/design/PREBUILT-PARKS.md`). Build-time Node code: `build:parks`, the
 * checks, the tests. The game as delivered cannot import this directory
 * (`check:procgen-boundary`); it hydrates the plan from the park file instead.
 *
 * Moved here from `src/world/parkPlan.ts` verbatim, save that a builder records
 * its decision through `setPlanDecision`/`clearPlanDecision` rather than by
 * writing that module's private state.
 */
import { GroundClaims } from '../../src/boot/groundClaims';
import { ParkSolve, COARSE_ATTEMPT_CAP, type SolveBudget, type SolveStats } from '../boot/parkSolve';
import { NUDGE_LADDER, decisionSeed, isRefusal, refusal, type Advance, type FeatureBuilder, type Nudge, type Refusal } from '../boot/featureBuilder';
import { PARK_RESTART, PARK_SEED, PARK_SEED_ASKED } from '../../src/world/parkManifest';
import { PARK_RESTARTS, type ParkLayout } from '../../src/world/parkLayout';
import { PLAZA } from '../../src/world/paths';
import { PARK_LAYOUT } from '../../src/world/parkLayout';
import { CRUISER_STATION_PLOT_ID } from '../../src/world/coaster/stationPlot';
import { needlessPaths } from './needlessRibbons';
import { pathToNothing } from '../../src/world/pathPurpose';
import { describeStrayJoin, junctionReach, spursOffTheDrawnCentreLine } from '../../src/world/spurJoins';
import { layoutRestartSearch } from './parkLayout';
import { layoutRestartBase } from './parkWarp';
import { cruiserStartSearch, finishCruiserPlanSearch, type CruiserSearchStart } from './coaster/solve';
import { type PlannedCoaster } from '../../src/world/coaster/planned';
import { CruiserMissedTheCastle, cruiserRouteSearch, cruiserStillStands } from './coaster/route';

/** Draws of the cruiser a castle miss is offered — see the cruiser builder's `supply`. */
const CASTLE_MISS_DRAWS = 2;
import { type SolvedRailRoute } from '../../src/world/rail/generate';
import { RailRouteUnsolvable } from './rail/generate';
import { TRACK_CLEARANCE, TrainRoute } from '../../src/world/train/route';
import { archFeet } from '../../src/world/railRace/arch';
import { TrainRouteUnsolvable, trainRouteSearch } from './train/route';
import { planStations } from './train/stations';
import { finishSlideSearch, slideRouteSearch, type FoundChute, type SlideRefusal } from './slide/solve';
import { type PlannedSlide } from '../../src/world/slide/planned';
import { crossingSitesSearch, refusedBridgeSiteCount } from './train/crossingPlanSolve';
import { type SolvedCrossingSites } from '../../src/world/train/crossingSite';
import { resetPathsState, type PathEdge, type PathGraph } from '../../src/world/paths';
import { DEBUG_WAY_ROUND, doormatNoPathReaches, NOTHING_TOLD, pathGraphSearch, resetPathSearchCaches, type PathsTold } from './paths';
import { resetPlanCaches } from '../../src/boot/planCaches';
import { screenDrawnPathsForOffSiteCrossings } from './train/crossingScreen';
import { distanceToDrawnPaving, drawnSamplesFor, routeCurve } from '../../src/world/pathGraph';
import { longestRunWithoutASupportSpot } from './coaster/pylons';
import { CRUISER_MAX_UNSUPPORTED_SPAN } from '../../src/world/coaster/pylons';
import { describeDetour, disproportionateDetours, drawnPathPolyline, sideOfRailway, straightLinePassesRide } from '../../src/world/pathDetour';
import { entranceRoadClaims, ROAD_FEATURE } from '../../src/world/entrance/roadCorridor';
import { Rng } from '../../src/core/mathUtils';
import { PARK_BOUNDARY } from '../../src/world/boundary';
import { BOUNDARY_WALL_COLLISION_HALF } from '../../src/world/Garden';
import { FENCE_HALF_THICKNESS, FENCE_OFFSET, PLATFORM_LENGTH, STATION_GAP } from '../../src/world/train/clearance';
import { distanceToRailCorridor, nearestRailDistanceAlong } from '../../src/world/train/plan';
import { DOORMAT_LEAD, PLAYER_RADIUS, WALKABLE_GAP, PATH_KERB_OVERHANG } from '../../src/core/constants';
import type { PathSample } from '../../src/world/pathGraph';
import { NAV_CELL } from '../../src/world/NavGrid';
import { ARCH_STATIONS, PLATFORM_BAR_MARGIN, planRailRaceAt, platformAmongBars, racePictureHolds } from './railRace/plan';
import { barSlotWithNoSupportRoom } from './railRace/trestleSearch';

/**
 * **Test seams** — a test replaces one of these to inject a fault into a
 * builder without editing its source (`test/parkSolveBounded.test.ts`). Unset
 * in every real build. `var` for the reason `state` is: a solve can be forced
 * while this module is still mid-evaluation.
 */
export interface ParkPlanSeams {
  barSlotWithNoSupportRoom?: typeof barSlotWithNoSupportRoom;
  /** Tighter driver bounds, so a test reaches the end of a budget in seconds. */
  budget?: Partial<SolveBudget>;
  /** The builders to drive, given the real ones: a test replays the decisions it is not about. */
  builders?: (real: readonly FeatureBuilder[]) => readonly FeatureBuilder[];
}
/* eslint-disable-next-line no-var */
export var parkPlanSeams: ParkPlanSeams | undefined;
/** Install (or, with `undefined`, remove) the test seams. */
export function setParkPlanSeams(seams: ParkPlanSeams | undefined): void {
  parkPlanSeams = seams;
}
import { RAIL_RACE_PLAN, railRacePlanFrom } from '../../src/world/railRace/plan';
import { HAZARD_LAYOUT } from '../../src/world/railRace/simulate';
import { drawnQuadInRailCorridor, drawnSampleUnderASolid } from './paths';
import type { RailRaceDecision } from '../../src/world/railRace/plan';
import { CLOSING_RUN, DuckBarRefusal, OPENING_RUN } from '../../src/world/railRace/hazards';
import { railRaceStationPier, railRaceStationSitePier } from '../../src/world/railRace/station';
import { planRaceBars } from '../../src/world/railRace/simulate';
import { clearPlanDecision, decidedSoFar, parkPlanOrder, planPart, setLayout, setPathGraph, setPlanDecision, shapeGroundToTry, type TrainDecision } from '../../src/world/parkPlan';
import { LAWN_GRADE_MOST, PATH_GRADE_MOST, RAIL_GRADE_MOST, HILLS_TOO_STEEP, steepestAlong, steepestGround, type SteepPlace } from '../../src/world/gentleGround';
import { HILL_HEIGHT, HILL_WIDTH, padAcrossTwoLevels } from '../../src/world/hills';
import { roughPlaces } from '../../src/world/coaster/comfort';
import { cruiserTooLow } from '../../src/world/coaster/route';
import type { PlanSolverRun } from '../../src/world/prebuilt/solverPort';
import { type ParkFile } from '../../src/world/prebuilt/parkFile';
import { encodeParkFile } from './parkFileWriter';
import type { WorldDecisions } from '../../src/world/worldPhase';
import { RAIL_RACE_STATION_PLOT_ID } from '../../src/world/railRace/stationPlot';


/**
 * A feature that is one solve: one increment, placed or refused. `solve` runs
 * at the given attempt; `set`/`clear` hold the decision in `parkPlan.ts`'s state.
 */
function coarse<T>(spec: {
  readonly name: string;
  readonly deps: readonly string[];
  /** Attempts on offer; a function when what is on offer depends on what has been refused (the crossings). */
  readonly supply?: number | (() => number);
  /** Small moves on offer for this refusal (the driver's nudge rung); none if absent. */
  nudges?(cause: Refusal): number;
  solve(attempt: number, nudge?: Nudge): Generator<number, T | Refusal, void>;
  set(value: T): void;
  clear(): void;
  claims?(value: T): Advance & object;
}): FeatureBuilder {
  let placed = false;
  const nudges = spec.nudges;
  return {
    name: spec.name,
    deps: spec.deps,
    ...(nudges ? { nudges: (cause: Refusal) => nudges(cause) } : {}),
    *advance(attempt, nudge) {
      if (placed) return 'done';
      const outcome = yield* spec.solve(attempt, nudge);
      if (typeof outcome === 'object' && outcome !== null && (outcome as Refusal).refused === true) {
        return outcome as Refusal;
      }
      spec.set(outcome as T);
      placed = true;
      const increment = spec.claims ? spec.claims(outcome as T) : { claims: [] };
      return { ...increment, label: `attempt=${attempt}${nudge ? ` nudge=${nudge.step}` : ''}` };
    },
    back() {
      placed = false;
      spec.clear();
    },
    supply: () => (typeof spec.supply === 'function' ? spec.supply() : (spec.supply ?? COARSE_ATTEMPT_CAP)),
    reset() {
      placed = false;
      spec.clear();
    },
  };
}

/**
 * A solver's own message, minus anything that is not a function of the seed:
 * `RailRouteUnsolvable` reports its elapsed milliseconds, and the trace is
 * hashed into the park digest, so a timing in a refusal reason would make the
 * same park hash differently on every run.
 */
function timeless(message: string): string {
  return (message.split('\n')[0] ?? '').replace(/,? in \d+(\.\d+)? ?ms\b/g, '');
}

function seedFor(feature: string, attempt: number, base: number): number {
  return attempt === 0 ? base : (base ^ decisionSeed(PARK_SEED, feature, 'solve', attempt)) >>> 0;
}

/**
 * The builders, made on first drive — **never at module scope**. `parkLayout.ts`
 * imports this module for `planPart`, so this module is evaluated in the
 * middle of `parkLayout.ts`'s own evaluation, when its exports are still in
 * their temporal dead zone; anything read from a solver module here at import
 * time would throw. The build order is fixed, and it is also the
 * accommodation precedence (earlier needs the space more).
 */
// The two keep distances are computed inside `pinchedSample`, not here:
// `Garden.ts` (the wall half's owner) is mid-import when this module
// evaluates — the pathGraph → paths → parkPlan → Garden cycle — so a
// module-scope read of it is a TDZ crash on every seed (measured).
/** A child's lane needs this much from the boundary's collision face. */
const wallKeep = (): number => BOUNDARY_WALL_COLLISION_HALF + PLAYER_RADIUS;
/** ...and this much from the rail centreline: the fence stands `FENCE_OFFSET` off it. */
const fenceKeep = (): number => FENCE_OFFSET + FENCE_HALF_THICKNESS + PLAYER_RADIUS;
/**
 * Along the rail, a crossing's fence gap reaches at most this far either side
 * of its site (`computeCrossings`' cap on `halfGap`); within it there is no
 * fence for a lane to be pinched against, so the rail rule is waived there and
 * only the wall rule stands. Measured along the RAIL, not from the site's
 * centre: seeds 11 and 131 approach their bridges obliquely, and a radial
 * waiver read the approach beside the open gap as a pinch and re-rolled parks
 * that passed every invariant.
 */
const FENCE_GAP_REACH = 14;
/**
 * The lane must be a band wider than the child by one NavGrid cell, or the
 * children's own grid (`NavGrid.ts`, `NAV_CELL`) can miss it: seed 7's gate
 * approach had a 0.5 m clear band between the boundary wall and the railway's
 * fence — a child fits, no lattice column did, and the whole park was
 * unreachable from the entrance (measured: `route.unreachable` 17).
 */
const laneSlack = (): number => NAV_CELL;
/**
 * How far beyond the ribbon's edge a lane may lie — she may walk the lawn
 * beside a path, and the children's grid routes over lawn too. A metre was
 * too little: seed 131 reported a sample "pinched" whose passing band sat at
 * the very edge of the window, 3.15 m from the rail with the wall 43 m off.
 */
const LANE_OVERHANG = 3;

/**
 * The first drawn sample with no walkable lane across it — no point across the
 * ribbon (plus a metre of lawn each side) clear of both the boundary wall and
 * the railway's fence. Null when every sample has one.
 */
function pinchedSample(
  drawn: readonly PathSample[],
  sites: readonly { readonly railDistance: number }[],
  stations: readonly { readonly distance: number }[],
  loopLength: number,
): { sample: PathSample; wall: number; fence: number } | null {
  const WALL_KEEP = wallKeep();
  const FENCE_KEEP = fenceKeep();
  const LANE_SLACK = laneSlack();
  for (let i = 0; i < drawn.length; i += 1) {
    const sample = drawn[i] as PathSample;
    const before = drawn[i - 1];
    const after = drawn[i + 1];
    const a = before && before.run === sample.run ? before : sample;
    const b = after && after.run === sample.run ? after : sample;
    let dx = b.x - a.x;
    let dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (length < 1e-6) continue;
    dx /= length;
    dz /= length;
    const along = nearestRailDistanceAlong(sample.x, sample.z);
    const alongApart = (at: number): number => {
      const apart = Math.abs(along - at);
      return Math.min(apart, loopLength - apart);
    };
    // No fence to be pinched against within a crossing's gap — nor beside a
    // station, where the platform spur runs along the rail by design (seeds
    // 5 and 131 paid seven and eight re-rolls for their platform spurs).
    const nearSite =
      sites.some((site) => alongApart(site.railDistance) <= FENCE_GAP_REACH) ||
      stations.some((station) => alongApart(station.distance) <= PLATFORM_LENGTH / 2 + STATION_GAP);
    const span = sample.halfWidth + LANE_OVERHANG;
    // A lane is a BAND of passing offsets at least one NavGrid cell wide —
    // the slack is asked for once, across the band, not once per side.
    let lane = false;
    let bestWall = -Infinity;
    let bestFence = -Infinity;
    let bandStart: number | null = null;
    const STEP = 0.25;
    for (let o = -span; o <= span + 1e-9; o += STEP) {
      const x = sample.x - dz * o;
      const z = sample.z + dx * o;
      const wall = PARK_BOUNDARY.distanceToEdge(x, z);
      const fence = nearSite ? Infinity : distanceToRailCorridor(x, z);
      // Report the point that came nearest to having a lane.
      if (Math.min(wall - WALL_KEEP, fence - FENCE_KEEP) > Math.min(bestWall - WALL_KEEP, bestFence - FENCE_KEEP)) {
        bestWall = wall;
        bestFence = fence;
      }
      const passes = wall >= WALL_KEEP && fence >= FENCE_KEEP;
      if (passes) {
        bandStart ??= o;
        if (o - bandStart + 1e-9 >= LANE_SLACK) {
          lane = true;
          break;
        }
      } else {
        bandStart = null;
      }
    }
    if (!lane) return { sample, wall: bestWall, fence: bestFence };
  }
  return null;
}

/**
 * The cruiser finish's yields, for the boot's piece counts: the **structural
 * seams** are the yields that carry zero (a fixed property of
 * `coasterProfileSearch`), which are all of them.
 */
var cruiserFinishSeams = 0;
var cruiserFinishPieces = 0;
function* countingSeams<T>(steps: Generator<number, T, void>): Generator<number, T, void> {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
    cruiserFinishPieces += 1;
    if (step.value === 0) cruiserFinishSeams += 1;
    yield step.value;
  }
}
export function parkPlanCruiserFinishSeams(): number {
  return cruiserFinishSeams;
}
export function parkPlanCruiserFinishPieces(): number {
  return cruiserFinishPieces;
}

/**
 * **A path refusal the train's re-draw did not change is not the train's.**
 *
 * The pinch, off-site-crossing and legibility screens name the train because
 * the loop *can* cause them. Whether it did is measurable after the fact: the
 * driver re-draws the train, the paths are routed again, and if the screen
 * refuses with the **same reason, character for character** — the same run,
 * at the same coordinates to 0.1 m, by the same margins — under a loop that is
 * a different loop, then that refusal does not depend on the loop, and every
 * further re-draw buys a full loop search and a full path graph to be told it
 * again. Measured (fix/sb-trainsearch3): seed 7's first layout drew six trains
 * against `spur-dodgems runs east-west for 32.5 m on z = 33.22, 5.59 m off
 * the street lattice` and `drawn run 1 is pinched shut at (0.0, 54.0)` —
 * three loops each, identical text — before the layout was re-drawn and solved
 * first time; seed 15's third layout the same with one diagonal, three times.
 * In every sweep run on this line since the crossing replays were removed, no
 * layout on which a train-naming refusal repeated under a different loop went
 * on to a finished park.
 *
 * So the second time a reason is seen under a different loop, the refusal
 * names the layout alone. Reset whenever the layout changes; keyed on the
 * loop's own shape (length and two points), not its attempt number.
 */
// `var` and lazily made, for the reason `state` is: a solve can be forced
// while this module is still mid-evaluation.
/* eslint-disable-next-line no-var */
var pathRefusalsMap: Map<string, string> | undefined;
function pathRefusals(): Map<string, string> {
  return (pathRefusalsMap ??= new Map());
}
function trainKey(train: TrainDecision): string {
  const a = train.route.pointAt(0).clone();
  const b = train.route.pointAt(train.route.length / 3);
  return `${train.route.length}:${a.x},${a.z}:${b.x},${b.z}`;
}
function unlessTrainInnocent(
  reason: string,
  train: TrainDecision,
  consumed: readonly string[],
): readonly string[] {
  const key = trainKey(train);
  const seenUnder = pathRefusals().get(reason);
  if (seenUnder !== undefined && seenUnder !== key) return ['layout'];
  if (seenUnder === undefined) pathRefusals().set(reason, key);
  return consumed;
}

/**
 * **The layout takes the ladder's metre-scale rings, not its centimetres** —
 * nudge `n` is `NUDGE_LADDER[LAYOUT_NUDGE_FROM + n - 1]`: the 0.5 m and 1 m
 * rings, sixteen moves. A plot is ten to thirty metres across; a centimetre of
 * it changes nothing the cruiser's loop, the arch's slots or a drawn run can
 * see, and every layout nudge re-solves all that stands on the layout (the
 * cruiser's search alone is 2-46 s), so the small rings would spend the
 * solve's piece budget asking the same question again.
 */
const LAYOUT_NUDGE_FROM = NUDGE_LADDER.findIndex((step) => step.distance >= 0.5);

/** Where a plot of the layout stands, as a refusal's `at` — none if the layout has no such plot. */
function plotAt(id: string): { at?: { readonly x: number; readonly z: number } } {
  const entry = planPart('layout').entries.get(id);
  return entry ? { at: { x: entry.x, z: entry.z } } : {};
}

/** The plot of `layout` whose centre is nearest `at` — the one a nudge moves. */
function nearestPlot(layout: ParkLayout, at: { readonly x: number; readonly z: number }): string | null {
  let best: string | null = null;
  let bestDistance = Infinity;
  for (const [id, entry] of layout.entries) {
    if (id === 'fountain') continue;
    const d = Math.hypot(entry.x - at.x, entry.z - at.z);
    if (d < bestDistance) {
      bestDistance = d;
      best = id;
    }
  }
  return best;
}

function builders(): readonly FeatureBuilder[] {
  // The layout last set, kept through the unwind that clears it: a nudge
  // names a plot of the layout that was refused, and moves that plot.
  let lastLayout: ParkLayout | null = null;
  const layoutBuilder = coarse<ParkLayout>({
    name: 'layout',
    deps: [],
    supply: PARK_RESTARTS,
    // **Nudge first** (Jim, 10 Dec 2026: *"reposition one building etc and try
    // again"*, *"small adjustments can fix it as it goes"*). A refusal that
    // says where it was refused — paving under a booth, the rail race's arch —
    // moves the plot nearest that place by {@link LAYOUT_NUDGE_FROM}'s rings
    // before the layout is redrawn.
    nudges: (cause) => (cause.at && lastLayout ? NUDGE_LADDER.length - LAYOUT_NUDGE_FROM : 0),
    *solve(attempt, nudge) {
      const restart = layoutRestartBase() + attempt;
      const plot = nudge?.cause.at && lastLayout ? nearestPlot(lastLayout, nudge.cause.at) : null;
      const move = nudge ? NUDGE_LADDER[LAYOUT_NUDGE_FROM + nudge.step - 1] : undefined;
      const outcome = yield* layoutRestartSearch(
        restart,
        move && plot ? { entry: plot, dx: move.dx, dz: move.dz } : undefined,
      );
      if (outcome.kind !== 'layout') return refusal(`layout restart ${restart}: ${outcome.reason}`);
      // Every candidate was judged on the bare hills. Now all of them have
      // their level ground: is there a cliff between two, and does the Rail
      // Race's platform still meet its track?
      yield 0;
      const { layout } = outcome;
      shapeGroundToTry({ layout });
      const why = tooSteep([])?.toString() ?? raceTrackMissesItsStation(layout);
      shapeGroundToTry();
      return why ? refusal(`layout: ${why}`) : layout;
    },
    set(layout) {
      pathRefusals().clear();
      lastLayout = layout;
      setLayout(layout);
    },
    clear() {
      clearPlanDecision('layout');
      pathRefusals().clear();
    },
  });

  // Whether the cruiser's most recent search closed loops that all missed the
  // castle — read by its `supply` (below) at the moment the driver decides
  // whether to retry.
  let cruiserMissedTheCastle = false;
  // **What was last built of each ride, kept through an unwind.** Where a plot
  // was moved and nothing else, the ride is first asked whether it still
  // stands (`rail/generate.ts`'s `stillStands`) before it is searched for.
  let lastCruiser: SolvedRailRoute | null = null;
  let lastLoop: SolvedRailRoute | null = null;
  let lastChute: FoundChute | null = null;
  const cruiserBuilder = coarse<PlannedCoaster>({
    name: 'cruiser',
    deps: ['layout'],
    // **A castle miss gets one re-draw, not five.** A re-draw of the cruiser
    // changes only the ORDER of its start poses (`stationPoseSearch` shuffles
    // with the retry stream; the set of poses, both briefs and their seeds
    // are functions of the layout alone), and each draw searches every pose
    // twice over — 2 x 308 on seed 5 — before it can say it missed. Where the
    // miss is the layout's (seed 5's second layout draw stands the
    // castle 24.9 m from the boundary with its window axis pointing at it:
    // measured, only near-straight passages along that axis clear the walls,
    // and the far side leaves 21.5 m to turn in), all six draws missed and
    // were 2/3 of the canonical park's whole cruiser cost. Over the sixteen
    // supported seeds ten castle-miss runs were recorded: six missed all six
    // draws, three passed at the first re-draw, one at the fifth. One re-draw
    // keeps the three; the castle rule itself is untouched — a missed castle
    // is still refused, it just names the layout sooner.
    supply: () => (cruiserMissedTheCastle ? CASTLE_MISS_DRAWS : COARSE_ATTEMPT_CAP),
    *solve(attempt) {
      cruiserMissedTheCastle = false;
      const rng = attempt === 0 ? undefined : new Rng(seedFor('cruiser', attempt, 0));
      const start: CruiserSearchStart = yield* cruiserStartSearch(rng);
      let route: SolvedRailRoute;
      try {
        const kept = attempt === 0 && lastCruiser ? yield* cruiserStillStands(start.briefs, lastCruiser) : null;
        route = kept ?? (yield* cruiserRouteSearch(start.briefs));
        lastCruiser = route;
      } catch (error) {
        if (!(error instanceof RailRouteUnsolvable)) throw error;
        cruiserMissedTheCastle = error instanceof CruiserMissedTheCastle;
        // **No `at`, so no nudge: a new layout answers this, a moved plot
        // rarely does.** Moving the booth half a metre never brought a loop to
        // the castle (seed 3 restart 3: sixteen booth nudges, every one a miss
        // again). Moving the plot nearest where the loop came closest (10 Dec
        // 2026, four 1 m moves per refusal) answered this refusal and the
        // railway's lost crossing below 17 times in 86 nudges — seed 4
        // restarts 0-7 and the fifteen accepted parks' shipped restarts —
        // where a redrawn layout answered them 25 times in 37, at the same
        // cost (each is one more cruiser search), and three of the fifteen
        // shipped restarts that solve stopped solving. The message still says
        // where the loop came nearest (`coaster/route.ts`); on seed 4 the misses
        // sit 40-70 m out, which is why no one plot is the answer.
        return refusal(`sky cruiser: ${timeless(error.message)}`, { consumed: ['layout'] });
      }
      let planned: PlannedCoaster;
      try {
        planned = yield* countingSeams(finishCruiserPlanSearch(route, start.rng));
      } catch (error) {
        if (!(error instanceof RailRouteUnsolvable)) throw error;
        return refusal(`sky cruiser: ${timeless(error.message)}`, { consumed: ['layout'] });
      }
      // And the ride itself is gentle, on the track as drawn (`coaster/comfort.ts`).
      const rough = roughPlaces(planned.route);
      if (rough.length > 0) return refusal(`sky cruiser: ${rough.join('; ')}`, { consumed: ['layout'] });
      // The search asked the plan; this asks the curve riders fly. Both are
      // `spanInsideCastle` (coaster/route.ts) — `crossesTheCastle` on the plan,
      // `CoasterRoute.castleSpan` on the built curve, which is the very field
      // `skyCruiserAlwaysFliesThroughTheCastle` reads — so a loop that missed
      // is refused here, before anything is built on it, never shipped.
      if (planned.route.castleSpan === null) {
        return refusal('sky cruiser: the built loop never enters the castle', { consumed: ['layout'] });
      }
      return planned;
    },
    set(cruiser) {
      setPlanDecision('cruiser', cruiser);
    },
    clear() {
      clearPlanDecision('cruiser');
    },
  });

  /**
   * **No climb a train cannot take, and no cliff beside its bed**
   * (`gentleGround.ts`): asked of the ground with this loop graded into it. The
   * plots' levels are settled already, so where the loop would have to climb
   * from one to another too fast it is the loop that is wrong. Nor may its bank
   * lift the Rail Race's track off its platform.
   */
  const climbsOrLifts = (solved: SolvedRailRoute): string | null => {
    const route = new TrainRoute(solved);
    shapeGroundToTry({ train: { route, stations: planStations(route) } });
    const torn = padAcrossTwoLevels();
    const why = (torn && `${torn.late} would stand across two levels, ${torn.by.toFixed(2)} m off ${torn.early}`) ?? tooSteep([{ what: 'the railway', name: 'the loop', most: RAIL_GRADE_MOST, ...steepestAlong(route.flatLine()) }])?.toString() ?? raceTrackMissesItsStation(PARK_LAYOUT);
    shapeGroundToTry();
    return why ?? shutsADoorIn({ route, stations: planStations(route) });
  };
  /** Which door this loop, with the bridges it has room for, leaves no way to. */
  const shutsADoorIn = (train: TrainDecision): string | null => {
    setPlanDecision('train', train);
    resetPlanCaches();
    try {
      const sites = crossingSitesSearch(0);
      let step = sites.next();
      while (!step.done) step = sites.next();
      setPlanDecision('crossings', step.value);
      const door = doormatNoPathReaches();
      return door && `no path could be led to ${door} from the middle of the park`;
    } catch (error) {
      if (!(error instanceof Error) || !/NO bridge site/.test(error.message)) throw error;
      return 'it leaves no room for a bridge anywhere';
    } finally {
      clearPlanDecision('crossings');
      clearPlanDecision('train');
      resetPlanCaches();
    }
  };
  const trainBuilder = coarse<TrainDecision>({
    name: 'train',
    deps: ['layout', 'cruiser'],
    *solve(attempt) {
      let solvedRoute: SolvedRailRoute;
      try {
        solvedRoute = yield* trainRouteSearch(attempt === 0 ? 0 : decisionSeed(PARK_SEED, 'train', 'solve', attempt), climbsOrLifts, attempt === 0 ? lastLoop : null);
        lastLoop = solvedRoute;
      } catch (error) {
        if (!(error instanceof RailRouteUnsolvable)) throw error;
        // **The layout, not the cruiser.** The train reads the cruiser only
        // through its low corridor beside the station and its dismount point
        // (`trainObstacles`), and both stand where the layout put the
        // cruiser's booth: a cruiser re-draw re-orders the same start poses
        // around the same booth (`stationPoseSearch`), so it moves the
        // corridor little. Measured over every sweep of the sixteen supported
        // seeds this branch's line has run (six sweeps, fix/sb-trainsearch3):
        // seven distinct layouts had a cruiser draw whose six train searches
        // all failed, and none of the further train searches bought on its
        // re-drawn cruisers led to a finished park on that layout;
        // and no accepted park in any sweep used a cruiser re-draw for its
        // train. Named as well, the cruiser was re-drawn five times per such
        // layout — 30 more exhaustive loop searches, most of seed 9's train
        // cost. The cruiser does take part (its obstacles reject samples
        // nothing else rejects — counted in the reason below), but re-drawing
        // it is not a different enough decision to be worth naming.
        const cruiserOnly = error instanceof TrainRouteUnsolvable ? `; ${error.cruiserRejections} cruiser-only rejections` : '';
        // No `at` for a lost crossing either, for the reason measured at the
        // cruiser's castle miss above. The message names the clause that
        // failed and where (`train/route.ts`'s `crossingMiss`): on seed 4 it
        // was the gate clause 22 times in 36 — the loop passing the fixed
        // gate, which no plot move can answer.
        return refusal(`railway loop: ${timeless(error.message)}${cruiserOnly}`, { consumed: ['layout'] });
      }
      const route = new TrainRoute(solvedRoute);
      return { route, stations: planStations(route) };
    },
    set(train) {
      setPlanDecision('train', train);
    },
    clear() {
      clearPlanDecision('train');
    },
  });

  /**
   * **Where the Rail Race's arch stands, so that its duck bars can — refused
   * here, where the ring is decided, never thrown from the world phase.**
   *
   * The bar layout is a pure function of the two planned rings
   * (`railRace/simulate.ts`'s `planRaceBars`: the slots where a bar would hang
   * in another lane's track, and the slots where a flat-out rider would meet it
   * at the speed floor). Which slots those are turns on where the arch puts the
   * bar window against the lanes' undulation — the walk-past ring refuses
   * 13-26 of 49 slots a lane, the window holds 42 for 40 bars, and a slide of
   * the arch by a few metres moves the refusals across it (seed 5 restart 0:
   * 75 of 121 stations fit, the arch's own station does not, 5.25 m along
   * does). It used to be found by `new RailRace` in the world phase, as a
   * `DuckBarRefusal` thrown out of the whole build, and the root loop paid a
   * full park to start again.
   *
   * So the arch station is this builder's decision: attempt `n` is the `n`-th
   * clear station (`route.ts`'s `archStation`; attempt 0 is the arch as it
   * always stood, so a park whose bars fit is unchanged), refused when the bars
   * do not fit there and retried at the next. When the ring has no clear
   * station left, it refuses naming the decisions that placed the ring and its
   * arch's candidates (`archDecidedBy`: the layout always — its boundary and
   * booth; the cruiser or the railway only when their keep-offs pushed the
   * arch), and the driver re-chooses the most recent of them.
   */
  let archStationsOnOffer = ARCH_STATIONS;
  const railRaceBarsBuilder = coarse<RailRaceDecision>({
    name: 'railRaceBars',
    deps: ['layout', 'cruiser', 'train'],
    supply: () => archStationsOnOffer,
    *solve(attempt) {
      const plan = planRailRaceAt(attempt);
      if ('unplaceable' in plan) {
        // Nothing a later station can answer: unwind now, to what decided it.
        if (!plan.anotherStationMayHelp) archStationsOnOffer = attempt + 1;
        return refusal(plan.unplaceable, { consumed: plan.decidedBy });
      }
      // **The finish rainbow's feet keep off the railway** — asked here, where
      // the arch's station is chosen, with `finishRainbowStandsOnTheGround`'s
      // own measure: each foot's centre (`archFeet`, the one owner of where a
      // foot comes down, on both rings) against the rail corridor
      // (`distanceToRailCorridor`), needing `TRACK_CLEARANCE`. The station
      // search keeps the feet off plots, the doormat, the exit and the cruiser,
      // but never knew the railway: 0.82 m from it on seed 11 restart 0, a
      // whole park restarted at the end for a rainbow the next station would
      // have stood clear of. Refused, the builder takes the next clear station
      // (attempt n is the n-th), moving the arch along its ring; when the ring
      // has none left, the railway is among what is re-chosen.
      for (const ring of [plan.walkPastRing, plan.raceRing]) {
        for (const foot of archFeet(ring)) {
          const gap = distanceToRailCorridor(foot.x, foot.z);
          if (gap < TRACK_CLEARANCE) {
            return refusal(
              `rail race: a finish rainbow foot at (${foot.x.toFixed(1)}, ${foot.z.toFixed(1)}) comes down ` +
                `${gap.toFixed(2)} m from the railway corridor (needs ${TRACK_CLEARANCE} m) with the arch at ` +
                `${ring.startDistance.toFixed(2)} m (station ${attempt})`,
              { consumed: [...new Set([...ring.archDecidedBy, 'train'])] },
            );
          }
        }
      }
      // **The station's platform meets the track** (`station.ts`'s
      // `railRaceStationPier`, the one owner): refused where the walk-past
      // ring's innermost track is too near, too far, too high or too low for
      // the drawn platform to be fitted to — the station's plot is what moves.
      const pier = railRaceStationPier(plan.walkPastRing);
      if (pier.refusal !== null) {
        return refusal(`rail race: ${pier.refusal}`, { consumed: ['layout'], ...plotAt(RAIL_RACE_STATION_PLOT_ID) });
      }
      // …and it stands where no duck bar can: in the clear run either side of
      // the arch (`hazards.ts`'s OPENING_RUN after it, CLOSING_RUN before), a
      // bar's posts and the platform's end being otherwise free to meet over
      // the innermost lane. The arch is what moves: the next clear station.
      {
        const ring = plan.walkPastRing;
        const after = ring.wrap(pier.ringDistance - ring.startDistance);
        const margin = PLATFORM_BAR_MARGIN;
        if (platformAmongBars(after)) {
          return refusal(
            `rail race: the station's platform meets the track ${after.toFixed(1)} m past the arch at ` +
              `${ring.startDistance.toFixed(2)} m (station ${attempt}), among the duck bars ` +
              `(clear only within ${(OPENING_RUN - margin).toFixed(1)} m after it or ${(CLOSING_RUN - margin).toFixed(1)} m before it)`,
            { consumed: ring.archDecidedBy, ...plotAt(RAIL_RACE_STATION_PLOT_ID) },
          );
        }
      }
      try {
        return { archChoice: attempt, plan, bars: planRaceBars(plan) };
      } catch (error) {
        if (!(error instanceof DuckBarRefusal)) throw error;
        const ring = plan.raceRing;
        return refusal(
          `rail race: no lane rotation leaves every duck bar a legal slot on the ${ring.length.toFixed(1)} m ` +
            `ring with the arch at ${ring.startDistance.toFixed(2)} m (station ${attempt})`,
          { consumed: ring.archDecidedBy, ...plotAt(RAIL_RACE_STATION_PLOT_ID) },
        );
      }
    },
    set(decision) {
      setPlanDecision('railRaceBars', decision);
    },
    clear() {
      clearPlanDecision('railRaceBars');
      archStationsOnOffer = ARCH_STATIONS;
    },
  });

  /**
   * **The slide's searches, kept for as long as what they read stands.**
   *
   * The chute's search reads the layout and the Sky Cruiser alone
   * (`slideRouteSearch`); only its finish reads the railway, to keep the exit
   * off the rail corridor. Yet the slide comes after the train in the build
   * order, so every railway re-draw — and every unwind that reaches it from the
   * crossings or the paths — backs the slide out and asks it again, and it ran
   * the identical search to the identical answer. Measured on seed 11 restart
   * 4 (fix/sb-slidecost): of 11 slide searches, 2 were repeats under an
   * unchanged layout and cruiser (89,182 and 145,830 pieces, the same counts
   * as the searches they repeated). Cheap there; on a layout whose slide is
   * the expensive one, each train re-draw would have paid it again.
   *
   * So the answer per attempt is kept, keyed on the very layout and cruiser
   * objects it was searched under — a re-drawn cruiser or layout is a new
   * object and empties the memo, so nothing is ever answered from a decision
   * that is gone — and only the finish (a few milliseconds, the exit read
   * against the railway as it now stands) runs again. Every decision is the
   * one the search would have made: the search draws only its own seeded
   * stream, so the same inputs and attempt give the same route or refusal.
   */
  let slideSearchedUnder: { readonly layout: ParkLayout; readonly cruiser: PlannedCoaster } | null = null;
  const slideSearched = new Map<number, FoundChute | SlideRefusal>();
  // Attempts on offer while the slide's search has not run out of pieces.
  let slideAttemptsOnOffer = COARSE_ATTEMPT_CAP;
  const slideBuilder = coarse<PlannedSlide>({
    name: 'slide',
    deps: ['layout', 'cruiser', 'train'],
    // **A slide that ran out of pieces is not re-salted.** A retry changes only
    // the search's random stream; the doors, the pit mouths, the cruiser's air
    // and the ladder are the same, so a search that spent `SLIDE_PIECE_BUDGET`
    // on them is told the same thing again. Measured on seed 11 restart 4's
    // fourth layout (fix/sb-slidecost): all five re-salted searches spent the
    // whole budget too, each at the same decision (the 62 m target from the
    // door at 9.5 m) — 80 M pieces, ~190 s — and the cruiser re-draw the
    // driver then reached placed the slide in 18,978 pieces. So a budget
    // refusal names the cruiser at once (`consumed` below), which is the
    // driver's next rung once no retry is on offer.
    supply: () => slideAttemptsOnOffer,
    *solve(attempt) {
      const layout = planPart('layout');
      const cruiser = planPart('cruiser');
      if (slideSearchedUnder?.layout !== layout || slideSearchedUnder.cruiser !== cruiser) {
        slideSearched.clear();
        slideSearchedUnder = { layout, cruiser };
      }
      let found = slideSearched.get(attempt);
      if (found === undefined) {
        found = yield* slideRouteSearch(attempt === 0 ? 0 : decisionSeed(PARK_SEED, 'slide', 'solve', attempt), attempt === 0 ? lastChute : null);
        if ('route' in found) lastChute = found;
        slideSearched.set(attempt, found);
      }
      const outcome = 'refused' in found ? found : yield* finishSlideSearch(found.route);
      if ('refused' in outcome) {
        if (outcome.budgetSpent) slideAttemptsOnOffer = attempt + 1;
        return refusal(`ginormous slide: ${outcome.blocker}`, { consumed: ['cruiser', 'layout'] });
      }
      return outcome;
    },
    set(slide) {
      setPlanDecision('slide', slide);
    },
    clear() {
      clearPlanDecision('slide');
      slideAttemptsOnOffer = COARSE_ATTEMPT_CAP;
    },
  });

  const crossingsBuilder = coarse<SolvedCrossingSites>({
    name: 'crossings',
    deps: ['train'],
    // One draw per bridge site the paths may refuse (`refuseBridgeSiteForPaths`),
    // beyond the first, up to four — and **only** per site actually refused.
    // Attempt n plans without the first n refused sites and is otherwise the
    // same pure function of the loop, so an attempt with no new ban behind it
    // is attempt n-1 again, byte for byte. It was offered anyway: seed 6
    // restart 5 re-drew identical sites three times per off-site-crossing
    // refusal (seed 1 likewise, seed 3 fifteen times), re-routing every path
    // to be refused the same way, before the unwind reached the decision that
    // could change something.
    supply: () => Math.min(4, 1 + refusedBridgeSiteCount()),
    *solve(attempt) {
      try {
        return yield* crossingSitesSearch(attempt);
      } catch (error) {
        if (!(error instanceof Error) || !/NO bridge site/.test(error.message)) throw error;
        return refusal('crossing plan: the railway loop proves no bridge site anywhere', { consumed: ['train'] });
      }
    },
    set(crossings) {
      setPlanDecision('crossings', crossings);
    },
    clear() {
      clearPlanDecision('crossings');
    },
  });

  /** Lays the paths once, as `told`, and asks everything of them; with the graph as laid, for {@link toldBy}. */
  function* layPaths(told: PathsTold): Generator<number, { readonly paths: PathGraph | Refusal; readonly graph: PathGraph }, void> {
    resetPathsState();
    resetPathSearchCaches();
    const searched = yield* pathGraphSearch(told);
    return { paths: yield* screenPaths(searched), graph: searched };
  }

  function* screenPaths(searched: PathGraph): Generator<number, PathGraph | Refusal, void> {
    // The drawn paths must cross the railway only at proven sites. Asked here,
    // at the point of decision, of the CURVES as they will be drawn
    // (`crossingPredicate.ts`, stage 4 point 1) — `computeCrossings` cannot be
    // asked yet: it reads the centreline `buildPaths` publishes when the World
    // is built, which is empty now, and it fouled falsely on every seed. Its
    // throw stays as the guard and must be unreachable from here on.
    //
    // `state.pathGraph` is NOT assigned here. The screens below yield back to
    // the frame loop between them, and the graph may yet be refused; bound
    // now, an unvalidated graph would sit in `state` across those yields for
    // anything that asked `planPart('pathGraph')` between slices. The driver
    // binds it through `set()` once `graph` is returned, screened.
    const train = planPart('train');
    yield 0;
    const graph = withoutNeedlessPaths(searched, train.route);
    // The walk in from the gate is always there, so what goes beside it all the way is what must not be: another loop, other paths.
    if (graph.edges.some((edge) => edge.route.name === 'gate-approach' && !edge.paved)) {
      const key = 'paths: the walk in from the gate goes where other paving goes already';
      return refusal(key, { consumed: unlessTrainInnocent(key, train, ['crossings', 'train']) });
    }
    const routes = graph.edges.filter((edge) => edge.paved).map((edge) => edge.route);
    // Each screen below is its own piece. Together they were one unbroken
    // 15.57 ms `next()` — the fattest single step of the whole plan drive,
    // measured — and it is the LAST one, so the slice that began it had
    // already spent most of its 8 ms budget on the steps before it. That is
    // the 22.4-23.1 ms `parkPlan` slice `check:park-boot` named on run after
    // run, against a ~20 ms ceiling: not a fat park, a fat piece. Four
    // independent passes over the same samples split into four pieces.
    yield 0;
    const drawn = drawnSamplesFor(routes);
    yield 0;
    // A drawn path must stay inside the park. On seed 4 `spur-waterFight`
    // was routed 1.8 m OUTSIDE the boundary wall, and its waypoint seeds
    // had nowhere to stand (`poi.nospot`). That is a plot standing too near
    // the wall for its spur — the layout's decision, so the refusal names it.
    // Refused only when the whole ribbon is outside: a centreline a few
    // tens of centimetres past the edge still has paving inside the wall,
    // and whether a child can walk it is the lane rule's question below.
    // Seed 7 paid a decision zero apiece for 0.24 m and 0.33 m.
    const outside = drawn.find((sample) => PARK_BOUNDARY.distanceToEdge(sample.x, sample.z) < -sample.halfWidth);
    if (outside) {
      return refusal(
        `paths: a drawn path leaves the park at (${outside.x.toFixed(1)}, ${outside.z.toFixed(1)}), ` +
          `${(-PARK_BOUNDARY.distanceToEdge(outside.x, outside.z)).toFixed(2)} m outside the boundary wall`,
        { consumed: ['layout'] },
      );
    }
    // **No drawn paving lies under a booth or a building.** Every route was
    // screened as it was chosen (`paths.ts`'s `routeClearsSolids`), but a
    // spur with no clear candidate falls back to a raw route rather than
    // leave a destination unreached — and that route can run under the
    // castle (seed 5, 2 Oct 2026: 24 m of it) or through a booth (seed 12:
    // the ferris kiosk). The layout is the decision that left no way round.
    const under = drawnSampleUnderASolid(drawn);
    // **Inside the railway's fences is the railway's to answer, not the
    // layout's.** It was the commonest single reason a whole layout was
    // redrawn (the gate approach alone: 66 of ~210 path refusals over 18
    // seed-14/0/15 solves, and as common on #706's base) — and every one of
    // them spent a decision zero, the budget a solve has least of. The loop
    // is what ran through the paving, so the solve unwinds to the train and
    // tries its next loop, exactly as an off-site crossing does; a refusal
    // that recurs under a different loop is the layout's after all
    // (`unlessTrainInnocent`). Keyed without coordinates so a different
    // loop hitting the same run counts as the same refusal.
    if (under && under.inRail) {
      const key = `paths: drawn run ${routes[under.run]?.name ?? under.run} runs inside the railway's fences`;
      return refusal(`${key} at (${under.x.toFixed(1)}, ${under.z.toFixed(1)})`, {
        at: { x: under.x, z: under.z },
        consumed: unlessTrainInnocent(key, train, ['crossings', 'train']),
      });
    }
    if (under) {
      return refusal(
        `paths: ${routes[under.run]?.name ?? under.run} lays paving under a booth, a building or the wall at ` +
          `(${under.x.toFixed(1)}, ${under.z.toFixed(1)})`,
        { consumed: ['layout'], at: { x: under.x, z: under.z } },
      );
    }
    yield 0;
    // The same question between the cross-sections, its own piece: a corner
    // of fenced ground cut where an exemption ends (seed 5, 18 Dec 2026).
    // The railway's to answer, as above.
    const cut = drawnQuadInRailCorridor(drawn);
    if (cut) {
      const key = `paths: drawn run ${routes[cut.run]?.name ?? cut.run} runs inside the railway's fences`;
      return refusal(`${key} at (${cut.x.toFixed(1)}, ${cut.z.toFixed(1)})`, {
        at: { x: cut.x, z: cut.z },
        consumed: unlessTrainInnocent(key, train, ['crossings', 'train']),
      });
    }
    yield 0;
    const screen = screenDrawnPathsForOffSiteCrossings(train.route, drawn, { esplanadeOver: drawn });
    if (screen.fouls.length > 0) {
      const foul = screen.fouls[0] as (typeof screen.fouls)[number];
      const sites = planPart('crossings').bridges.map((site) => site.railDistance.toFixed(1)).join(', ');
      const reasonOffSite =
        `paths: ${screen.fouls.length} drawn crossing(s) off every proven site — first at railD ${foul.railDistance.toFixed(1)} ` +
          `(${foul.x.toFixed(1)}, ${foul.z.toFixed(1)}) by drawn run ${foul.run}; sites at railD ${sites}`;
      return refusal(
        reasonOffSite,
        // Not the slide: a spur crossing the rail off-site is the loop's and the sites'.
        { consumed: unlessTrainInnocent(reasonOffSite, train, ['crossings', 'train', 'cruiser', 'layout']) },
      );
    }
    // A drawn ribbon must leave a child a lane. Seed 7's gate approach ran
    // 0.35-0.47 m inside the boundary wall with the railway's fence 2-3 m
    // in from it: every sample was inside the park and no crossing was off
    // a site, and the whole park was unreachable from the entrance — the
    // path was squeezed shut between the wall and the fence. The loop is
    // the decision that pinched it.
    yield 0;
    const pinched = pinchedSample(drawn, planPart('crossings').bridges, train.stations, train.route.length);
    if (pinched) {
      const reasonPinched =
        `paths: drawn run ${pinched.sample.run} is pinched shut at (${pinched.sample.x.toFixed(1)}, ${pinched.sample.z.toFixed(1)}): ` +
          `nearest lane point is ${pinched.wall.toFixed(2)} m from the boundary edge (needs ${wallKeep().toFixed(2)}) ` +
          `and ${pinched.fence.toFixed(2)} m from the rail centreline (needs ${fenceKeep().toFixed(2)}, in a band ${laneSlack().toFixed(2)} m wide)`;
      return refusal(reasonPinched, { consumed: unlessTrainInnocent(reasonPinched, train, ['train', 'layout']) });
    }
    // A bridge that walls a path in — a route the repair could not take off
    // it, or could only by walking the long way round — is the crossing
    // plan's decision, so the plan is re-drawn without that site. See
    // `paths.ts`'s `commitRouteOffBridges`.
    const walled = bridgesThatWallPathsIn()[0];
    if (walled) {
      refuseBridgeSiteForPaths(walled.railDistance);
      return refusal(
        `paths: the bridge at railD ${walled.railDistance.toFixed(1)} walls ${walled.route} in — ` +
          `${walled.stillOn.toFixed(1)} m still on it after repair, ${walled.added.toFixed(1)} m added to a ` +
          `${walled.length.toFixed(1)} m route`,
        { consumed: ['crossings'] },
      );
    }
    // **The Sky Cruiser can still be held up over this paving.** A post may
    // not stand on a path, so a loop that flies along a street has nowhere
    // to put one: build J's seed 7 restart 2 ran 110 m between posts, every
    // spot from 96 m to 205 m on paving, and the finished park was refused
    // for it (`skyCruiserStandsOnItsOwnSupports`). Asked here, of the paving
    // about to be drawn, through the pylon planner's own rules; the loop is
    // the decision that put the track over the street, so it is re-chosen.
    yield 0;
    const cruiserRoute = planPart('cruiser').route;
    const unsupported = longestRunWithoutASupportSpot(cruiserRoute, (x, z) => distanceToDrawnPaving(drawn, x, z));
    if (unsupported.length > CRUISER_MAX_UNSUPPORTED_SPAN) {
      return refusal(
        `paths: the Sky Cruiser has no spot for a post for ${unsupported.length.toFixed(1)} m from ` +
          `${unsupported.from.toFixed(1)} m along its loop (bar ${CRUISER_MAX_UNSUPPORTED_SPAN} m) — the paving ` +
          `runs under it at (${unsupported.x.toFixed(1)}, ${unsupported.z.toFixed(1)})`,
        { consumed: ['cruiser'] },
      );
    }
    // **The finish rainbow's legs leave a child room to walk past.** The
    // routers keep off the feet (`paths.ts`'s BLOCKERS), but a fixed route
    // does not choose where it goes: build J's seed 13 restart 3 ran the
    // gate approach 0.05 m from three of the race ring's legs, and the
    // finished park was refused for it (`finishRainbowStandsOnTheGround`).
    // Asked here with that measure — each leg's centre (`archFeet`, the one
    // owner) against the drawn paving, needing `WALKABLE_GAP` — on the race
    // ring, the one that builds its arch. The arch's station is what moves.
    for (const foot of archFeet(planPart('railRaceBars').plan.raceRing)) {
      const gap = distanceToDrawnPaving(drawn, foot.x, foot.z);
      if (gap < WALKABLE_GAP) {
        return refusal(
          `paths: a finish rainbow leg at (${foot.x.toFixed(1)}, ${foot.z.toFixed(1)}) comes down ${gap.toFixed(2)} m ` +
            `from the paving (needs ${WALKABLE_GAP} m)`,
          { consumed: ['railRaceBars'] },
        );
      }
    }
    // **The drawn paving must read as a grid** — `pathsRunOnGridAxes` and
    // `streetsShareLatticeLines`, asked here of the graph about to be
    // returned through `pavingLegibility.ts`, the one measure those two
    // invariants ask of the built park. Optional paving already met it at
    // its own point of decision (`addInterconnects` draws no connector that
    // fails it); what fails here is mandatory paving — a spur, a station
    // lead — routed onto its own private line or down a long diagonal by
    // where the plots, the loop and its crossings stand. Never shipped: the
    // park unwinds as for a pinched lane.
    yield 0;
    const legibility = DISABLE_LEGIBILITY_SCREEN ? null : yield* illegiblePaving(graph, drawn, train.route);
    if (legibility) {
      const reasonIllegible = `paths: ${legibility.why}`;
      return refusal(reasonIllegible, { ...(legibility.at ? { at: legibility.at } : {}), consumed: unlessTrainInnocent(reasonIllegible, train, ['train', 'layout']) });
    }
    // **No two close destinations left a wildly disproportionate walk
    // apart** — `pathDetour.ts`'s measure, the one
    // `detourRatiosStayReasonable` holds the built park to, asked of the
    // graph about to be returned, on the curves as they will be drawn and
    // the railway and Sky Cruiser as planned. It forced 11 of 202
    // acceptance tries to restart a finished park (seed 11 restart 0:
    // the Rail Race booth and its exit 5.6 m apart, 120 m by paving);
    // refused here, the plot nearest the worse pair is nudged and the
    // paths re-drawn round it before anything else is built.
    yield 0;
    const drawnLines = graph.edges.map((edge) => drawnPathPolyline(routeCurve(edge.route)));
    // **Every spur starts on the drawn centre line of the path it branches
    // from** — `spurJoins.ts`'s measure, the one
    // `everySpurStartsOnTheDrawnCentreLine` holds the built park to, asked
    // of the paved edges as they will be drawn. 8 of 202 acceptance tries
    // restarted a finished park for it (seed 12 restart 0: `spur-building`
    // 0.27 m off); refused here, the plot nearest the stray junction is
    // nudged and the paths re-drawn.
    const joins = spursOffTheDrawnCentreLine(
      graph.edges.flatMap((edge, index) =>
        edge.paved ? [{ name: edge.route.name, from: edge.from, to: edge.to, backbone: edge.route.closed, points: drawnLines[index] as [number, number][] }] : [],
      ),
      graph.nodes.map((node) => ({ x: node.x, z: node.z, reach: junctionReach(node, PLAZA.radius) })),
    );
    const stray = joins.strays[0];
    if (stray) {
      return refusal(`paths: ${describeStrayJoin(stray)}`, { consumed: ['layout'], at: { x: stray.x, z: stray.z } });
    }
    // **No path branches off at the gate itself.** Where paths end together at
    // an angle a round of paving fills the outside of the corner, and in the
    // gateway there is no room for one: a wedge of lawn was left there (seed 5,
    // twice, for the arcade's path).
    const gate = graph.nodes.find((node) => node.kind === 'gate');
    const besideIt = graph.edges.find(({ from, to, paved, route }) => {
      const start = route.points[0];
      return gate && start && paved && from !== gate.id && to !== gate.id && Math.hypot(start[0] - gate.x, start[1] - gate.z) < route.width / 2;
    });
    if (besideIt) {
      const [x, z] = besideIt.route.points[besideIt.route.points.length - 1] as readonly [number, number];
      return refusal(`paths: ${besideIt.route.name} branches off in the gateway`, { consumed: ['layout'], at: { x, z } });
    }
    // **No path to where a ride used to put her down** (`pathPurpose.ts`):
    // each ride's exit is a spot its own plan chose, so nothing about the
    // spot says the ride still uses it, or that anything stands there. The
    // ferris wheel's was bare lawn, 10 m from its booth.
    const lonely = pathToNothing(
      graph.nodes.filter((node) => node.kind === 'exit' && graph.edges.some((edge) => edge.paved && edge.to === node.id)),
      [
        ...graph.nodes.filter((node) => node.kind !== 'exit'),
        ...[CRUISER_STATION_PLOT_ID, RAIL_RACE_STATION_PLOT_ID, 'ballPit'].flatMap((id) => {
          const plot = PARK_LAYOUT.entries.get(id);
          return plot ? [{ x: plot.x, z: plot.z, reach: plot.boundingRadius }] : [];
        }),
      ],
    );
    if (lonely) {
      return refusal(`paths: the path to ${lonely.id} at (${lonely.x.toFixed(1)}, ${lonely.z.toFixed(1)}) leads to nothing`, {
        consumed: ['layout'],
        at: { x: lonely.x, z: lonely.z },
      });
    }
    const detours = disproportionateDetours({
      nodes: graph.nodes,
      edges: graph.edges.map((edge, index) => ({ points: drawnLines[index] as [number, number][], backbone: edge.route.closed })),
      sideOfRail: (x, z) => sideOfRailway(train.route, x, z),
      crossesRideCorridor: (ax, az, bx, bz) => straightLinePassesRide(cruiserRoute, ax, az, bx, bz),
    });
    const worst = detours.reduce<(typeof detours)[number] | null>((most, detour) => (most && most.ratio >= detour.ratio ? most : detour), null);
    if (worst) {
      return refusal(`paths: ${describeDetour(worst)}`, {
        consumed: ['layout'],
        at: { x: (worst.a.x + worst.b.x) / 2, z: (worst.a.z + worst.b.z) / 2 },
      });
    }
    // **No path is a climb and no bank a cliff** (`gentleGround.ts`, the
    // measure `theHillsAreGentle` holds the built park to): asked of the
    // ground with these paths graded into it. What cannot be graded is a path
    // or a bank squeezed between two levels too close together, so the plot
    // nearest it is what moves.
    yield 0;
    shapeGroundToTry({ pathGraph: graph });
    const climb = tooSteep(graph.edges.map((edge, index) => ({ what: 'a path', name: edge.route.name, most: PATH_GRADE_MOST, ...steepestAlong(drawnLines[index] as [number, number][]) })));
    if (climb) {
      // The lawn was gentle before these paths were graded into it: it is one of those beside the place that made it steep.
      const beside = graph.edges
        .flatMap(({ paved, route: { name } }, index) => {
          const off = Math.min(...(drawnLines[index] as [number, number][]).map(([x, z]) => Math.hypot(x - climb.x, z - climb.z)));
          return paved && off < BESIDE_A_PATH ? [{ name, off }] : [];
        })
        .sort((a, b) => a.off - b.off);
      return refusal(`paths: ${climb}${beside.length > 0 ? `, beside ${beside.map(({ name }) => name).join(', ')}` : ''}`, { consumed: ['layout'], at: climb });
    }
    // **The Sky Cruiser still flies over the ground**, now the paths are
    // graded into it: it was planned before there were any.
    const low = cruiserTooLow(cruiserRoute);
    if (low) return refusal(`paths: ${low}`, { consumed: ['cruiser'] });
    // …and is the gentle ride it was: the track is drawn over the ground under it, which these paths' beds moved a little.
    const rough = roughPlaces(cruiserRoute);
    if (rough.length > 0) return refusal(`sky cruiser: over the paths, ${rough.join('; ')}`, { consumed: ['cruiser'] });
    const missed = raceTrackMissesItsStation(PARK_LAYOUT);
    if (missed) return refusal(`paths: ${missed}`, { consumed: ['layout'] });
    // **The race's camera still holds its picture** over the finished ground:
    // the arch was chosen before the paths' beds moved it (0.353 to 0.345 of
    // the rider's face on park 5, needing 0.35). The next arch is tried.
    yield 0;
    const { exitX, exitZ, raceRing } = planPart('railRaceBars').plan;
    if (!racePictureHolds(railRacePlanFrom(exitX, exitZ, { at: raceRing.startDistance, decidedBy: raceRing.archDecidedBy }).raceRing)) {
      return refusal(`rail race: its camera loses the rider on the ground as the paths leave it, with the arch at ${raceRing.startDistance.toFixed(2)} m`, {
        consumed: ['railRaceBars'],
      });
    }
    return graph;
  }

  const pathGraphBuilder = coarse<PathGraph>({
    name: 'pathGraph',
    // `railRaceBars`: the paving keeps off the Rail Race arch's feet (`paths.ts`
    // BLOCKERS), and that builder decides where the arch stands.
    deps: ['layout', 'cruiser', 'train', 'railRaceBars', 'slide', 'crossings'],
    supply: 1,
    /**
     * **The paths are laid again before anything under them is.** Nearly every
     * refusal below names one path, and what it rules out is that way of
     * laying it: a connector, which nobody needs, is left out, and a path to
     * somewhere is led round the place. Only what that does not cure is handed
     * up, where it costs the layout, the cruiser, the railway and the slide.
     */
    *solve() {
      let told: PathsTold = NOTHING_TOLD;
      for (let tries = 1; ; tries += 1) {
        const seenBefore = new Map(pathRefusals());
        const laid = yield* layPaths(told);
        if (!isRefusal(laid.paths)) return laid.paths;
        const next = tries < PATHS_LAID_MOST ? toldBy(laid.paths, laid.graph, told) : null;
        if (!next) return laid.paths;
        if (DEBUG_WAY_ROUND) console.error(`paths laid again (${tries}) for ${laid.paths.reason}`);
        // It was not the railway's fault, nor the ground these paths were graded into.
        pathRefusals().clear();
        for (const [reason, train] of seenBefore) pathRefusals().set(reason, train);
        shapeGroundToTry();
        told = next;
      }
    },
    set(graph) {
      setPathGraph(graph);
      ringsOnTheGround();
    },
    clear() {
      clearPlanDecision('pathGraph');
      ringsOnTheGround();
    },
  });

  const roadBuilder = coarse<true>({
    name: ROAD_FEATURE,
    deps: ['layout', 'railRaceBars', 'pathGraph'],
    supply: 1,
    *solve() {
      // **The road leaves every Rail Race duck bar its support.** Nothing of a
      // walk-past trestle may stand over the carriageway (`track.ts`'s road
      // rule), and no trunk may lean past its bound; a bar's slot with no
      // candidate left is a support the world phase could only fail to place,
      // refused by the road or the lean alone — nothing movable to ask aside.
      // It used to throw there. The bar slots are `railRaceBars`' decision, so
      // that is the decision re-chosen. Asked here because the road is the
      // last thing decided that the answer depends on.
      const road = entranceRoadClaims().filter((claim) => claim.kind === 'corridor');
      for (const [name, ring, keepOff] of [
        ['walk-past', RAIL_RACE_PLAN.walkPastRing, road],
        ['race', RAIL_RACE_PLAN.raceRing, []],
      ] as const) {
        const slot = (parkPlanSeams?.barSlotWithNoSupportRoom ?? barSlotWithNoSupportRoom)(ring, HAZARD_LAYOUT, keepOff);
        if (slot !== null) {
          return refusal(
            `rail race: the ${name} ring's duck bar at slot ${slot} has no support that is a trunk` +
              (keepOff.length > 0 ? ' and keeps off the entrance road' : ''),
            { consumed: ['railRaceBars'] },
          );
        }
      }
      return true;
    },
    set() {},
    clear() {},
    claims: () => ({ claims: entranceRoadClaims() }),
  });


  return [layoutBuilder, cruiserBuilder, trainBuilder, railRaceBarsBuilder, slideBuilder, crossingsBuilder, pathGraphBuilder, roadBuilder];
}

/** How far from a path its bed tells on the lawn: its half width and its bank, and a little (`groundPads.ts`), metres. */
const BESIDE_A_PATH = 7;
/** How often the same decisions' paths are laid, at the most. */
const PATHS_LAID_MOST = 8;
/** How far from a place where it would not do a path is led, metres past its own half width. */
const SHUNNED = 2.5;

/** What to do otherwise about `refused`, or null where it names no path that can be laid another way, or has had that said already. */
function toldBy(refused: Refusal, graph: PathGraph, told: PathsTold): PathsTold | null {
  // A bridge that walls a path in is refused as a site, and the crossings planned again without it.
  if (refused.consumed?.length === 1 && refused.consumed[0] === 'crossings') return null;
  const named = graph.edges
    .filter(({ paved, route: { name } }) => paved && new RegExp(`(^|[^\\w.-])${name.replace(/\./g, '\\.')}(?![\\w-]|\\.\\w)`).test(refused.reason))
    .map(({ route }) => route);
  const connector = named.find(({ name }) => name.startsWith('connector-'));
  if (connector) return { ...told, leftOut: new Set([...told.leftOut, connector.name]) };
  const spur = named.find(({ name }) => name.startsWith('spur-'));
  if (!spur) return null;
  const shuns = told.ledRound.get(spur.name);
  if (!refused.at) return shuns ? null : { ...told, ledRound: new Map([...told.ledRound, [spur.name, []]]) };
  const { x, z } = refused.at;
  // Never over the door itself.
  const [doorX, doorZ] = spur.points[spur.points.length - 1] as PlanSpot;
  const radius = Math.min(spur.width / 2 + SHUNNED, Math.hypot(x - doorX, z - doorZ) - DOORMAT_LEAD - 0.5);
  if (radius <= 0 ? shuns : shuns?.some((shun) => Math.hypot(shun.x - x, shun.z - z) < 0.5)) return null;
  return { ...told, ledRound: new Map([...told.ledRound, [spur.name, [...(shuns ?? []), ...(radius > 0 ? [{ x, z, radius, kind: 'archFoot' as const }] : [])]]]) };
}

/** Of two legs that meet, the cosine past which the second goes back the way the first came: 150 degrees. */
const TURNS_BACK = -0.866;

type PlanSpot = readonly [number, number];

/** Where two straight stretches of a route come nearest each other: how near, and the spot on each. */
function nearestOf([a, b]: readonly [PlanSpot, PlanSpot], [c, d]: readonly [PlanSpot, PlanSpot]): { readonly off: number; readonly on: PlanSpot; readonly at: PlanSpot } {
  const onto = ([px, pz]: PlanSpot, [ax, az]: PlanSpot, [bx, bz]: PlanSpot): PlanSpot => {
    const length2 = (bx - ax) ** 2 + (bz - az) ** 2;
    const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (pz - az) * (bz - az)) / length2));
    return [ax + (bx - ax) * t, az + (bz - az) * t];
  };
  const pairs: (readonly [PlanSpot, PlanSpot])[] = [[a, onto(a, c, d)], [b, onto(b, c, d)], [onto(c, a, b), c], [onto(d, a, b), d]];
  const side = ([px, pz]: PlanSpot, [ax, az]: PlanSpot, [bx, bz]: PlanSpot): number => (bx - ax) * (pz - az) - (bz - az) * (px - ax);
  const [sc, sd, sa, sb] = [side(c, a, b), side(d, a, b), side(a, c, d), side(b, c, d)];
  if (sc * sd < 0 && sa * sb < 0) {
    const t = sc / (sc - sd);
    const cross: PlanSpot = [c[0] + (d[0] - c[0]) * t, c[1] + (d[1] - c[1]) * t];
    pairs.push([cross, cross]);
  }
  return pairs
    .map(([on, at]) => ({ off: Math.hypot(on[0] - at[0], on[1] - at[1]), on, at }))
    .reduce((best, pair) => (pair.off < best.off ? pair : best));
}

/**
 * A route without its stubs. The lattice's own way round now and then goes out
 * and straight back again, or out and back beside itself nearer than a path is
 * wide, and either is painted as a path that stops in the grass (seed 5, 4 m of
 * one on the way to the spooky house). Where it comes back beside itself it is
 * cut straight across, over ground its own paving covered already.
 */
export function withoutStubs(edge: PathEdge): PathEdge {
  const { width } = edge.route;
  let points = edge.route.points.map(([x, z]): PlanSpot => [x, z]);
  for (let i = 1; i < points.length - 1; ) {
    const [[ax, az], [bx, bz], [cx, cz]] = [points[i - 1]!, points[i]!, points[i + 1]!];
    const [out, back] = [Math.hypot(bx - ax, bz - az), Math.hypot(cx - bx, cz - bz)];
    const turn = ((bx - ax) * (cx - bx) + (bz - az) * (cz - bz)) / (out * back || 1);
    if (turn < TURNS_BACK && Math.max(out, back) > width / 2) {
      points.splice(i, 1);
      i = Math.max(1, i - 1);
    } else i += 1;
  }
  const long = (line: readonly PlanSpot[]): number => line.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - line[i]![0], z - line[i]![1]), 0);
  for (let i = 0; i < points.length - 3; i += 1) {
    for (let j = points.length - 2; j > i + 1; j -= 1) {
      const { off, on, at } = nearestOf([points[i]!, points[i + 1]!], [points[j]!, points[j + 1]!]);
      if (off >= width || long([on, ...points.slice(i + 1, j + 1), at]) < ROUND_AND_BACK * width) continue;
      points = [...points.slice(0, i + 1), on, at, ...points.slice(j + 1)].filter(([x, z], k, all) => k === 0 || Math.hypot(x - all[k - 1]![0], z - all[k - 1]![1]) > 0.05);
      break;
    }
  }
  return points.length === edge.route.points.length ? edge : { ...edge, route: { ...edge.route, points: points.map(([x, z]) => [x, z]) } };
}

/** How many of its widths a route has gone before coming back beside itself is a way round for nothing. */
const ROUND_AND_BACK = 3;

/**
 * The paths with each that goes a good way beside the walk in from the gate
 * starting where it leaves it, or null where there is none. The search joins
 * the library to the plaza, and now and then laid that its own lane up to the
 * gate, touching the one that is always there (hills 6 m high, 30 Dec 2026).
 */
function besideTheWalkIn(edges: PathGraph['edges']): PathGraph['edges'] | null {
  const walkIn = edges.find(({ route }) => route.name === 'gate-approach')!.route;
  let cut = false;
  const next = edges.map((edge) => {
    const { route } = edge;
    if (!edge.paved || route.closed || route === walkIn) return edge;
    const touching = (route.width + walkIn.width) / 2 + PATH_KERB_OVERHANG;
    let beside = 0;
    let leaves: { readonly after: number; readonly from: PlanSpot } | null = null;
    for (let i = 1; i < route.points.length; i += 1) {
      const [a, b] = [route.points[i - 1]!, route.points[i]!];
      const nearest = walkIn.points.slice(1).map((d, k) => nearestOf([b, b], [walkIn.points[k]!, d])).reduce((best, near) => (near.off < best.off ? near : best));
      if (nearest.off > touching) {
        beside = 0;
        continue;
      }
      beside += Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (beside >= ROUND_AND_BACK * route.width) leaves = { after: i, from: nearest.at };
    }
    if (!leaves || leaves.after >= route.points.length - 1) return edge;
    cut = true;
    const on = route.points[leaves.after]!;
    // It branches off the paving now, and no longer sets out from a place.
    return { ...edge, from: 'ring', route: { ...route, points: [[...leaves.from] as [number, number], ...route.points.slice(Math.hypot(leaves.from[0] - on[0], leaves.from[1] - on[1]) < 0.05 ? leaves.after + 1 : leaves.after)] } };
  });
  return cut ? next : null;
}

/**
 * **The network with every path taken up that is for nothing** (`needlessRibbons.ts`):
 * it leads to nothing no other path leads to, and saves nobody a walk. The
 * search joins every place to the network one at a time, so a path laid early
 * can end up with others all round it. The edge stays, unpaved, as a place's
 * does that stands on the paving already.
 *
 * One over the railway stays paved unless another goes over there too: the
 * crossing is made for it. And the walk in from the gate always stays.
 */
export function withoutNeedlessPaths(searched: PathGraph, track: TrainRoute): PathGraph {
  const graph = { ...searched, edges: searched.edges.map((edge) => (edge.route.closed ? edge : withoutStubs(edge))) };
  const onRail = new Vector3();
  const fromTrack = (x: number, z: number): number => {
    track.pointAt(track.distanceNear(x, z), onRail);
    return Math.hypot(onRail.x - x, onRail.z - z);
  };
  const lines = new Map(graph.edges.filter((edge) => edge.paved).map((edge) => [edge, drawnPathPolyline(routeCurve(edge.route)) as [number, number][]]));
  const pit = PARK_LAYOUT.entries.get('ballPit');
  const { needless } = needlessPaths(
    [...lines].map(([{ route }, line]) => {
      const sides = line.map(([x, z]) => sideOfRailway(track, x, z));
      // The side changes too where it is told by another stretch of the track, far off.
      const crossings = line.filter(([x, z], i) => i > 0 && sides[i] !== sides[i - 1] && fromTrack(x, z) < route.width);
      return { name: route.name, line, halfWidth: route.width / 2, asked: !route.closed, crossings };
    }),
    PLAZA,
    [
      // Where a ride puts her down is one too: the way up to the two stations starts there.
      ...graph.nodes.map((node) => ({ id: node.id, x: node.x, z: node.z, reach: node.kind === 'plaza' ? PLAZA.radius : 0 })),
      ...(pit ? [0, 1, 2, 3].map((side) => ({ id: 'ballPit', x: pit.x + Math.sin((side * Math.PI) / 2) * pit.boundingRadius, z: pit.z + Math.cos((side * Math.PI) / 2) * pit.boundingRadius })) : []),
    ],
    graph.nodes,
  );
  if (needless.length === 0) return graph;
  const going = new Set(needless.map(({ name }) => name));
  if (going.has('gate-approach')) {
    // Another path goes the whole way beside it, and it is that one which has no need to.
    const edges = besideTheWalkIn(graph.edges);
    if (edges) return withoutNeedlessPaths({ ...searched, edges }, track);
  }
  return { ...graph, edges: graph.edges.map((edge) => (going.has(edge.route.name) ? { ...edge, paved: false } : edge)) };
}

/**
 * **Lays the Rail Race's rings over the ground as it is now shaped**: they
 * were planned before the paths' banks, and the park read from its file lays
 * them over the finished ground.
 */
function ringsOnTheGround(): void {
  const decided = decidedSoFar('railRaceBars');
  if (!decided) return;
  const { exitX, exitZ, raceRing } = decided.plan;
  setPlanDecision('railRaceBars', { ...decided, plan: railRacePlanFrom(exitX, exitZ, { at: raceRing.startDistance, decidedBy: raceRing.archDecidedBy }) });
}

/** Why the Rail Race's track, over the ground as it is now shaped, would not meet the station's platform, or null. */
function raceTrackMissesItsStation(layout: ParkLayout): string | null {
  const station = layout.entries.get(RAIL_RACE_STATION_PLOT_ID);
  return station ? railRaceStationSitePier(station.x, station.z).refusal : null;
}

interface Climb extends SteepPlace {
  /** What kind of thing it is, first in what is said: {@link HILLS_TOO_STEEP}. */
  readonly what: string;
  readonly name: string;
  readonly most: number;
}

/**
 * What of `lines`, or of the lawn round them, is steeper than it may be on the
 * ground as it is now shaped, and where: the worst, said so that somebody who
 * has just changed the hills (`hills.ts`) can see which limit they met.
 */
function tooSteep(lines: readonly Climb[]): { readonly x: number; readonly z: number; toString(): string } | null {
  const lawn = { what: 'the lawn', name: 'it', most: LAWN_GRADE_MOST, ...steepestGround(PARK_BOUNDARY.maxRadius, (x, z) => PARK_BOUNDARY.contains(x, z)) };
  const worst = [...lines, lawn].filter((place) => place.grade > place.most).sort((a, b) => b.grade / b.most - a.grade / a.most)[0];
  if (!worst) return null;
  const { what, name, grade, most, x, z } = worst;
  return {
    x,
    z,
    toString: () =>
      `${HILLS_TOO_STEEP} ${what}, which may climb ${(most * 100).toFixed(1)}% (gentleGround.ts): ${name} climbs ` +
      `${(grade * 100).toFixed(1)}% at (${x.toFixed(1)}, ${z.toFixed(1)}), on hills ${HILL_HEIGHT} m high and ${HILL_WIDTH} m wide`,
  };
}

/**
 * The first way the graph's drawn paving fails to read as a grid, or null —
 * `pavingLegibility.ts`'s two measures over every paved edge, standing on
 * the planned park with the bridges of the crossings this very graph makes
 * (`computeCrossings` over its own samples).
 *
 * The diagonal measure stands on the conservative footprint (a superset of
 * the built one's, so it can only be looser than the built park there). The
 * street lattice stands on the bridge the real search builds with nothing in
 * its way ({@link expectedBridgeFootprints}): the padded reservation excused
 * street runs the built stone does not, and those parks were refused only
 * once finished (Jim, 11 Dec 2026: correct as it goes, keep only truly global
 * rules for the end).
 */
function* illegiblePaving(
  graph: PathGraph,
  drawn: readonly PathSample[],
  route: TrainRoute,
): Generator<number, { readonly why: string; readonly at?: { readonly x: number; readonly z: number } } | null, void> {
  // Four pieces, not one: together they measured 7-8 ms on the canonical
  // seed, the whole of a slice's budget (see the screens' own note above).
  let footprints: readonly PlannedFootprint[] = [];
  let expected: ReturnType<typeof expectedBridgeFootprints> = [];
  try {
    const crossings = computeCrossings(route, [], drawn);
    footprints = planBridgeFootprints(crossings);
    expected = expectedBridgeFootprints(crossings);
  } catch {
    // An off-site crossing — refused by the screen above before this runs.
  }
  // The diagonal measure on the conservative footprint, padded: a superset of
  // the built stone, so it can only excuse MORE here than the built park will.
  const ground = plannedPavingGround(
    (x, z) => footprints.some((footprint) => footprint?.covers(x, z) === true),
    (x, z, pad) => footprints.some((footprint) => footprint?.covers(x, z, pad) === true),
  );
  // The street lattice on the bridge the real search builds unobstructed, not
  // the padded reservation, which excused runs the built bridge does not:
  // seed 5 restart 0 (`gate-approach` z = 60.00, `spur-building` x = -12.56),
  // and in build J seed 6 r1 (`spur-ferrisWheel`, 5.71 m off, excused by the
  // stone) and 15 r2 (`spur-exit-railRace`, 0.96 m off, excused as over the
  // deck), each refused only by the finished park. See
  // `expectedBridgeFootprints` for what this measured on the shipped parks.
  const latticeGround = plannedPavingGround(
    (x, z) => expected.some((footprint) => footprint.covers(x, z)),
    (x, z, pad) => expected.some((footprint) => footprint.stoneNear(x, z, pad)),
  );
  yield 0;
  const edges = graph.edges.filter((edge) => edge.paved).map((edge) => drawnEdgeOf(edge.route));
  yield 0;
  const diagonal = longDiagonals(edges, ground)[0];
  if (diagonal) {
    return { why:
      `drawn paving from (${diagonal.from[0].toFixed(1)}, ${diagonal.from[1].toFixed(1)}) to ` +
      `(${diagonal.to[0].toFixed(1)}, ${diagonal.to[1].toFixed(1)}) runs diagonally for ${diagonal.extent.toFixed(1)} m ` +
      `(${diagonal.carriers.join(', ')})`,
    };
  }
  yield 0;
  const run = offLatticeStreetRuns(edges, latticeGround, STREET_PITCH)[0];
  if (run) {
    return { why:
      `${run.edge} runs ${run.axis === 'z' ? 'north-south' : 'east-west'} for ${run.length.toFixed(1)} m on ` +
      `${run.axis === 'z' ? 'x' : 'z'} = ${run.line.toFixed(2)}, ${run.off.toFixed(2)} m off the street lattice`,
    };
  }
  // No path was chosen with a step in it that nothing calls for; one laid later
  // may have squared a corner of it, or left it with one.
  yield 0;
  const step = needlessSteps(edges, latticeGround)[0];
  if (step) return { why: describeStep(step), at: { x: (step.from[0] + step.to[0]) / 2, z: (step.from[1] + step.to[1]) / 2 } };
  return null;
}


// ---------------------------------------------------------------- driving

/* eslint-disable no-var */
var last: ParkSolve | null = null;
/* eslint-enable no-var */

/** A fresh plan search for this process's seed — what `procgen/install.ts` plugs into the park. */
export function createPlanSolver(): PlanSolverRun {
  const solve = new ParkSolve(PARK_SEED, parkPlanSeams?.builders?.(builders()) ?? builders(), new GroundClaims(), parkPlanSeams?.budget ?? {});
  last = solve;
  return {
    claims: solve.claims,
    get placedFeatures() {
      return solve.placedFeatures;
    },
    *run() {
      yield* solve.run();
      printTrace(solve);
    },
  };
}

/** The driver's trace, for stderr and the digest. Empty until the plan is searched. */
export function parkSolveTrace(): readonly string[] {
  return last?.trace ?? [];
}

/** The last plan search's statistics; null when the plan was hydrated (no driver ran). */
export function parkSolveStats(): SolveStats | null {
  return last?.stats ?? null;
}

/**
 * The plan's settled decisions, `feature#section attempt=n`, in ledger order —
 * for `scripts/scatter-digest.mts`, so two parks built to differ in one spur
 * can prove they did not differ in their layout too.
 */
export function parkPlanDecisions(): readonly string[] {
  return (last?.decisions ?? []).map(
    (entry) => `${entry.feature}#${entry.section} attempt=${entry.attempt}${entry.nudge > 0 ? ` nudge=${entry.nudge}` : ''}`,
  );
}

function printTrace(solve: ParkSolve): void {
  const nodeProcess = (globalThis as { process?: { stderr?: { write: (s: string) => unknown } } }).process;
  const stats = solve.stats;
  // The whole unwind trace, every build: a regression reads as "seed n now
  // unwinds where it did not", on the seed, not on a randomly re-drawn one.
  for (const line of solve.trace) nodeProcess?.stderr?.write(`park-solve:   ${line}\n`);
  nodeProcess?.stderr?.write(
    `park-solve: seed=${PARK_SEED} increments=${stats.increments} refusals=${stats.refusals} retries=${stats.retries} ` +
      `accommodations=${stats.accommodations} unwinds=${stats.unwinds} deepest-unwind=${stats.deepestUnwind} ` +
      `decision-zero=${stats.decisionZero} worst-attempt=${JSON.stringify(stats.worstAttempt)}\n`,
  );
  const ms = Object.entries(stats.msByFeature)
    .map(([name, value]) => `${name}=${value.toFixed(0)}ms/${stats.piecesByFeature[name] ?? 0}p`)
    .join(' ');
  nodeProcess?.stderr?.write(`park-solve: seed=${PARK_SEED} time/pieces ${ms} cruiser-finish-seams=${cruiserFinishSeams}\n`);
}

/**
 * The decided park as a prebuilt park file — what `scripts/build-parks.mts`
 * writes: the plan (forced if nothing has decided it) and the world phase's
 * decisions, which only exist once a `World` has been built.
 */
export function parkPlanFile(world: WorldDecisions, built: Readonly<Record<string, unknown>>, build?: string): ParkFile {
  return encodeParkFile(
    PARK_SEED_ASKED,
    PARK_RESTART,
    {
      layout: planPart('layout'),
      cruiser: planPart('cruiser'),
      train: planPart('train'),
      slide: planPart('slide'),
      railRaceBars: planPart('railRaceBars'),
      crossings: planPart('crossings'),
      pathGraph: planPart('pathGraph'),
      pathLattice: planPart('pathLattice'),
      planOrder: parkPlanOrder(),
      world,
      built,
    },
    build,
  );
}

