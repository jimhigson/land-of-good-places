import { registerPlanCache } from '../../boot/planCaches';

import { COASTER_PLANS } from '../coaster/plan';
import { Vector3 } from 'three';
import { BUILDING_CENTRE_X, BUILDING_CENTRE_Z, worldToCastle } from '../building/layout';
import { BUILDING_HALF_X, BUILDING_HALF_Z } from '../../core/constants';
import { drawnOnSphere, railFrameAt, type RailFrame } from '../rail/sweptRail';
import { crossSection } from '../coaster/clearance';
import { cartEnvelopePoint } from '../coaster/cart';
import { liftFromGround, terrainHeight, unplaceFromSphere } from '../terrain';
import { type SolvedRailRoute } from '../rail/generate';
/**
 * **The ginormous slide as decided** — the plan's type, its speed, and the
 * clearance questions its legs ask of the finished park. Shared by the game
 * (which reads a slide from the park file) and `procgen/` (which searches
 * for one).
 */
/**
 * Half-width of chute to keep clear of things. The trough is ±0.95 m plus rails.
 *
 * Exported because the hole in the wall is derived from it (see
 * {@link SLIDE_DOOR_HALF_WIDTH}) and `test/procgen/invariants.ts` asks whether
 * the chute that was built actually fits through the hole that was cut.
 */
export const CORRIDOR_RADIUS = 1.45;

/**
 * **How fast a rider goes down the ginormous slide, about**, in metres per
 * second: what the ride's shots and the slide's comfort are planned for.
 *
 * Not her speed — she slides as a body the physics moves
 * (`slide/SlideBody.ts`), gathering pace down the drop from the push she sets
 * off with, and comes out of the mouth at whatever speed the chute gave her.
 * Measured on parks 2, 5 and 10: a 16 s ride, 4 m/s along the level top, 7–8.5
 * m/s at the fastest. This is the figure the plan works to, near the middle of
 * that. The little helter-skelter indoors keeps its own `SLIDE_SPEED` (12 m/s).
 */
export const GIANT_SLIDE_SPEED = 6.5;


/**
 * Is the world point `(x, y, z)` inside the facade's own footprint, padded by
 * `radius`? `y` defaults to the ground in that column, for a question asked on
 * the ground (a landing, an exit, a leg's foot).
 *
 * Asked in the castle's own axes, of the castle as drawn (`worldToCastle`): it
 * is bent onto the planet about its centre, so its metres run along the ground
 * and its walls stand on the local up. Read as a box round the centre in plan,
 * the footprint came out 0.8 m short across a castle 70 m out, and a chute 14 m
 * up was measured against the castle's foot, 5 m from where its walls are drawn
 * at that height.
 */
export function insideCastle(x: number, z: number, radius: number, y = terrainHeight(x, z)): boolean {
  // The plan offset reads the castle's own metres short (by the lean's cosine)
  // and a point `y` up stands out from its column by its height times the lean,
  // so it settles "outside" only past both.
  const slack = CASTLE_PLAN_SLACK + Math.max(0, y - terrainHeight(x, z)) * 0.7;
  if (Math.abs(x - BUILDING_CENTRE_X) > BUILDING_HALF_X + radius + slack) return false;
  if (Math.abs(z - BUILDING_CENTRE_Z) > BUILDING_HALF_Z + radius + slack) return false;
  return insideCastleLocal(worldToCastle(_castleProbe.set(x, y, z), _castleProbe), radius);
}

/** {@link insideCastle} of a point already in the castle's own axes. */
export function insideCastleLocal(local: Readonly<Vector3>, radius: number): boolean {
  return Math.abs(local.x) < BUILDING_HALF_X + radius && Math.abs(local.z) < BUILDING_HALF_Z + radius;
}

/** Metres past its own-metres reach a plan offset from the castle's centre may still be the castle: the lean's cosine at its far corner, 110 m out. */
const CASTLE_PLAN_SLACK = 3;
const _castleProbe = new Vector3();


