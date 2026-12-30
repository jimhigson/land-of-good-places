import { CatmullRomCurve3, Vector3 } from 'three';
import { angleDelta } from '../../core/mathUtils';
import { edgeRadiusAt, PARK_BOUNDARY } from '../boundary';
import { groundRadiusAt } from '../terrain';

/**
 * **Where the balloon goes** — Jim, 19 Dec 2026: *"ride at a low altitude
 * around the park, giving views of the park all over, and passing somewhat over
 * the park bounds"*, and 26 Dec: *"it should have waypoints to aim for on a
 * route, but use real physics to move around them"*.
 *
 * These are the waypoints, each with a height. In plan they lie round a loop
 * that starts and ends over the launch deck and swings three times out past the
 * park's wall and three times back in towards the middle, so every part of the
 * park passes under or beside the basket. In height it climbs to
 * {@link CRUISE_HEIGHT} wherever that is clear, and goes over anything taller,
 * measured off the park as built ({@link ObstacleTops}) and never from a list of
 * what the park is supposed to contain.
 *
 * What flies it is `BalloonFlight.ts`: nothing here moves anything.
 *
 * Up is the planet's up (`world/terrain.ts`): every height here is along it.
 */

/**
 * Height of the basket's bottom over the ground on open stretches, metres: high
 * over the park — Jim, 25 Dec 2026: *"Make the hot air baloon go higher so that
 * the falling lasts longer"*. It was 14.
 */
export const CRUISE_HEIGHT = 36;
/** How high it goes straight up off the deck, metres, before the wind takes it, still climbing: over the trees. */
export const SETS_OFF_AT = 14;
/** How steadily it climbs from there to its cruise, metres up per metre along. */
const CLIMB = 0.32;
/** The least air between the basket's bottom and anything under or beside it, metres. */
export const CLEARANCE = 4;
/** How wide a band either side of the balloon is kept clear, metres: the envelope's radius and a margin. */
export const SWEEP_RADIUS = 7.5;
/** How far the wind may carry it off the straight way between two waypoints, metres: the band measured is this much wider. */
export const DRIFT = 5;
/** …and how far under the height it wants the pilot may let it sag, metres: asked for on top. */
export const SAG = 3;
/** The steepest it is asked to climb, metres up per metre along. */
const GRADE = 0.3;
/** …and to come down, on its way home too: a balloon let go cold to sink faster is slow to catch again. */
const DOWN = 0.2;
/** How far out past the park's wall the loop swings, metres — "somewhat over the park bounds". */
export const OUT_PAST_THE_WALL = 9;
/** How far in towards the middle the loop comes, as a share of the park's radius on that bearing. */
const IN_TOWARDS_THE_MIDDLE = 0.54;
/** Bearings of the loop's points from the deck's own, degrees: out, in, out, in, out — and home. */
const OUT_BEARINGS = [50, 170, 290] as const;
const IN_BEARINGS = [110, 230] as const;
/** Between two waypoints, metres, about; and between two places its way is measured. */
const APART = 18;
const STEP = 2;
/** How many waypoints either way the ground is looked at for a hill to cruise over. */
const HILLS_NEAR = 2;

/**
 * **The highest thing near a point, as built**: the top of the tallest thing
 * within `radius` of `(x, z)`, as its radius from the planet's centre
 * (`planetRadiusAt`), or `-Infinity` where there is nothing but ground. The
 * route's one question about the park; compared only with another radius
 * (`groundRadiusAt`), never with a world `y`.
 */
export interface ObstacleTops {
  topNear(x: number, z: number, radius: number): number;
  /**
   * The same, for a body coming down through the air rather than a balloon
   * flying along it: what she would come down on or into. Leaves out the one
   * solid nobody can see — the park edge's leash (`parkEdgeLeash.ts`), a wall
   * 30 m tall that keeps feet in the park and that a parachute floating in
   * over the wall is not standing on (`parachute.ts`).
   */
  topUnder(x: number, z: number, radius: number): number;
  /** Do a big ride's cars pass over any of the ground within `radius` of (x, z)? */
  underRide(x: number, z: number, radius: number): boolean;
}

/** Somewhere to aim for. */
export interface Waypoint {
  readonly x: number;
  readonly z: number;
  /** The basket's bottom over the ground here, metres. */
  readonly height: number;
}

export interface BalloonRoute {
  /** The deck's middle, and its top over the ground there: where it lifts off and lands. */
  readonly deck: Waypoint;
  /** Round the park and home, over the deck last. */
  readonly waypoints: readonly Waypoint[];
  /** Metres round, in plan. */
  readonly length: number;
}

