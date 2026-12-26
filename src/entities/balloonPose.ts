import { lerp } from '../core/mathUtils';

/** How high the hand is then, metres over her feet. */
export const HAND_UP = 1;

/**
 * **Her arm while she holds balloons**: out to that side and a little in
 * front, so the strings go up past her hair, with some of the walk's swing left
 * in it. Laid over whatever the walk wrote; `held` 0..1, `side` 1 for her right arm, -1 her left.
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

const UP = -0.6;
const OUT = 1.05;
const SWING = 0.25;
