import type { CollisionWorld } from './Collision';
import type { GroundSampler } from '../entities/Player';
import { stepCeilingAt } from './building/stepReach';
import { KID_HEIGHT } from '../art/models/kidHeight';

/**
 * **What is left of the old engine's feet, for the lattice that still asks
 * it** (#891, phase 1). She stands on her body now (`physics/CharacterBody`):
 * nothing here moves her, and nothing she does asks it. What remains is what
 * other areas still import, until they ask the physics world instead:
 *
 * - `NavGrid` (the crowd's) reads her route lattice's levels from
 *   {@link feetSampler} and {@link solidStepCeiling}, so a route she is offered
 *   climbs onto the same tops the old rule offered;
 * - `hotel/place.ts` (the rooms') and `scripts/lib/colliderFit.mts` measure a
 *   drawn top against {@link STEP_DOWN_ASKED}.
 *
 * Phase 2 deletes this file with the old `CollisionWorld`.
 */

/**
 * **Where feet come to rest at `(x, z)`, reached from height `y`, by the old
 * rule** — the higher of the ground there (whatever the walk sampler says)
 * and the top of the highest old-engine solid whose footprint covers the
 * point, within one step's reach ({@link stepCeilingAt}) and under headroom
 * ({@link solidStepCeiling}). The lattice's levels, not her body's.
 */
export function standingHeight(ground: number, collision: CollisionWorld, x: number, z: number, y: number): number {
  if (!collision.anyTopToStandOn()) return ground;
  // The step's own reach first: headroom only ever lowers it, so where no top
  // stands over the ground within a step, none does within less.
  const step = stepCeilingAt(x, z, y);
  if (collision.highestTopAt(x, z, step) <= ground) return ground;
  const top = collision.highestTopAt(x, z, solidStepCeiling(collision, x, z, y, step));
  return top > ground ? top : ground;
}

/** {@link standingHeight} over a whole sampler: what the route lattice reads its levels from (`NavGrid`'s `standsOnSolids`). */
export function feetSampler(ground: GroundSampler, collision: CollisionWorld): GroundSampler {
  return (x, z, y) => standingHeight(ground(x, z, y), collision, x, z, y);
}

/**
 * **The highest old-engine top the lattice may step onto at `(x, z)`, from
 * `reference`** — one step's reach, and no higher than leaves a child's
 * height under whatever hangs over the point (`CollisionWorld.ceilingAt`).
 */
export function solidStepCeiling(collision: CollisionWorld, x: number, z: number, reference: number, step = stepCeilingAt(x, z, reference)): number {
  return Math.min(step, collision.ceilingAt(x, z, reference) - KID_HEIGHT);
}

/**
 * **How far a drawn top may sit off where it is measured and still be that
 * top**, metres — the tolerance `hotel/place.ts` and `colliderFit` hold a
 * walk surface or a solid's top to against its drawing. (It was the old
 * engine's one-frame step-down allowance; the number is kept, the engine is
 * gone.)
 */
export const STEP_DOWN_ASKED = 0.1;