export function planRoute(deckX: number, deckZ: number, deckHeight: number, obstacles: ObstacleTops): BalloonRoute {
  const curve = loopThrough(deckX, deckZ);
  const length = curve.getLength();
  const legs = Math.max(8, Math.round(length / APART));
  const steps = Math.max(2, Math.round(length / legs / STEP));
  const points = curve.getSpacedPoints(legs);
  // What each leg needs, as the straight line it is flown.
  const needs = Array.from({ length: legs }, (_, leg) => {
    const a = points[leg]!;
    const b = points[leg + 1]!;
    let need = 0;
    for (let i = 0; i <= steps; i += 1) {
      const x = a.x + ((b.x - a.x) * i) / steps;
      const z = a.z + ((b.z - a.z) * i) / steps;
      const top = obstacles.topNear(x, z, SWEEP_RADIUS + DRIFT);
      if (Number.isFinite(top)) need = Math.max(need, top - groundRadiusAt(x, z) + CLEARANCE + SAG);
    }
    return need;
  });
  const apart = length / legs;
  // How far the ground here is up a hill from the deck's: what it climbs is the hill's rise and its own together.
  const uphill = points.map(({ x, z }) => groundRadiusAt(x, z) - groundRadiusAt(deckX, deckZ));
  const climbs = points.map((_, i) => {
    const fromTheDeck = Math.min(i * CLIMB, (legs - i) * DOWN) * apart;
    // Level over the hollows: its cruise is over the highest ground near, not up and down with every hill.
    const cruise = CRUISE_HEIGHT + Math.max(...uphill.slice(Math.max(0, i - HILLS_NEAR), i + HILLS_NEAR + 1)) - uphill[i]!;
    const height = Math.min(cruise, SETS_OFF_AT + fromTheDeck - uphill[i]!);
    // High enough for the leg either side, so that every place on the way between two is.
    return Math.max(height, needs[i - 1] ?? 0, needs[i] ?? 0) + uphill[i]!;
  });
  // In good time for a tower, and down from it no faster.
  for (let i = 1; i < climbs.length; i += 1) climbs[i] = Math.max(climbs[i]!, climbs[i - 1]! - DOWN * apart);
  for (let i = climbs.length - 2; i >= 0; i -= 1) climbs[i] = Math.max(climbs[i]!, climbs[i + 1]! - GRADE * apart);
  const waypoints = points.map(({ x, z }, i) => ({ x, z, height: climbs[i]! - uphill[i]! }));
  return { deck: { x: deckX, z: deckZ, height: deckHeight }, waypoints, length };
}

/** The place `metres` along the straight ways between the waypoints, in plan. */
export function placeAlong(route: BalloonRoute, metres: number): { x: number; z: number } {
  const { waypoints } = route;
  let left = Math.max(0, metres);
  for (let i = 1; i < waypoints.length; i += 1) {
    const a = waypoints[i - 1]!;
    const b = waypoints[i]!;
    const long = Math.hypot(b.x - a.x, b.z - a.z);
    if (left <= long || i === waypoints.length - 1) {
      const k = Math.min(1, left / Math.max(1e-6, long));
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
    }
    left -= long;
  }
  return { x: route.deck.x, z: route.deck.z };
}

/** How far the way turns over the next `long` metres, radians. */
export function bendAhead(route: BalloonRoute, metres: number, long: number): number {
  const a = placeAlong(route, metres);
  const b = placeAlong(route, metres + 1);
  const c = placeAlong(route, metres + long);
  const d = placeAlong(route, metres + long + 1);
  return Math.abs(angleDelta(Math.atan2(b.x - a.x, b.z - a.z), Math.atan2(d.x - c.x, d.z - c.z)));
}

/** How far the way strays from a straight line over the `long` metres from `metres` along it, at the most, metres. */
export function bendOver(route: BalloonRoute, metres: number, long: number): number {
  const a = placeAlong(route, metres);
  const b = placeAlong(route, metres + long);
  const across = Math.max(1e-6, Math.hypot(b.x - a.x, b.z - a.z));
  let most = 0;
  for (let d = STEP; d < long; d += STEP) {
    const p = placeAlong(route, metres + d);
    most = Math.max(most, Math.abs((p.x - a.x) * (b.z - a.z) - (p.z - a.z) * (b.x - a.x)) / across);
  }
  return most;
}

/**
 * The loop in plan: from the deck, out past the wall, in towards the middle,
 * out, in, out, and home — a closed, smooth curve through them all.
 */
function loopThrough(deckX: number, deckZ: number): CatmullRomCurve3 {
  const bearing = Math.atan2(deckX, deckZ);
  const at = (degrees: number, out: boolean): Vector3 => {
    const b = bearing + (degrees * Math.PI) / 180;
    const edge = edgeRadiusAt(PARK_BOUNDARY, polarAngle(b));
    const r = out ? edge + OUT_PAST_THE_WALL : edge * IN_TOWARDS_THE_MIDDLE;
    return new Vector3(Math.sin(b) * r, 0, Math.cos(b) * r);
  };
  const points = [
    new Vector3(deckX, 0, deckZ),
    at(OUT_BEARINGS[0], true),
    at(IN_BEARINGS[0], false),
    at(OUT_BEARINGS[1], true),
    at(IN_BEARINGS[1], false),
    at(OUT_BEARINGS[2], true),
  ];
  return new CatmullRomCurve3(points, true, 'centripetal');
}

/**
 * `edgeRadiusAt` takes the outline's own bearing — the angle of `(cos, sin)`
 * round it, `atan2(z, x)` — where this file counts bearings as the game's
 * heading does, `atan2(x, z)`. The one conversion between the two.
 */
function polarAngle(heading: number): number {
  return Math.atan2(Math.cos(heading), Math.sin(heading));
}
