/**
 * **What the rooms' reachability instruments mean by "a child can stand
 * here"**, in the old engine's terms (`CollisionWorld`): the fill floods and
 * the standable-top sweeps in `check:library` and `check:hotel`.
 *
 * Not her body's answer any more (#891): she stands on a `CharacterBody` in
 * the physics world, and the clauses that drive her ask that world directly
 * (`Physics.standsClear`, `floorBelow`, `groundBelow`). These instruments
 * measure the rooms on the old engine, with controls built on it (bare
 * `CollisionWorld`s with old walls), and move with it in phase 2, when
 * `CollisionWorld` becomes the physics world — asked of physics today, their
 * controls would be measuring an engine they cannot build in.
 *
 * A solid is somewhere to stand as well as something to bump: a top within
 * one step of her feet (`BUILDING_STEP_UP`) is climbed as a deck of that
 * height is (`world/standing.ts`'s old rule). A floor-level `isClearCircle`
 * would say a cushion on the story rug walls the rug off.
 */
import { Vector3 } from 'three';
import type { CollisionWorld } from '../../src/world/Collision.ts';
import { stepCeilingAt } from '../../src/world/building/stepReach.ts';
import { standingHeight } from '../../src/world/standing.ts';

const probe = new Vector3();

/**
 * Can a body of `radius` stand at `(x, z)` with her feet at `feetY` — clear of
 * every solid she could not step up onto from there? The lateral rule `resolve`
 * enforces, asked as a question: `deepestSolidOverlap` with her step's reach.
 */
export function walkableAt(collision: CollisionWorld, x: number, z: number, radius: number, feetY: number): boolean {
  probe.set(x, feetY, z);
  return collision.deepestSolidOverlap(probe, radius, 0, (px, pz) => stepCeilingAt(px, pz, feetY)) <= 1e-9;
}

/**
 * Where her feet come to rest at `(x, z)` reached from `y`: the walk sampler's
 * ground or the top of a solid she is over, whichever is higher and within a
 * step — the old rule (`world/standing.ts`'s `standingHeight`).
 */
export function standingAt(
  collision: CollisionWorld,
  sample: (x: number, z: number, y: number) => number,
  x: number,
  z: number,
  y: number,
): number {
  return standingHeight(sample(x, z, y), collision, x, z, y);
}
