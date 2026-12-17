import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { Vector3, type Object3D } from 'three';
import type { Rapier } from './rapier';

/** A point in world space. */
export interface StairPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * **One flight of stairs, as the ramp her body walks up**, in world space.
 *
 * - `drawn`: every vertex of the flight as it is drawn. The ramp holds them
 *   all, so the treads, their risers and whatever the flight stands on are
 *   solid wherever they are drawn: she cannot walk into the flight from the
 *   side or come up through it from below.
 * - `foot`: the two ends of the line across the bottom of the flight where
 *   the ramp meets the floor — one tread out in front of the first riser, at
 *   the floor's height, so there is no step up onto the ramp.
 * - `top`: the two ends of the top nose — the edge of the landing the flight
 *   arrives at, at the landing's height, so there is no step off it either.
 */
export interface StairFlight {
  readonly drawn: Iterable<StairPoint>;
  readonly foot: readonly [StairPoint, StairPoint];
  readonly top: readonly [StairPoint, StairPoint];
}

/**
 * **A flight of stairs, solid as one smooth ramp; the treads stay drawn.**
 * Jim, 17 Dec 2026: *"walking up stairs is slow and awkward, maybe we need to
 * model them for physics as slopes instead, and just render stairs"*.
 *
 * Her body climbs a drawn stair one riser at a time (`CharacterBody`'s step
 * up: up, across, down), which costs her speed at every tread. A ramp over the
 * treads' noses is one surface she walks up at her own pace. It is the convex
 * hull of the drawn flight with its `foot` and `top` lines, so its top face is
 * the line over every nose from the floor to the landing, and nothing drawn is
 * outside it. Her feet are at most a riser over a drawn tread's back corner.
 *
 * A static collider in world coordinates: `physics.addStatic(stairRampCollider(...), what)`.
 * The railings either side are the caller's, solid as drawn.
 */
export function stairRampCollider(R: Rapier, flight: StairFlight): RAPIER_NS.ColliderDesc {
  const points: number[] = [];
  const push = (p: StairPoint): void => {
    points.push(p.x, p.y, p.z);
  };
  for (const p of flight.drawn) push(p);
  for (const p of flight.foot) push(p);
  for (const p of flight.top) push(p);
  const desc = R.ColliderDesc.convexHull(new Float32Array(points));
  if (!desc) throw new Error('stairRampCollider: the flight has no volume to build a ramp from');
  return desc;
}

/** Every vertex drawn under `object`, in world space — a flight's `drawn` when it is a mesh of its own. */
export function worldVerticesOf(object: Object3D): StairPoint[] {
  object.updateWorldMatrix(true, true);
  const out: StairPoint[] = [];
  object.traverse((node) => {
    const geometry = (node as { geometry?: { getAttribute(name: string): { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number } | undefined } }).geometry;
    const position = geometry?.getAttribute('position');
    if (!position) return;
    for (let i = 0; i < position.count; i += 1) {
      out.push(new Vector3(position.getX(i), position.getY(i), position.getZ(i)).applyMatrix4(node.matrixWorld));
    }
  });
  return out;
}
