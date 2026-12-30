import { Vector3 } from 'three';
import { GROUND_SPHERE_RADIUS } from './parkSize';
import { terrainHeight } from './terrain';

/**
 * **How steep the ground may be, and the measure of it** — the generator
 * refuses a park by it (`procgen/world/planSolver.ts`) and the invariants hold
 * the built park to it (`test/procgen/invariants.ts`), so the two cannot
 * disagree.
 *
 * Jim, 29 December 2026: *"gentle hills"*. As rise over run along the ground
 * itself. A path is no more of a climb than the short steep bit of a wheelchair
 * ramp; a lawn or a pad's bank she still walks straight up, well short of the
 * 50 degrees her body stops at; the railway is what a park train climbs without
 * a run at it.
 */
export const PATH_GRADE_MOST = 0.14;
export const LAWN_GRADE_MOST = 0.36;
export const RAIL_GRADE_MOST = 0.085;

/** How the generator begins when it refuses a place for one of these, so that `build:parks` can tell the hills are why. */
export const HILLS_TOO_STEEP = 'hills too steep for';

/** The drawn ground at a column, on the planet. */
export const groundPointAt = (x: number, z: number): Vector3 => new Vector3(x, terrainHeight(x, z), z);

/** How far a world point stands over the bare ball, out from its middle. */
export const overBall = (p: { readonly x: number; readonly y: number; readonly z: number }): number =>
  Math.sqrt(p.x * p.x + (p.y + GROUND_SPHERE_RADIUS) * (p.y + GROUND_SPHERE_RADIUS) + p.z * p.z) - GROUND_SPHERE_RADIUS;

/** Rise over run from `a` to `b`, the run being along the ball: its own curve is no slope. */
export function gradeBetween(a: Vector3, b: Vector3): number {
  const rise = overBall(b) - overBall(a);
  return Math.abs(rise) / Math.sqrt(Math.max(1e-9, a.distanceToSquared(b) - rise * rise));
}

/** A steepness, and where. */
export interface SteepPlace {
  readonly grade: number;
  readonly x: number;
  readonly z: number;
}

/** The steepest two metres along a line of columns. */
export function steepestAlong(line: readonly (readonly [number, number])[]): SteepPlace {
  const points: Vector3[] = [];
  let left = 0;
  for (let i = 0; i + 1 < line.length; i += 1) {
    const [ax, az] = line[i] as readonly [number, number];
    const [bx, bz] = line[i + 1] as readonly [number, number];
    const long = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
    for (; left <= long; left += 1) points.push(groundPointAt(ax + ((bx - ax) * left) / (long || 1), az + ((bz - az) * left) / (long || 1)));
    left -= long;
  }
  let worst: SteepPlace = { grade: 0, x: line[0]?.[0] ?? 0, z: line[0]?.[1] ?? 0 };
  for (let i = 0; i + 2 < points.length; i += 1) {
    const at = points[i] as Vector3;
    const grade = gradeBetween(at, points[i + 2] as Vector3);
    if (grade > worst.grade) worst = { grade, x: at.x, z: at.z };
  }
  return worst;
}

/** The steepest square metre of ground inside the park, and how many were looked at. */
export function steepestGround(reach: number, contains: (x: number, z: number) => boolean): SteepPlace & { readonly looked: number } {
  let worst: SteepPlace = { grade: 0, x: 0, z: 0 };
  let looked = 0;
  for (let x = -Math.ceil(reach); x <= reach; x += 1) {
    for (let z = -Math.ceil(reach); z <= reach; z += 1) {
      if (!contains(x, z) || !contains(x + 1, z) || !contains(x, z + 1)) continue;
      looked += 1;
      const here = groundPointAt(x, z);
      const along = gradeBetween(here, groundPointAt(x + 1, z));
      const across = gradeBetween(here, groundPointAt(x, z + 1));
      const grade = Math.sqrt(along * along + across * across);
      if (grade > worst.grade) worst = { grade, x, z };
    }
  }
  return { ...worst, looked };
}
