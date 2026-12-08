import type { Asking, Physics } from '../../physics/Physics';
import { terrainHeight } from '../terrain';

/** How far down from where it is asked the floor is looked for, metres. */
const LOOK_DOWN = 30;

/**
 * **The height of what she would stand on at `(x, z)`, looked for straight
 * down from `fromY`**: the first solid under that point, from the world's
 * own drawn floors, steps and ground (`Physics.groundBelow`). Ask from just
 * above the floor you mean — under a roof, from below it.
 *
 * With nothing solid there at all (asked over the void beside a room), the
 * terrain's height, which is the ground everywhere the park has any.
 * `asking` as `Physics.groundBelow` takes it — a solid to look past, say.
 */
export function groundUnder(physics: Physics, x: number, z: number, fromY: number, asking: Asking = {}): number {
  return physics.groundBelow(x, fromY, z, LOOK_DOWN, asking)?.y ?? terrainHeight(x, z);
}
