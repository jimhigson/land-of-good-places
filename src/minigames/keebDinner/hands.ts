import { MathUtils, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { KID_HAND_DROP } from '../../art/models/kid';
import type { CreatureLimbs } from '../../art/style/asset';

/**
 * **Half a biscuit in her two hands** (Jim, 27 Dec 2026: *"it should go into the
 * players hand, not straight into their mouth, and then they should put it in
 * their mouth"*). Her arms are short and her head is big, so no hand of hers
 * reaches her mouth: she holds it by the bottom, a palm at each side, has a look
 * at it, and tips the top of it up to her mouth.
 *
 * Half a biscuit is `keebDinner.glb`'s: flat, `x` across from its round side to
 * the broken one, and its length along `z`.
 */

/** Where along it her palms are, metres from its middle, and how wide it is there. */
export const GRIP = { along: -0.2, middle: -0.105, half: 0.119 } as const;
/** From the biscuit's side to the middle of her hand: a little less than her hand's radius, so the palm is on it. */
const PALM = 0.118;
/** Her shoulders roll forward this far, metres, to reach out. */
const REACH = 0.16;
const DOWN = new Vector3(0, -1, 0); // flat-ok: down her own arm, in its own frame

const hand = new Vector3();
const along = new Vector3();
const face = new Vector3();
const across = new Vector3(1, 0, 0);
const turn = new Quaternion();
const matrix = new Matrix4();

/** Her arms as they were built, to be put back. */
export interface Shoulders {
  readonly left: Vector3;
  readonly right: Vector3;
}

export function shouldersOf(limbs: CreatureLimbs): Shoulders {
  return { left: limbs.leftArm.position.clone(), right: limbs.rightArm.position.clone() };
}

/**
 * Holds her hands out: `out` 0 to 1 from where her arms are to the biscuit's
 * two sides, `lift` 0 to 1 from having a look at it to her mouth, `last` 0 to 1
 * right up for the last small bite. The biscuit's
 * own place, in her body's frame, goes to `into`.
 */
export function holdOut(limbs: CreatureLimbs, shoulders: Shoulders, out: number, lift: number, last: number, into: Matrix4): Matrix4 {
  const drop = MathUtils.lerp(0.5, 0.16, lift) - 0.55 * last;
  const side = GRIP.half + PALM;
  const { x, y, z } = shoulders.right;
  // How far her hand is forward and down, once it has come in to the biscuit's side.
  const rest = Math.sqrt(KID_HAND_DROP ** 2 - (x - side) ** 2);
  for (const [arm, shoulder, sign] of [
    [limbs.leftArm, shoulders.left, -1],
    [limbs.rightArm, shoulders.right, 1],
  ] as const) {
    hand.set(sign * (side - x), -Math.sin(drop) * rest, Math.cos(drop) * rest).normalize();
    arm.position.copy(shoulder);
    arm.position.z += REACH * out;
    arm.quaternion.slerp(turn.setFromUnitVectors(DOWN, hand), out);
  }
  const slope = MathUtils.lerp(0.8, 1.16, lift);
  along.set(0, Math.sin(slope), Math.cos(slope));
  face.crossVectors(along, across);
  into.makeBasis(across, face, along);
  into.setPosition(0, y - Math.sin(drop) * rest, z + REACH + Math.cos(drop) * rest);
  // Her palms are at the grip, not at the biscuit's middle.
  return into.multiply(matrix.makeTranslation(-GRIP.middle, -0.04, -GRIP.along));
}

/** His arm, turned so that his hand is out along `to` from his shoulder, in his middle's frame. */
export function reachOut(arm: Object3D, palm: Object3D, atRest: Readonly<Quaternion>, to: Readonly<Vector3>, amount: number): void {
  hand.copy(palm.position).normalize();
  face.copy(to).normalize();
  arm.quaternion.copy(atRest).slerp(turn.setFromUnitVectors(hand, face), amount);
}