/**
 * Would a post standing at (x, z) between `fromY` and `toY` run through the
 * Sky Cruiser?
 *
 * A support is a *column*, not a point: the slide passes over the coaster, so
 * a leg dropped straight down from that stretch is the obvious way to spear it.
 * Tested against the whole height the post occupies rather than against the
 * chute's height at the top of it.
 */
export function cruiserCrossesColumn(
  x: number,
  z: number,
  fromY: number,
  toY: number,
): boolean {
  const low = Math.min(fromY, toY);
  const high = Math.max(fromY, toY);
  for (const point of CRUISER_LINE()) {
    const dx = point.x - x;
    const dz = point.z - z;
    if (dx * dx + dz * dz > CRUISER_OVERLAP * CRUISER_OVERLAP) continue;
    if (point.y > low - CRUISER_AIR && point.y < high + CRUISER_AIR) return true;
  }
  return false;
}


/**
 * Metres between the drawn car's sampled positions along the loop, for
 * {@link carSweepsColumn}.
 */
const CAR_SWEEP_STEP = 0.5;

function drawnCar(): Float64Array {
  if (drawnCarPoints) return drawnCarPoints;
  const route = COASTER_PLANS.cruiser.route;
  const drawn = drawnOnSphere(route);
  const section = crossSection();
  const frame: RailFrame = {
    position: new Vector3(),
    forward: new Vector3(),
    side: new Vector3(),
    up: new Vector3(),
  };
  const out: number[] = [];
  const point = new Vector3();
  const flat = new Vector3();
  for (let d = 0; d < route.length; d += CAR_SWEEP_STEP) {
    railFrameAt(drawn, d, frame);
    for (const [lateral, rise] of section) {
      cartEnvelopePoint(frame, lateral, rise, point);
      // Back into the flat frame a leg stands from (`supports.ts`): a leg is
      // the planet's radial over its foot, and so is every point this maps to
      // that foot.
      unplaceFromSphere(point, flat);
      out.push(flat.x, flat.y, flat.z);
    }
  }
  drawnCarPoints = Float64Array.from(out);
  return drawnCarPoints;
}


/**
 * The most any point of the car's surface can be from its nearest sample: half
 * a {@link CAR_SWEEP_STEP} along the loop, and half the widest gap between
 * neighbouring cross-section points across and up it (0.75 m and 0.85 m).
 */
const CAR_SAMPLE_PAD = Math.hypot(CAR_SWEEP_STEP / 2, 0.75 / 2, 0.85 / 2);


/**
 * **Would the Sky Cruiser's drawn car pass through a post of `radius` standing
 * at (x, z) from `bottomY` to `topY`?** — a post stood on the local up from
 * that foot (`supports.ts`, through `placeOnSphere`), so (x, z) and the heights
 * are the flat frame's, and so is every car point it is asked against: each is
 * taken back to the foot of the planet's radial through it
 * (`unplaceFromSphere`), which is the leg's own axis when they meet.
 *
 * {@link cruiserCrossesColumn} asks the question of the route's *flat* centre
 * line, and the ride is drawn leant onto the sphere — the car's top swings
 * sideways by its height times the lean, a third of a metre and more out where
 * the slide lands. On seed 131 (#663) that let a leg stand 2.12 m from the flat
 * line and the car still ran through it (`the Sky Cruiser flies clear of the
 * whole park`). This asks of the car that is drawn, the same sweep the invariant
 * makes, padded by {@link CAR_SAMPLE_PAD} so the sampling cannot step past a
 * post.
 */
export function carSweepsColumn(
  x: number,
  z: number,
  bottomY: number,
  topY: number,
  radius: number,
): boolean {
  const points = drawnCar();
  const reach = radius + CAR_SAMPLE_PAD;
  const reach2 = reach * reach;
  const low = Math.min(bottomY, topY) - CAR_SAMPLE_PAD;
  const high = Math.max(bottomY, topY) + CAR_SAMPLE_PAD;
  for (let i = 0; i < points.length; i += 3) {
    const dx = (points[i] as number) - x;
    if (dx > reach || dx < -reach) continue;
    const dz = (points[i + 2] as number) - z;
    if (dz > reach || dz < -reach) continue;
    if (dx * dx + dz * dz > reach2) continue;
    const y = points[i + 1] as number;
    if (y >= low && y <= high) return true;
  }
  return false;
}


