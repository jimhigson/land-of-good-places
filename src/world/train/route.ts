import { Vector3 } from 'three';
import { PARK_BOUNDARY } from '../boundary';
import { groundRadiusAt, yAtRadius } from '../terrain';
import { groundShaped } from '../hills';
import { type Vec2 } from '../rail/segments';
import { type SolvedRailRoute } from '../rail/generate';
import { NearestSample } from '../../core/nearestSample';

/**
 * Where the park train's track goes.
 *
 * **Grown by the generic rail generator** (`rail/generate.ts`), the same one the
 * Sky Cruiser and the Rail Race use, since 11 August 2026. It lays pieces of
 * track end to end from a vocabulary that *encodes a minimum turn radius*, and
 * validates every piece sample-by-sample against the layout before placing it —
 * so a bend tighter than {@link TRAIN_MIN_TURN_RADIUS} and a piece that crosses
 * a stall are both things the search cannot return, rather than things a later
 * check has to catch.
 *
 * ### What this replaced, and why
 *
 * The route used to be a bespoke **radius-per-bearing profile**: 360 spokes,
 * relaxed, snapped into the free radial gaps between obstacles, then built as a
 * Catmull-Rom through control points every 5°. It failed two ways, both visible
 * on the canonical seed (measured):
 *
 * - **No curvature constraint at all.** A sharp radial dip between two control
 *   bearings produced a **0.60 m** bend — a hairpin tighter than one carriage.
 * - **The snap-between-control-points hop.** `snapToFree` was memoryless, so the
 *   profile could sit in one free interval at one 5° bearing and a different one
 *   at the next, and the spline interpolated *straight through the obstacle
 *   between them* — the train ran 0.31 m from the Rail Racer booth's centre and
 *   through the middle of the Water Fight ride. The old code's own comments
 *   flagged this as known and unfixed ("removes the temptation, not the
 *   capability").
 *
 * The generic solver has neither failure mode by construction: avoidance is a
 * precondition of a piece existing, and the curve it ships *is* the validated
 * cubics (this class keeps the `SolvedRailRoute` as its source of truth rather
 * than resampling it into a spline, so there is no rebuild sag to lose radius to
 * either — unlike `CoasterRoute`, which does resample and pays a headroom for
 * it).
 *
 * ### Why it is still solved synchronously at module load
 *
 * Unchanged, and load-bearing: every ride's route is solved from the layout
 * alone, before a scene object exists, because `paths.ts` needs each ride's exit
 * to build the walk graph and cannot wait for a scene. `solveRailRoute` is
 * synchronous, so `TRAIN_PLAN` (in `plan.ts`) gets a finished centre line the
 * same way it always did — `Scenery` keeps trees off it, the path graph gets a
 * node per station, and `ParkTrain` simply builds it.
 */

/**
 * Half the track's width plus a little. The train is 1.5 m across the buffers;
 * this is what a collider is "inside the train" within, and the number the
 * procgen invariant holds every plot and stall to. Exported (see `train/index`).
 */
export const TRACK_CLEARANCE = 1.3;

/** Drives {@link trainRouteSearch} straight through — the non-pre-warmed cadence. */

/** The solved loop, and everything the train and the stations ask of it. */
export class TrainRoute {
  readonly length: number;

  /** Smallest gap between the centre line and the boundary wall. For reporting. */
  readonly minClearance: number;

  /**
   * What the loop search actually cost — start poses offered, which one won,
   * restarts, backtracks (`rail/generate.ts`'s {@link SolveReport}).
   *
   * Exposed for `scripts/measure-train-solve-budget.mts` (#427): growing the
   * loop from a chosen crossing pose trades a ring of 96 candidate rim
   * bearings for a handful of interior ones, and `budgets.restarts` comes
   * straight from `startPoses.length` — so whether that starves the search is
   * a question about these numbers, and they were not readable from outside.
   */
  readonly solveReport: SolvedRailRoute['report'];

  private readonly solved: SolvedRailRoute;
  private beds: Float64Array | null = null;
  private bedsFor = -1;
  private readonly nearest: NearestSample;
  private readonly sampleDistance: Float64Array;
  private readonly scratch = new Vector3();
  private readonly scratch2: Vec2 = { x: 0, z: 0 };

  /**
   * The searched loop this route was built from — what a prebuilt park
   * (`world/prebuilt/parkFile.ts`) writes down, so that it can hand the same
   * loop back to this constructor and get the same route.
   */
  get solvedRoute(): SolvedRailRoute {
    return this.solved;
  }

