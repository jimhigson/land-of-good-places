/**
 * **What a check means by "she can stand here"**, asked of the world her body
 * lives in (#891) — so a flood, a sweep or a landing probe measures what her
 * body does, not an older picture of it.
 *
 * A solid is somewhere she stands as well as something she bumps: a top within
 * one step of her feet (`BUILDING_STEP_UP`) is walked up onto, and a jump that
 * carries her over a top puts her on it — her body (`CharacterBody`) does both,
 * so a floor-level circle test would say a cushion on the story rug walls the
 * rug off, when she simply steps onto it.
 */
import type { CollisionWorld } from '../../src/world/Collision.ts';
import { BUILDING_STEP_UP } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { SKIN } from '../../src/physics/Physics.ts';

/**
 * Can a body of `radius` (and a child's height) stand at `(x, z)` on the floor
 * within a step of `feetY` — on it, and clear of everything round it?
 * `Physics.standingSpot` asked of that one spot: her body dropped onto the
 * floor from a step over `feetY`, and fitting there. The people standing about
 * are not asked: they are not the room.
 */
export function walkableAt(collision: CollisionWorld, x: number, z: number, radius: number, feetY: number): boolean {
  return collision.physics.standingSpot({ radius, height: KID_HEIGHT }, x, feetY, z, 0, { people: false }) !== null;
}

/** A child's height stood on one point: what asks whether anything hangs over a spot lower than her head. */
const HEADROOM = { radius: 0.05, height: KID_HEIGHT };

/**
 * Where her feet come to rest at `(x, z)` reached from `y`: the top of the
 * first solid under the point within a step over `y` (`Physics.groundBelow`),
 * if there is a child's height of room over it, or else the floor `sample`
 * names — the higher of the two. A top under something lower than her head
 * (a lid under a roof) is not somewhere she stands.
 */
export function standingAt(
  collision: CollisionWorld,
  sample: (x: number, z: number, y: number) => number,
  x: number,
  z: number,
  y: number,
): number {
  const floor = sample(x, z, y);
  const physics = collision.physics;
  const hit = physics.groundBelow(x, y + BUILDING_STEP_UP, z, BUILDING_STEP_UP + Math.max(0, y - floor) + 1);
  if (!hit || hit.y <= floor) return floor;
  const roomOver = physics.standsClear(HEADROOM, x, hit.y + SKIN, z, { people: false });
  return roomOver ? hit.y : floor;
}
