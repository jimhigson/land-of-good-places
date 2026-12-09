import type { Asking, Physics } from '../../physics/Physics';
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