  /** The loop as columns a metre or so apart: what `gentleGround.ts` measures its climb along. */
  flatLine(): [number, number][] {
    return Array.from({ length: Math.ceil(this.length) + 1 }, (_unused, d): [number, number] => {
      const { x, z } = this.flatPointAt(Math.min(d, this.length), { x: 0, z: 0 });
      return [x, z];
    });
  }

  /** Built from the loop the park's driver decided (`parkPlan.ts`'s train builder); never solves itself. */
  constructor(solved: SolvedRailRoute) {
    this.solved = solved;
    this.solveReport = this.solved.report;
    this.length = this.solved.length;

    // A lookup table for "where along the loop is this point?" — used to place
    // the stations and to send a child to the nearest one.
    const samples = 720;
    const sampleX = new Float64Array(samples);
    const sampleZ = new Float64Array(samples);
    this.sampleDistance = new Float64Array(samples);
    const p: Vec2 = { x: 0, z: 0 };
    let worstWall = Infinity;
    for (let i = 0; i < samples; i += 1) {
      const distance = (i / samples) * this.length;
      this.solved.pointAt(distance, p);
      sampleX[i] = p.x;
      sampleZ[i] = p.z;
      this.sampleDistance[i] = distance;
      const wall = PARK_BOUNDARY.distanceToEdge(p.x, p.z);
      if (wall < worstWall) worstWall = wall;
    }
    this.nearest = new NearestSample(sampleX, sampleZ);
    this.minClearance = worstWall;
  }

  /** Position on the centre line, `distance` metres along. Wraps both ways. */
  pointAt(distance: number, target = this.scratch): Vector3 {
    const p = this.solved.pointAt(this.wrap(distance), this.scratch2);
    return target.set(p.x, yAtRadius(p.x, p.z, this.bedRadiusAt(this.wrap(distance))), p.z);
  }

  /**
   * **How far from the planet's centre the bed is, `distance` along**: the
   * ground's own height there, eased over a couple of metres, because the
   * ground is laid in flat triangles and a train that followed each would nod
   * at every edge.
   */
  private bedRadiusAt(distance: number): number {
    if (this.beds === null || this.bedsFor !== groundShaped()) {
      this.bedsFor = groundShaped();
      const count = Math.max(8, Math.round(this.length));
      let radii = Array.from({ length: count }, (_, i) => {
        const p = this.solved.pointAt((i / count) * this.length, { x: 0, z: 0 });
        return groundRadiusAt(p.x, p.z);
      });
      for (let pass = 0; pass < 2; pass += 1) {
        const last = radii;
        radii = last.map((r, i) => (r * 2 + (last[(i + 1) % count] as number) + (last[(i + count - 1) % count] as number)) / 4);
      }
      this.beds = Float64Array.from(radii);
    }
    const n = this.beds.length;
    const at = (distance / this.length) * n;
    const i = Math.floor(at);
    const t = at - i;
    const of = (k: number): number => (this.beds as Float64Array)[(i + k + n) % n] as number;
    // Catmull-Rom, so the slope has no corners either.
    const a = of(-1);
    const b = of(0);
    const c = of(1);
    const d = of(2);
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  }

  /**
   * The same centre-line point, ground-plane only — no `terrainHeight`.
   *
   * `paths.ts`'s `railInfoAt` asks "where is the rail near (x, z)?" thousands
   * of times while the walk graph solves, and it only ever reads `.x`/`.z` —
   * but {@link pointAt} pays for a `terrainHeight` sample (a boundary spline
   * walk) to fill in a `y` nobody looks at. Measured 25.7 ms of the paths
   * solve's single main-thread block (`check:park-boot`, 2026-08-24) spent
   * exactly there.
   */
  flatPointAt(distance: number, target: Vec2): Vec2 {
    return this.solved.pointAt(this.wrap(distance), target);
  }

  /** Unit tangent, pointing the way the train travels. Horizontal. */
  tangentAt(distance: number, target = new Vector3()): Vector3 {
    const t = this.solved.tangentAt(this.wrap(distance), this.scratch2);
    return target.set(t.x, 0, t.z).normalize();
  }

  /** Distance along the loop of the point nearest (x, z). */
  distanceNear(x: number, z: number): number {
    return this.sampleDistance[this.nearest.indexOf(x, z)] ?? 0;
  }

  /** Folds any distance into [0, length). */
  wrap(distance: number): number {
    const wrapped = distance % this.length;
    return wrapped < 0 ? wrapped + this.length : wrapped;
  }

  /**
   * Signed gap from `from` to `to` going *forwards*, in metres. Always in
   * [0, length), so "how far to the next stop" never comes back negative.
   */
  forwardGap(from: number, to: number): number {
    return this.wrap(to - from);
  }
}
