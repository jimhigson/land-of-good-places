import { CRUISER_SEED, type CoasterSeed, type PlannedCoaster } from '../../../src/world/coaster/planned';
import { type CoasterBriefs, CoasterRoute, type CoasterRouteOptions } from '../../../src/world/coaster/route';
import { coasterProfile, coasterProfileSearch, coasterRouteBriefs, coasterRouteBriefSearch, solveCruiserRoute, stationStopOf } from './route';

// The retry ladder, re-exported so `boot/parkGeneration.ts` (which imports
// this module lazily, by design) can drive the SAME policy generator the
// constructor drives — one owner, two cadences. See its doc in `route.ts`.
export { cruiserRouteSearch } from './route';
import type { SolvedRailRoute } from '../../../src/world/rail/generate';
import { PARK_SEED } from '../../../src/world/parkManifest';
import { Rng } from '../../../src/core/mathUtils';
import { cruiserStationExit } from './stationExit';

function planCoaster(seed: CoasterSeed, avoid: CoasterRoute | null): PlannedCoaster {
  const options: CoasterRouteOptions = {
    salt: seed.routeSalt,
    stationPlotId: seed.stationPlotId,
    avoid,
    ...(seed.outerRadius !== undefined ? { outerRadius: seed.outerRadius } : {}),
    ...(seed.desiredLength !== undefined ? { desiredLength: seed.desiredLength } : {}),
  };
  // The loop the `CoasterRoute` constructor used to search for itself when
  // handed no plan — searched here now, because the game's `CoasterRoute`
  // never searches (`docs/design/PREBUILT-PARKS.md`).
  const rng = new Rng(PARK_SEED ^ options.salt);
  const plan = solveCruiserRoute(coasterRouteBriefs(options, rng));
  const profile = coasterProfile(plan, rng, stationStopOf(plan));
  const route = new CoasterRoute({ plan, profile });
  const { exitX, exitZ } = cruiserStationExit();
  return { name: seed.name, route, exitX, exitZ };
}

/**
 * **The cruiser's options, in one place, so both cadences solve the same ride.**
 *
 * `planCoaster` used to build these inline. They are named now because the
 * pre-warmed path needs the *identical* options object to build the identical
 * brief — two hand-kept copies of "which stall, which salt, how long" is exactly
 * the two-definitions-of-one-thing bug this repo keeps paying for.
 */
export function cruiserOptions(): CoasterRouteOptions {
  return {
    salt: CRUISER_SEED.routeSalt,
    stationPlotId: CRUISER_SEED.stationPlotId,
    avoid: null,
    ...(CRUISER_SEED.outerRadius !== undefined ? { outerRadius: CRUISER_SEED.outerRadius } : {}),
    ...(CRUISER_SEED.desiredLength !== undefined
      ? { desiredLength: CRUISER_SEED.desiredLength }
      : {}),
  };
}

/** What a sliced driver needs to search the cruiser and then finish it. */
export interface CruiserSearchStart {
  readonly briefs: CoasterBriefs;
  /**
   * The stream {@link coasterRouteBriefs} advanced building those briefs.
   *
   * Carried to {@link finishCruiserPlan} rather than rebuilt there — see
   * `CoasterRoute`'s constructor for why re-deriving it would be both slower
   * and a second definition of the same thing.
   */
  readonly rng: Rng;
}

/**
 * Everything the sliced driver needs to begin. Pure, and safe to call twice.
 *
 * ~20 ms, nearly all of it `stationPoses` filtering 762 candidate stations, so
 * the driver builds it once on the frame the search starts — the same treatment
 * `slide/solve.ts`'s door and pit poses get.
 */
export function cruiserBriefs(): CruiserSearchStart {
  const search = cruiserStartSearch();
  for (;;) {
    const step = search.next();
    if (step.done) return step.value;
  }
}

/**
 * {@link cruiserBriefs}, a ring of candidate stations at a time.
 *
 * ~19 ms of the ~20 ms is `boundary.distanceToEdge`, asked seven times for each
 * of 704 candidate spots — one indivisible lump that overran
 * `check:park-boot`'s per-frame ceiling on its own. It is sliced with the same
 * mechanism as the searches either side of it rather than the ceiling being
 * moved: eleven yields, ~1.8 ms apiece.
 */
export function* cruiserStartSearch(
  /** The park driver's retry stream; omitted, the search the park always made. */
  retryRng?: Rng,
): Generator<number, CruiserSearchStart, void> {
  const options = cruiserOptions();
  const rng = retryRng ?? new Rng(PARK_SEED ^ options.salt);
  const briefs = yield* coasterRouteBriefSearch(options, rng);
  return { briefs, rng };
}

/**
 * Turns a route somebody else searched into the finished plan.
 *
 * The counterpart of `slide/solve.ts`'s `finishSlidePlan`: everything after the
 * search — the height profile, the station and castle carves, the vertical
 * repair, and the exit hunt — done from an already-solved plan view. Measured at
 * ~10 ms, so it runs in one slice; it was never the expensive half.
 */
export function finishCruiserPlan(solved: SolvedRailRoute, rng: Rng): PlannedCoaster {
  const search = finishCruiserPlanSearch(solved, rng);
  for (;;) {
    const step = search.next();
    if (step.done) return step.value;
  }
}

/**
 * {@link finishCruiserPlan}, a repair pass at a time.
 *
 * **This is the block CI actually failed on.** As one call it measured 18.9 ms
 * on an M4 Pro and 54.6 ms on CI's hardware, against a 24 ms ceiling — the
 * vertical repair rebuilds the whole curve ten times and never converged early,
 * with no yield anywhere inside it. `coasterProfileSearch` yields per pass.
 *
 * `cruiserStationExit` stays un-sliced deliberately: it is a bounded ring
 * search well under a millisecond, and slicing work that already fits buys
 * nothing but places for a bug to hide.
 */
export function* finishCruiserPlanSearch(
  solved: SolvedRailRoute,
  rng: Rng,
): Generator<number, PlannedCoaster, void> {
  const profile = yield* coasterProfileSearch(solved, rng, stationStopOf(solved));
  const route = new CoasterRoute({ plan: solved, profile });
  const { exitX, exitZ } = cruiserStationExit();
  return {
    name: CRUISER_SEED.name,
    route,
    exitX,
    exitZ,
  };
}

/** Solves the cruiser start to finish, right now — the cadence CI takes. */
export function planCruiser(): PlannedCoaster {
  return planCoaster(CRUISER_SEED, null);
}
