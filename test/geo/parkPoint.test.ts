import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  Geo,
  PLANET_RADIUS,
  alongRun,
  arcAtLeast,
  arcAtMost,
  arcBetween,
  arcFromCentre,
  arcToRun,
  bearingFromCentre,
  directionOf,
  geoOf,
  groundRadiusToward,
  parkPoint,
  parkPointOfDirection,
  parkPointOfWorld,
  parkPolar,
  worldOf,
  type ParkPoint,
} from '../../src/world/geo';
import { terrainHeight } from '../../src/world/terrain';
import { PLANET_SCALE } from './planetScale';

/**
 * **The park point: the one outdoor coordinate, and its one conversion to
 * world.** Every assertion that could pass vacuously is paired with a
 * `control:` that runs the same instrument against the wrong answer and asserts
 * it is wrong by a stated margin (CLAUDE.md: control every instrument).
 *
 * The points span the park and past it: out to 140 m, beyond both planets'
 * walkable boundaries and the furthest furniture, where the charts disagree
 * most.
 */
const R = PLANET_RADIUS;

/**
 * `Geo.arcTo`'s own precision, not a margin: it reads directions through acos,
 * which near 1 can be out by sqrt(2 x epsilon) of an angle for each last-place
 * step of its input, and two steps are allowed. 1.2e-5 m on the 273 m planet;
 * the worst seen there is 5.8e-6.
 */
const ACOS_SLACK = 2 * R * Math.sqrt(2 * Number.EPSILON);

/** A deterministic spread of park points: 24 bearings x 15 distances, 0..140 m. */
function spread(): ParkPoint[] {
  const out: ParkPoint[] = [];
  for (let i = 0; i < 24; i += 1) {
    for (let j = 0; j <= 14; j += 1) out.push(parkPolar((i / 24) * 2 * Math.PI + 0.1, j * 10));
  }
  return out;
}

/** The ground point on the orthographic column `(x, z)` — today's plan — as a Geo. */
function orthographicGround(x: number, z: number): Geo {
  return Geo.fromWorld(x, terrainHeight(x, z), z);
}