export interface PlannedSlide {
  readonly name: string;
  /** The solved plan-view centre line, for measuring and for tests. */
  readonly route: SolvedRailRoute;
  /** The chute's centre line in world space, ready for `SlideRide`. */
  readonly points: readonly Vector3[];
  /** Where a rider is put down (GAME_DESIGN.md's EXIT rule). */
  readonly exitX: number;
  readonly exitZ: number;
  /** Height at the top of the chute, and at its mouth over the pit. */
  readonly startY: number;
  readonly endY: number;
  /**
   * Where the chute crosses the facade's south wall plane, in facade-local x,
   * as a span the width of the chute. **Diagnostic only — this cuts nothing.**
   *
   * Measured off the solved route rather than the offered poses, so it is a fair
   * record of where the ride leaves, and `measure:slide-fingerprint` prints it
   * to prove the route has not moved. But it is not a description of the
   * building: the slide crosses this plane *above* the castle, clearing the
   * battlements by 3.44 m under its own floor, so there is no opening in the
   * masonry and none is wanted. The `ShellPlan.slideGap` field these used to
   * feed was dead on both readers and has been deleted.
   * `theGinormousSlideLeavesOverTheBattlements` is what holds that air open.
   */
  readonly facadeDoorMinX: number;
  readonly facadeDoorMaxX: number;
  /** The gap in the interior roof parapet you walk out through, interior-local. */
  readonly roofDoorMinX: number;
  readonly roofDoorMaxX: number;
  /** Where a child stands on the interior roof terrace to board, interior-local. */
  readonly entryX: number;
  readonly entryZ: number;
}

/**
 * Air kept between the chute and the Sky Cruiser's centre line.
 *
 * Decision 4's rail-over-rail figure, and the same number
 * `test/procgen/invariants.ts` holds the rides to.
 *
 * This is a *derived* constraint, deliberately. The Sky Cruiser is being routed
 * through the castle by another engineer, and the honest way for two rides to
 * stay out of each other's way is not for either to hard-code the other's
 * numbers — that is precisely the mistake that produced #118. The slide asks
 * the cruiser's solved route where it actually is and routes around whatever it
 * finds, so it stays correct when that route changes.
 */
export const CRUISER_AIR = 5.5;


/**
 * How close the two must be **horizontally** before that air is owed at all.
 *
 * The sum of the two rides' half-widths: this chute's {@link CORRIDOR_RADIUS}
 * and the coaster cart's 0.75 m. Two rides side by side with their edges apart
 * are not passing over one another and owe each other nothing; the 5.5 m is
 * *air over*, for where one genuinely crosses above the other.
 *
 * This mirrors what `test/procgen/invariants.ts` already asserts of the Rail
 * Race over the railway — it gates on the two being within `TRACK_CLEARANCE * 2`
 * (2.6 m) horizontally and only then demands `RAIL_OVER_RAIL` of height.
 *
 * Getting this wrong is not a rounding error, it decides whether the ride
 * exists. Demanding 5.5 m of air across a 7.2 m horizontal band — tried first,
 * and wrong — walls off the entire corridor between the castle and the ball
 * pit, because the cruiser crests at 10.71 m and the slide starts at 14.84 m,
 * so it is only ever 4.13 m above the coaster at its highest and could never
 * pass over it anywhere. The slide became unsolvable for a clearance nobody
 * required.
 */
export const CRUISER_OVERLAP = CORRIDOR_RADIUS + 0.75;


/**
 * The Sky Cruiser's centre line, flattened to plain numbers once.
 *
 * `CoasterRoute.nearestPoint` walks its whole length evaluating a Catmull-Rom
 * spline, and allocates two vectors doing it. The search asks about clearance
 * for every sample of every candidate piece — over a million times — and that
 * alone took a solve to 225 seconds. Sampling the coaster once here and
 * scanning plain numbers is the same curve read the same way, just not read
 * again for every question asked about it.
 */
const CRUISER_SAMPLE_SPACING = 1.5;


