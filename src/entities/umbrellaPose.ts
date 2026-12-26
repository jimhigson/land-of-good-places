import { KID_HAND_DROP } from '../art/models/kid';
import { lerp } from '../core/mathUtils';

/**
 * **Her arm while she holds an umbrella**: the left one, because everything
 * else she can hold — a toy, an ice cream, a balloon's string — is in the
 * right, and the right is the arm that waves. Straight out to the side, to the
 * crook of a stick that stands clear of her hair and hat. Laid over whatever
 * the walk wrote, `held` 0..1.
 */
export function holdUmbrella(rig: { readonly leftArm: { readonly rotation: { x: number; z: number } } }, held: number): void {
  if (held <= 0) return;
  const arm = rig.leftArm.rotation;
  arm.x = lerp(arm.x, -1.5, held);
  arm.z = lerp(arm.z, -1.35, held);
}

/** How much taller she is with one up, for whatever floats over her head, metres. */
export const UMBRELLA_TOPS = 0.82;

/** Where the hand holding it is, down the left arm's own −Y. */
export const UMBRELLA_GRIP = KID_HAND_DROP;
