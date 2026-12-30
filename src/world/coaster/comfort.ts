import { Vector3 } from 'three';
import { drawnOnSphere } from '../rail/sweptRail';
import { planetRadiusAt } from '../terrain';
import { cruiserSpeeds } from './cruiserSpeed';
import type { CoasterRoute } from './route';

/**
 * **The Skyride is a gentle ride**: long, floating, with soft climbs and dips.
 * Jim, 30 Dec 2026, of its sudden ramps: *"it should be quite a gentle ride"*.
 *
 * These are what a rider may feel up and down, on the track as drawn, at the
 * cars' own speed (the castle, which slows them further, is level). The generator chooses its route and heights
 * to them (`procgen/world/coaster/gentleLine.ts`), and the procgen suite
 * measures the built track against them.
 *
 * The slope and the bend are what the climb out of the station needs, at the
 * chain's walking pace; where the cars run free the push and the jerk are met
 * first, and hold it to less than half that bend.
 */
export const CRUISER_COMFORT = {
  /** Steepest climb or dip: rise over run. */
  slope: 0.2,
  /** Quickest change of slope, per metre: a bend of 50 m radius. */
  bend: 0.02,
  /** Hardest push up or down, m/s²: about a tenth of her weight. */
  push: 1.1,
  /** Quickest change of that push, m/s³. */
  jerk: 1.8,
  /** And it does float: its highest is at least this far over its level run through the castle, metres. */
  float: 1.5,
  /** Level through the castle, where she looks at the knights: rise over run. */
  hall: 0.01,
} as const;

/** The worst of each on a built loop, and how far along it is. */
export interface RideComfort {
  readonly slope: { readonly worst: number; readonly at: number };
  readonly bend: { readonly worst: number; readonly at: number };
  readonly push: { readonly worst: number; readonly at: number };
  readonly jerk: { readonly worst: number; readonly at: number };
  /** The steepest it is inside the castle, and its highest over there, metres; null where it goes round. */
  readonly castle: { readonly slope: number; readonly float: number } | null;
}

/** How finely the loop is read, metres. */
const STEP = 0.25;
/** Each difference is taken this many steps either side: over the length of a seat, not a rivet. */
const REACH = 4;

/** What a rider feels on `route`, measured off the drawn track's distance from the planet's centre. */
export function rideComfort(route: CoasterRoute): RideComfort {
  const drawn = drawnOnSphere(route);
  const n = Math.round(route.length / STEP);
  const step = route.length / n;
  const point = new Vector3();
  const before = new Vector3();
  const height = new Float64Array(n);
  const over = new Float64Array(n);
  let run = 0;
  drawn.pointAt(-step, before);
  for (let i = 0; i < n; i += 1) {
    drawn.pointAt(i * step, point);
    run += point.distanceTo(before);
    before.copy(point);
    height[i] = planetRadiusAt(point.x, point.y, point.z);
    over[i] = route.clearanceAt(i * step);
  }
  const reach = (2 * REACH * run) / n;
  const across = (values: Float64Array): Float64Array =>
    values.map((_, i) => (values[(i + REACH) % n]! - values[(i - REACH + n) % n]!) / reach);
  const slope = across(height);
  const bend = across(slope);
  const speed = cruiserSpeeds(over, step, route.stationDistance);
  const push = bend.map((b, i) => b * speed[i]! ** 2);
  const jerk = across(push).map((p, i) => p * speed[i]!);
  const worst = (values: Float64Array): { worst: number; at: number } => {
    let at = 0;
    for (let i = 1; i < n; i += 1) if (Math.abs(values[i]!) > Math.abs(values[at]!)) at = i;
    return { worst: Math.abs(values[at]!), at: at * step };
  };
  const span = route.castleSpan;
  let hall = 0;
  if (span) {
    const long = route.wrap(span.to - span.from);
    for (let along = 0; along <= long; along += step) hall = Math.max(hall, Math.abs(slope[Math.round(route.wrap(span.from + along) / step) % n]!));
  }
  const middle = span ? height[Math.round(route.wrap(span.from + route.wrap(span.to - span.from) / 2) / step) % n]! : 0;
  return {
    slope: worst(slope),
    bend: worst(bend),
    push: worst(push),
    jerk: worst(jerk),
    castle: span ? { slope: hall, float: Math.max(...height) - middle } : null,
  };
}

/** Every way `route` is not the gentle ride it should be, said with its number and place; empty is a gentle ride. */
export function roughPlaces(route: CoasterRoute): string[] {
  const felt = rideComfort(route);
  const said: string[] = [];
  const say = (what: string, { worst, at }: { worst: number; at: number }, limit: number, unit: string): void => {
    // `!(<=)`, so a number that is not one fails.
    if (!(worst <= limit)) said.push(`the Skyride's ${what} is ${worst.toFixed(4)} ${unit} at ${at.toFixed(0)} m along, over ${limit}`);
  };
  say('steepest slope', felt.slope, CRUISER_COMFORT.slope, 'm a metre');
  say('quickest change of slope', felt.bend, CRUISER_COMFORT.bend, 'a metre');
  say('hardest push up or down', felt.push, CRUISER_COMFORT.push, 'm/s²');
  say('quickest change of push', felt.jerk, CRUISER_COMFORT.jerk, 'm/s³');
  if (felt.castle && !(felt.castle.slope <= CRUISER_COMFORT.hall)) {
    said.push(`the Skyride slopes ${felt.castle.slope.toFixed(4)} m a metre inside the castle, over ${CRUISER_COMFORT.hall}`);
  }
  if (felt.castle && !(felt.castle.float >= CRUISER_COMFORT.float)) {
    said.push(`the Skyride's highest is ${felt.castle.float.toFixed(2)} m over its run through the castle, under ${CRUISER_COMFORT.float}: it does not float`);
  }
  return said;
}
