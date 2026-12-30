import { MathUtils, Quaternion, Vector3, type Object3D } from 'three';
import { KID_HAND_DROP } from '../art/models/kid';
import { PHONE_GRIP } from '../art/models/selfiePhonePlan';

/**
 * **Her arm out to the phone she takes a selfie with** — Jim, 28 Dec 2026: *"when taking selfies, the
 * players arm in the shot should be extended towards the camera"*, *"they are holding the phone/camera"*,
 * and *"the phone/camera etc should be in their hand until the game camera 'becomes' that camera"*.
 *
 * The phone's lens and the photo's are one: at full stretch the phone is where the photo is taken from,
 * looking the way it looks, and the arm is solved from wherever that is. On the way there and back the
 * phone goes where her hand has it.
 */

/** As much as is asked of the model: the player's, and a child's from `createKid`. */
export interface ArmRig {
  readonly body: Object3D;
  readonly head: Object3D;
  readonly leftArm: Object3D;
  readonly rightArm: Object3D;
  /** In her right hand, down her right arm. */
  readonly holdAnchor: Object3D;
}

/** Her body turns that shoulder toward the phone by this much, radians; less in her wheelchair, which stays put. */
const TWIST = 0.6;
const TWIST_SITTING = 0.3;
/** The shoulder goes up and forward with the arm, metres. */
const SHRUG = { up: 0.12, forward: 0.1 } as const;

/**
 * The hand the phone is in, 1 her right and −1 her left: the right, or the left while only the right has
 * something in it. With both busy it is the right: what is in that is put away for the picture, and
 * balloons stay on their strings round her wrist. The left's umbrella stays up.
 */
export function phoneHand(rightBusy: boolean, leftBusy: boolean): 1 | -1 {
  return rightBusy && !leftBusy ? -1 : 1;
}

const GRIP = /* @__PURE__ */ new Vector3();
const DOWN = /* @__PURE__ */ new Vector3(0, -1, 0); // flat-ok: down the arm, in the arm's own frame
const UPRIGHT = /* @__PURE__ */ new Vector3(0, 1, 0); // flat-ok: up her body, in the body's own frame

const grip = new Vector3();
const dir = new Vector3();
const reachTurn = new Quaternion();
const twist = new Quaternion();
const hand = new Vector3();
const atRest = new Quaternion();

/**
 * Poses her with that arm `lift` (0 to 1) of the way out to a phone whose lens is `lens`, and puts `phone`
 * in the hand, both of them `size` times her own. `keep` is told of each thing before it is changed: whoever poses her puts them back.
 */
export function reachForPhone(rig: ArmRig, side: 1 | -1, lens: Object3D, phone: Object3D, lift: number, sitting: boolean, keep: (object: Object3D) => void, size = 1): void {
  const arm = side > 0 ? rig.rightArm : rig.leftArm;
  keep(rig.body);
  keep(arm);
  for (const child of arm.children) keep(child);

  // Her head looks at the phone still: it turns back by what her body turns.
  twist.setFromAxisAngle(UPRIGHT, -side * (sitting ? TWIST_SITTING : TWIST) * lift);
  rig.body.quaternion.multiply(twist);
  rig.head.quaternion.premultiply(twist.invert());
  arm.position.y += SHRUG.up * lift;
  arm.position.z += SHRUG.forward * lift;
  rig.body.updateWorldMatrix(true, false);

  GRIP.set(side * PHONE_GRIP.aside, PHONE_GRIP.up, PHONE_GRIP.back);
  // Straight from the shoulder to where the phone is held, and as long as that is.
  lens.updateWorldMatrix(true, false);
  rig.body.worldToLocal(lens.localToWorld(grip.copy(GRIP).multiplyScalar(size)));
  dir.subVectors(grip, arm.position);
  const stretch = MathUtils.lerp(1, dir.length() / KID_HAND_DROP, lift);
  arm.quaternion.slerp(reachTurn.setFromUnitVectors(DOWN, dir.normalize()), lift);
  arm.scale.y *= stretch;
  // The sleeve is what gets longer. Her hand, and what hangs from it, keep their shape.
  for (const child of arm.children) if (!child.name.startsWith('arm-upper')) child.scale.y /= stretch;
  if (side > 0) rig.holdAnchor.scale.multiplyScalar(Math.max(1e-3, 1 - lift * 4));
  arm.updateWorldMatrix(false, true);

  // Out of her pocket as the arm starts, and turned to the lens's own way as it gets there.
  arm.localToWorld(hand.copy(DOWN).multiplyScalar(KID_HAND_DROP));
  phone.scale.setScalar(MathUtils.clamp(lift * 5, 1e-3, 1) * size);
  rig.body.getWorldQuaternion(atRest);
  phone.quaternion.copy(atRest).slerp(lens.getWorldQuaternion(reachTurn), lift);
  phone.position.copy(GRIP).multiply(phone.scale).applyQuaternion(phone.quaternion).negate().add(hand);
  phone.updateMatrixWorld(true);
}