describe('park point', () => {
  it('names the ground it converts to, both ways, to the micrometre', () => {
    let worst = 0;
    const world = new Vector3();
    for (const p of spread()) {
      worldOf(p, 0, world);
      const back = parkPointOfWorld(world.x, world.y, world.z);
      worst = Math.max(worst, Math.hypot(back.parkX - p.parkX, back.parkZ - p.parkZ)); // flat-ok: a round trip of the representation itself, compared number for number
    }
    expect(worst).toBeLessThan(1e-6);
  });

  it('puts the converted point on the drawn ground', () => {
    // The terrain's own height at the world column the point lands on.
    let worst = 0;
    const world = new Vector3();
    for (const p of spread()) {
      worldOf(p, 0, world);
      worst = Math.max(worst, Math.abs(world.y - terrainHeight(world.x, world.z))); // flat-ok: the drawn ground's own height function, asked at the very column the point landed in
    }
    expect(worst).toBeLessThan(1e-6);
  });

  it('lifts along the local up, not along world y', () => {
    const p = parkPolar(1.2, 110);
    const ground = worldOf(p, 0, new Vector3());
    const raised = worldOf(p, 3, new Vector3());
    const up = directionOf(p, new Vector3());
    const rise = raised.clone().sub(ground);
    expect(rise.length()).toBeCloseTo(3, 9);
    expect(rise.normalize().dot(up)).toBeCloseTo(1, 12);
    // control: world +Y is a long way off the up out here (110 m on this planet).
    expect(up.y).toBeLessThan(Math.cos(80 / R));
  });

  it('reads the distance from the centre exactly, on its bearing', () => {
    let worst = 0;
    const centre = new Geo(0, R, 0);
    const cap = new Geo();
    const dir = new Vector3();
    for (const p of spread()) {
      directionOf(p, dir);
      cap.set(dir.x * R, dir.y * R, dir.z * R);
      worst = Math.max(worst, Math.abs(centre.arcTo(cap) - arcFromCentre(p)));
    }
    expect(worst).toBeLessThan(1e-9);
    const p = parkPolar(0.7, 50);
    expect(bearingFromCentre(p)).toBeCloseTo(0.7, 12);
    expect(arcFromCentre(p)).toBeCloseTo(50, 12);
    // Bearing convention: 0 along +Z, a quarter turn along +X.
    expect(parkPolar(0, 10).parkZ).toBeCloseTo(10, 12);
    expect(parkPolar(Math.PI / 2, 10).parkX).toBeCloseTo(10, 12);
  });

  it('control: the orthographic plan reads the same radial distance short', () => {
    // At 110 m along the ground the old plan's column radius is R·sin(110/R) on
    // the cap: 4.53 m short on R = 220, 5.95 m on R = 198. The terrain's waves
    // move the drawn point by well under a fifth of that.
    const p = parkPolar(0.3, 110);
    const world = worldOf(p, 0, new Vector3());
    const planRadius = Math.hypot(world.x, world.z);
    expect(110 - planRadius).toBeGreaterThan(0.8 * (110 - R * Math.sin(110 / R)));
  });

  it('measures the walk between two points as the great circle does', () => {
    let worst = 0;
    const points = spread();
    for (let i = 0; i < points.length; i += 7) {
      for (let j = 3; j < points.length; j += 11) {
        const a = points[i]!;
        const b = points[j]!;
        const ga = new Geo().copy(geoOf(a, 0, new Geo()));
        const gb = geoOf(b, 0, new Geo());
        // The same bearings, on the smooth cap the claims are measured on.
        ga.setRadius(R);
        gb.setRadius(R);
        worst = Math.max(worst, Math.abs(ga.arcTo(gb) - arcBetween(a, b)));
      }
    }
    expect(worst).toBeLessThan(ACOS_SLACK);
  });

  it('bounds the walk between the two chart readings, both ways round', () => {
    let pairs = 0;
    let tangentialLong = 0;
    for (const a of spread()) {
      for (const b of spread()) {
        if (a === b) continue;
        const walk = arcBetween(a, b);
        expect(arcAtMost(a, b)).toBeGreaterThanOrEqual(walk - ACOS_SLACK);
        expect(arcAtLeast(a, b)).toBeLessThanOrEqual(walk + ACOS_SLACK);
        pairs += 1;
        tangentialLong = Math.max(tangentialLong, arcAtMost(a, b) - walk);
      }
    }
    expect(pairs).toBeGreaterThan(100_000);
    // control: the chart reading really is long somewhere (or "at most" would be
    // trivially the walk itself) — by metres, out at 140 m.
    expect(tangentialLong).toBeGreaterThan(1);
  });

  it('control: the plain chart distance is no lower bound', () => {
    // Two points far out (140 m on a 220 m planet), a quarter turn apart: the chart reads them further
    // apart than the walk, which is exactly why arcAtLeast shrinks it.
    const a = parkPolar(0, 140 * PLANET_SCALE);
    const b = parkPolar(Math.PI / 2, 140 * PLANET_SCALE);
    expect(arcAtMost(a, b) - arcBetween(a, b)).toBeGreaterThan(5);
    expect(arcAtLeast(a, b)).toBeLessThan(arcBetween(a, b));
  });

  it('measures from a point to a geodesic run, and the run passes through its own samples', () => {
    const a = parkPolar(0.4, 90);
    const b = parkPolar(2.1, 120);
    let worstOn = 0;
    for (let i = 0; i <= 20; i += 1) worstOn = Math.max(worstOn, arcToRun(alongRun(a, b, i / 20), a, b));
    expect(worstOn).toBeLessThan(1e-6);
    // Against a dense march, off the run.
    const p = parkPolar(1.3, 30);
    let marched = Infinity;
    for (let i = 0; i <= 4000; i += 1) marched = Math.min(marched, arcBetween(p, alongRun(a, b, i / 4000)));
    expect(Math.abs(arcToRun(p, a, b) - marched)).toBeLessThan(0.01);
    // control: the chart's straight line between the ends is not the run — its
    // middle is metres off the geodesic out here.
    const chartMiddle = parkPoint((a.parkX + b.parkX) / 2, (a.parkZ + b.parkZ) / 2);
    expect(arcToRun(chartMiddle, a, b)).toBeGreaterThan(1);
  });

  it('turns a direction into a park point and back', () => {
    const dir = new Vector3();
    let worst = 0;
    for (const p of spread()) {
      const back = parkPointOfDirection(directionOf(p, dir));
      worst = Math.max(worst, Math.hypot(back.parkX - p.parkX, back.parkZ - p.parkZ)); // flat-ok: a round trip of the representation itself, compared number for number
    }
    expect(worst).toBeLessThan(1e-6);
    expect(groundRadiusToward(directionOf(parkPolar(1, 60), dir))).toBeGreaterThan(R - 20);
  });

  it('refuses a position that is not a place', () => {
    expect(() => parkPoint(Number.NaN, 0)).toThrow(/not a place/);
    expect(() => parkPolar(0, -1)).toThrow(/not a distance/);
    // control: an ordinary point is accepted.
    expect(parkPoint(1, 2).parkZ).toBe(2);
  });

  it('control: the same ground, named in the orthographic plan, is a different number', () => {
    // A world column 100 m out in plan is further than 100 m on foot.
    const ground = orthographicGround(100, 0);
    const p = parkPointOfWorld(ground.cx, ground.cy - R, ground.cz);
    expect(p.parkX - 100).toBeGreaterThan(2);
  });
});
