import type { Asking, Physics } from '../../physics/Physics';
import { BUILDING_STEP_UP } from '../../core/constants';
import { terrainHeight } from '../terrain';

/** How far down from where it is asked the floor is looked for, metres. */
const LOOK_DOWN = 30;

/** How near `(x, z)` the ground found must be, metres: a millimetre. */
const ON_THE_SPOT = 1e-3;
/** How many times the look is moved over before the nearest found is taken. */
const LOOKS = 4;

/**
 * **The height of what she would stand on at `(x, z)`, looked for down
 * along up from `fromY`**: the first solid on the up line through that
 * point, from the world's own drawn floors, steps and ground
 * (`Physics.groundBelow`). Ask from just above the floor you mean — under a
 * roof, from below it.
 *
 * **Under `(x, z)` itself.** Out on the planet up leans (16° at the Library's
 * doormat on seed 5), so a look down along up from three metres over a spot
 * lands 0.8 m to one side of it, and that ground's height is not the spot's:
 * the doormats of the Library and the Reptile House were 0.12-0.21 m off the
 * floor under them, and her put-down, dropping her onto the floor along up,
 * moved her 1.7-1.9 cm in plan (`test/procgen`'s way-out clause, against
 * 1 cm). So the look is moved over by what it missed by, until it lands on
 * the spot (a millimetre; once or twice is enough where up leans that much).
 *
 * With nothing solid there at all (asked over the void beside a room), the
 * terrain's height, which is the ground everywhere the park has any.
 * `asking` as `Physics.groundBelow` takes it — a solid to look past, say.
 */
export function groundUnder(physics: Physics, x: number, z: number, fromY: number, asking: Asking = {}): number {
  let fromX = x;
  let fromZ = z;
  let hit = physics.groundBelow(fromX, fromY, fromZ, LOOK_DOWN, asking);
  for (let look = 1; hit && look < LOOKS; look += 1) {
    const missedX = hit.x - x;
    const missedZ = hit.z - z;
    if (Math.hypot(missedX, missedZ) <= ON_THE_SPOT) break;
    fromX -= missedX;
    fromZ -= missedZ;
    hit = physics.groundBelow(fromX, fromY, fromZ, LOOK_DOWN, asking);
  }
  return hit?.y ?? terrainHeight(x, z);
}

/**
 * **The game's own ground sampler** (`GroundSampler`): the height of what a
 * walker whose feet are at `y` stands on at `(x, z)` — the highest solid
 * there no more than a step ({@link BUILDING_STEP_UP}) over her feet, from the
 * physics world the castle's floors and steps, the bridges and the terrain
 * are solids in. One owner for her (`Player.groundSampler`) and for the crowd
 * (`NpcSystem`'s attractions and doors), so they stand on the same ground.
 * `asking` as {@link groundUnder} takes it.
 *
 * Never asked while the park is being built: it builds the world's pending
 * solids, which must wait until every drawing is in its place.
 */
export function groundNear(physics: Physics, x: number, z: number, y: number, asking: Asking = {}): number {
  return groundUnder(physics, x, z, y + BUILDING_STEP_UP, asking);
}
