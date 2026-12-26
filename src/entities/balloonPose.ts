import { lerp } from '../core/mathUtils';

/**
 * **Her arm while she holds balloons**: up a little and out in front of that
 * side, clear of her head, with some of the walk's swing left in it. Laid over
 * whatever the walk wrote; `held` 0..1, `side` 1 for her right arm, -1 her left.
 * On a ride the ride's own pose has the arm, and the strings go where it does.
 */
export function holdStrings(
  rig: {
    readonly leftArm: { readonly rotation: { x: number; z: number } };
    readonly rightArm: { readonly rotation: { x: number; z: number } };
  },
  side: 1 | -1,
  held: number,
): void {
  if (held <= 0) return;
  const arm = (side > 0 ? rig.rightArm : rig.leftArm).rotation;
  arm.x = lerp(arm.x, UP + arm.x * SWING, held);
  arm.z = lerp(arm.z, OUT * side, held);
}

const UP = -1.05;
const OUT = 0.5;
const SWING = 0.25;
