import { Matrix4 } from 'three';
import { COUNTER_TOP, EASEL, POST_Z, SHIRT_THICK, SHIRTS_ON_RAIL } from './stallSizes';

/** Where the T-shirt stall's T-shirts are, each by the middle of its neck, in the stall's own frame: for the T-shirts, and for what is drawn on them. */
export const onRail = (i: number): Matrix4 => new Matrix4().makeRotationZ((i - 1) * -0.05).setPosition(SHIRTS_ON_RAIL.xs[i]!, SHIRTS_ON_RAIL.y, POST_Z);

/** How far a T-shirt goes down from its neck. */
const LONG = 0.58;
/** Hers, on the easel's ledge and back against its legs. */
export function onEasel(): Matrix4 {
  const lean = Math.atan(EASEL.lean);
  const up = EASEL.ledge + LONG * Math.cos(lean);
  return new Matrix4()
    .makeRotationX(-lean)
    .setPosition(EASEL.x, COUNTER_TOP + up, EASEL.z + 0.05 + 0.022 + SHIRT_THICK / 2 - up * EASEL.lean);
}
