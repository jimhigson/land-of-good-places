import type { Object3D } from 'three';
import { lerp } from '../core/mathUtils';

/**
 * **Flying by jet pack, as a pose**: one owner for her flight
 * (`Player.applyFlightPose`) and a flying child's of the crowd
 * (`npc/NpcCharacter.ts`), laid over whatever the walk has just written.
 *
 * Angles are the rig's own (forward is +Z): a **positive** `rotation.x` tips her body forwards, and swings an arm or a
 * leg, which hang down, back.
 */
export interface FlightRig {
  readonly body: Object3D;
  readonly head: Object3D;
  readonly leftArm: Object3D;
  readonly rightArm: Object3D;
  readonly leftLeg: Object3D;
  readonly rightLeg: Object3D;
}

/** She leans about her middle, this far over her feet, metres: the middle of her body stays where it is. */
const MIDDLE = 0.95;

/**
 * `weight`: how much of the pose, 0..1, eased in and out by the caller.
 * `pitch`: how far she leans forwards, `roll` to her own right, radians.
 */
export function layFlight(rig: FlightRig, weight: number, pitch: number, roll = 0): void {
  if (weight <= 0.002) return;
  const { body } = rig;
  body.rotation.x = lerp(body.rotation.x, pitch, weight);
  body.rotation.z = lerp(body.rotation.z, roll, weight);
  body.position.x = Math.sin(body.rotation.z) * MIDDLE * weight;
  body.position.z = -Math.sin(body.rotation.x) * MIDDLE * weight;
  body.position.y += (1 - Math.cos(pitch) * Math.cos(roll)) * MIDDLE * weight;

  // Arms out and back, palms trailing — the shape a child makes when she
  // pretends to fly, which is the only reference that matters here.
  rig.leftArm.rotation.x = lerp(rig.leftArm.rotation.x, 0.55, weight);
  rig.rightArm.rotation.x = lerp(rig.rightArm.rotation.x, 0.55, weight);
  rig.leftArm.rotation.z = lerp(rig.leftArm.rotation.z, 1.05, weight);
  rig.rightArm.rotation.z = lerp(rig.rightArm.rotation.z, -1.05, weight);

  // Legs trailing, one a little behind the other, and still.
  rig.leftLeg.rotation.x = lerp(rig.leftLeg.rotation.x, 0.3, weight);
  rig.rightLeg.rotation.x = lerp(rig.rightLeg.rotation.x, 0.18, weight);

  // Chin up, looking where she is going rather than at her own shoes.
  rig.head.rotation.x = lerp(rig.head.rotation.x, -0.7 * pitch, weight);
  rig.head.rotation.z = lerp(rig.head.rotation.z, 0, weight);
}
