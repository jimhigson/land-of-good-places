/**
 * **The height she stands at** — the measures' door onto
 * `procgen/world/floorUnderfoot.ts`, which owns it (moved there 10 Dec 2026 so
 * the solver's desire paving asks the floor exactly as `check:path-preference`
 * does). These take a whole `World`; the owner takes the two things it reads.
 */
import type { World } from '../../src/world/World.ts';
import {
  floorUnderfoot as floorUnderfootIn,
  standingLevel as standingLevelIn,
  type FloorView,
} from '../../procgen/world/floorUnderfoot.ts';

export function floorViewOf(world: World): FloorView {
  return { physics: world.physics, bridges: world.train.bridges };
}

export function floorUnderfoot(world: World, x: number, z: number): number | null {
  return floorUnderfootIn(floorViewOf(world), x, z);
}

export function standingLevel(world: World, x: number, z: number): number {
  return standingLevelIn(floorViewOf(world), x, z);
}