export function cruiserlineNow() {
    const route = COASTER_PLANS.cruiser.route;
    const samples: { x: number; y: number; z: number }[] = [];
    const probe = new Vector3();
    for (let d = 0; d < route.length; d += CRUISER_SAMPLE_SPACING) {
      route.pointAt(d, probe);
      samples.push({ x: probe.x, y: probe.y, z: probe.z });
    }
    return samples;
  }

/** Memoised, and forgotten when the park's driver re-decides what it derives from. */
export function CRUISER_LINE(): ReturnType<typeof cruiserlineNow> {
  return (CRUISER_LINE_MEMO ??= cruiserlineNow());
}

/**
 * **The same centre line, as drawn** — each sample stood up along the local up
 * at its own column (`liftFromGround`, the position `drawnOnSphere` draws the
 * rails at), in world `x`, `y`, `z`.
 *
 * {@link CRUISER_LINE} is the route's own frame — a ground column and a height
 * over it — which is what a leg standing on its radial asks about
 * ({@link cruiserCrossesColumn}). The chute's search asks in world space (its
 * route is the drawn chute's world `x`, `z` and `y`), and against the route's
 * frame a cruiser point 6 m up stood 2-5 m sideways and 0.4 m high of where
 * the car is drawn on the bigger park.
 */
export function CRUISER_DRAWN_LINE(): ReturnType<typeof cruiserlineNow> {
  return (CRUISER_DRAWN_LINE_MEMO ??= CRUISER_LINE().map((point) => {
    // flat-ok: the route's own frame keeps a height h over its column as y = terrainHeight + h, so this is h exactly, stood up along the local up
    liftFromGround(point.x, point.z, point.y - terrainHeight(point.x, point.z), _drawnLinePoint);
    return { x: _drawnLinePoint.x, y: _drawnLinePoint.y, z: _drawnLinePoint.z };
  }));
}
let CRUISER_DRAWN_LINE_MEMO: ReturnType<typeof cruiserlineNow> | null = null;
const _drawnLinePoint = new Vector3();


/**
 * **The Sky Cruiser's car as it is drawn**, sampled once: the cross-section
 * points `coaster/clearance.ts` sweeps (`crossSection`), placed with the same
 * `drawnOnSphere` + `railFrameAt` + `cartEnvelopePoint` that sweep uses, every
 * {@link CAR_SWEEP_STEP} metres — then each taken back to the flat frame
 * (`unplaceFromSphere`) a slide leg is stood from. `x, y, z` triples.
 *
 * Built lazily: only the slide's legs ask, once the chute is planned.
 */
export let drawnCarPoints: Float64Array | null = null;
// Derived from a decision the park's driver may unwind: forgotten with it.
registerPlanCache(() => {
  drawnCarPoints = null;
});

/**
 * **The ginormous slide, as a plan.**
 *
 * Solved at module load from the park layout alone, exactly like
 * `coaster/plan.ts` and `train/plan.ts` — `paths.ts` needs this ride's exit to
 * be a node in the walk graph before any scene object exists.
 *
 * ### What was wrong with it before (#118)
 *
 * The slide was twelve hand-authored **absolute world coordinates**. The castle
 * moves per seed; those numbers did not. On the canonical seed eight of the
 * twelve sat inside the castle's own footprint, including the first and the
 * last, and the last one landed behind a solid wall segment — so a six-year-old
 * finished the ride sealed inside the tower with no way out.
 *
 * Nothing here is a coordinate anyone typed. The start is derived from the
 * facade's slide door, the end from the ball pit, and the shape between them
 * from the shared rail generator. Move the castle and the slide moves with it.
 *
 * ### Why it is an open route
 *
 * Every other rail ride here is a loop that returns to its station. A slide is
 * the one ride that manifestly does not: you get on at the top and you are
 * somewhere else at the bottom. That is why `rail/generate.ts` grew open-route
 * support, and why an open brief must name its `endPoses` — "where does this
 * ride put you down" is the exact question #118 was the answer going wrong.
 */


export let CRUISER_LINE_MEMO: ReturnType<typeof cruiserlineNow> | null = null;
registerPlanCache(() => {
  CRUISER_LINE_MEMO = null;
  CRUISER_DRAWN_LINE_MEMO = null;
});
