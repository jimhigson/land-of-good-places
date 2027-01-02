import type { GroundClaims } from '../../boot/groundClaims';
import type { Physics } from '../../physics/Physics';
import type { CoasterRoute } from '../coaster/route';
import type { BoothRelocator } from '../stallsFeature';
import type { WorldPhase } from '../worldPhase';
import type { ParkBoundaryOptions } from '../boundary';
import type { Vector3 } from 'three';
import type { SlideLeg } from '../slide/supports';
import type { CruiserPylon } from '../coaster/pylons';
import type { CruiserStationPose, StationRoute, StationWorld } from '../coaster/cruiserStation';
import type { RailSampler } from '../rail/sweptRail';
import type { LevelCrossing } from '../train/crossings';
import type { PlannedFootprint, RealWorldQuery } from '../train/bridgeFootprint';
import type { RouteConnector } from '../NavGrid';
import type { DesireStreets, LaidPaths } from '../pathGraph';

/**
 * **The one port through which build tooling plugs a park solver into the
 * game** (`docs/design/PREBUILT-PARKS.md`).
 *
 * Jim, 24 September 2026: *"there should be no ability to build built into the
 * game as delivered."* The searches and the backtracking driver live in
 * `procgen/`, which nothing in `src/` may import (`check:procgen-boundary`).
 * The game reads a park's decisions from its prebuilt file; the only other way
 * a park can be decided is a solver installed here, and only Node tooling
 * installs one — `scripts/ts-extension-resolver-register.mjs` for scripts,
 * `procgen/install.ts` for tests. The shipped client never does, so when it has
 * no park file the answer is `ParkUnavailable`, never a search.
 */

/** One run of the plan search, as the park sees it. */
export interface PlanSolverRun {
  /** Drive the search to the end, a turn per step. */
  run(): Generator<number, void, void>;
  /** The registry the builders committed into. */
  readonly claims: GroundClaims;
  /** The features placed so far, in ledger order. */
  readonly placedFeatures: readonly string[];
}

/**
 * What the desire paving needs of a `World` still being built: the physics
 * world as the fixed structures left it, the bridges and the castle's
 * connectors (so a walk is routed exactly as the measure routes it), and a way
 * to lay the network again once streets have been added to it.
 */
export interface DesireView {
  readonly physics: Physics;
  readonly bridges: readonly { covers(x: number, z: number): boolean; heightAt(x: number, z: number): number }[];
  readonly routeConnectors: () => readonly RouteConnector[];
  relay(): void;
}

/** What a solver can do for a park that has no park file. */
export interface ParkSolver {
  /** Which triangles of the paths' kerb other paths' paving hides (`procgen/world/kerbCover.ts`). */
  buriedKerb(laid: LaidPaths): number[];
  /**
   * Streets laid where the park's walkers cut across the grass, most-walked
   * first, until most routes are mostly paved, laid and drawn, and recorded
   * as `built.desirePaths` (`procgen/world/desirePaths.ts`).
   */
  desirePaths(view: DesireView): DesireStreets;
  /** A fresh plan search for `PARK_SEED`, decisions written through `parkPlan.ts`'s setters. */
  plan(): PlanSolverRun;
  /** The world phase searched, for a `World` whose park has no park file. */
  worldPhase(
    physics: Physics,
    claims: GroundClaims,
    cruiserRoute: CoasterRoute | null,
    booths: BoothRelocator,
  ): WorldPhase;
  /** Every bridge's footprint, searched against the real, mostly-built collision world. */
  bridgeFootprints(crossings: readonly LevelCrossing[], real: RealWorldQuery): PlannedFootprint[];
  /** Where the slide's legs stand. */
  slideLegs(points: readonly Vector3[], isClear: (x: number, z: number, radius: number) => boolean): SlideLeg[];
  /** Where the Sky Cruiser's station stands, searched against the world as it stands. */
  cruiserStation(
    route: StationRoute,
    /** Where the path that brings her to the station ends. */
    arrive: { readonly x: number; readonly z: number },
    cartHalfWidth: number,
    world: StationWorld,
    plot?: { readonly x: number; readonly z: number },
    /** Where the path from its way out begins, if not there too. */
    leave?: { readonly x: number; readonly z: number },
  ): CruiserStationPose;
  /** Where the Sky Cruiser's pylons stand. */
  cruiserPylons(
    route: RailSampler,
    /** Clear ground in a column `radius` round and `height` tall (a child's height when not given). */
    isClear: (x: number, z: number, radius: number, height?: number) => boolean,
    clearTreesNear: (x: number, z: number, radius: number) => number,
  ): CruiserPylon[];
}

// `var`: read during module cycles, like `parkPlan.ts`'s state.
/* eslint-disable no-var */
var installed: ParkSolver | null = null;
var loader: (() => void) | null = null;
/* eslint-enable no-var */

/* eslint-disable no-var */
var boundary: ((options: ParkBoundaryOptions) => number[]) | null = null;
var boundaryLoader: (() => void) | null = null;
/* eslint-enable no-var */

/**
 * **The boundary's own solver, installed apart from the rest.** The park's
 * edge is first asked about while the game's modules are still loading —
 * sometimes from inside an import cycle — so its search must load without
 * importing a single park module (`procgen/world/boundaryRadii.ts`). A
 * `require()` of the full solver at that moment would re-enter the cycle.
 */
export function installBoundarySolver(solve: (options: ParkBoundaryOptions) => number[]): void {
  boundary = solve;
}

export function setBoundarySolverLoader(load: () => void): void {
  boundaryLoader = load;
}

export function boundarySolver(): ((options: ParkBoundaryOptions) => number[]) | null {
  if (!boundary && boundaryLoader) {
    const load = boundaryLoader;
    boundaryLoader = null;
    load();
  }
  return boundary ?? null;
}

/** Install the solver. Node tooling only. */
export function installParkSolver(solver: ParkSolver): void {
  installed = solver;
}

/**
 * Register a way to install the solver on first need — so a script that never
 * builds a park never loads it, and one that sets its seed in-process first
 * still loads it against that seed.
 */
export function setParkSolverLoader(load: () => void): void {
  loader = load;
}

/** The installed solver, loading it if a loader was registered; null in the game as delivered. */
export function parkSolver(): ParkSolver | null {
  if (!installed && loader) {
    const load = loader;
    loader = null;
    load();
  }
  return installed ?? null;
}
