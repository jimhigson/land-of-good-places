import { KID_HAND_DROP } from '../art/models/kid';
import { lerp } from '../core/mathUtils';

/**
 * **Her arm while she holds an umbrella**: the left one, because everything
 * else she can hold — a toy, an ice cream, a balloon's string — is in the
 * right, and the right is the arm that waves. Straight out to the side and a
 * little up, to a stick that stands clear of her hair and hat. Laid over
 * whatever the walk wrote, `held` 0..1.
 */
export function holdUmbrella(rig: { readonly leftArm: { readonly rotation: { x: number; z: number } } }, held: number): void {
  if (held <= 0) return;
  const arm = rig.leftArm.rotation;
  arm.x = lerp(arm.x, -2.6, held);
  arm.z = lerp(arm.z, OUT, held);
}

const OUT = -1.28;
/** How much of the arm's length goes out to her side, held so. */
export const UMBRELLA_ARM = Math.sin(-OUT);

/** How much taller she is with one up, for whatever floats over her head, metres. */
export const UMBRELLA_TOPS = 1.25;

/** Where the hand holding it is, down the left arm's own −Y. */
export const UMBRELLA_GRIP = KID_HAND_DROP;

/** Where it goes past her head and whatever is on it, metres on her body before any scale of her own. */
export interface UmbrellaRoom {
  /** How far out from her middle her hand holds it. */
  readonly hand: number;
  /** How far in the stick leans for each metre it goes up. */
  readonly lean: number;
  /** How high its tip is over her feet. */
  readonly tip: number;
}

/**
 * **Past the widest hair there is**, as her head rolls: her head is wider than
 * her arm is long, so she reaches out this far to hold it, and it leans back
 * in. High enough that her face shows from the park's camera.
 */
export const PAST_HAIR: UmbrellaRoom = { hand: 1.07, lean: 0.25, tip: 3.05 };
/** The tip of a child's umbrella over the top of her, hat and all, metres. */
const OVER_CROWD = 0.65;

/** How a child who may be of any height holds hers: `height` is her top, hat and all, on her body. */
export function crowdRoom(height: number): UmbrellaRoom {
  return { ...PAST_HAIR, tip: Math.max(PAST_HAIR.tip, height + OVER_CROWD) };
}
