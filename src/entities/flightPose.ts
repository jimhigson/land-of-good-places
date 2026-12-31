import type { Object3D } from 'three';
import { lerp } from '../core/mathUtils';

/**
 * **Flying by jet pack, as a pose**: one owner for her flight
 * (`Player.applyFlightPose`) and a flying child's of the crowd
 * (`npc/NpcCharacter.ts`), laid over whatever the walk has just written.
 *
 * Angles follow the rig's own convention (forward is +Z), where a **negative**
 * `rotation.x` pitches a body or a limb forwards.
 */
export interface FlightRig {
  readonly body: Object3D;
  readonly head: Object3D;
  readonly leftArm: Object3D;
  readonly rightArm: Object3D;
  readonly leftLeg: Object3D;
  readonly rightLeg: Object3D;
}

/**
 * `weight`: how much of the pose, 0..1, eased in and out by the caller.
 * `lean`: how fast she goes, 0..1 of flat out. `phase`: her walk's, so the
 * legs paddle at the pace she moves. `bank`: her roll into a turn, radians.
 */
export function layFlight(rig: FlightRig, weight: number, lean: number, phase: number, bank = 0): void {
  if (weight <= 0.002) return;
  rig.body.rotation.x = lerp(rig.body.rotation.x, -0.34 * lean - 0.06, weight);
  rig.body.rotation.z = lerp(rig.body.rotation.z, bank, weight);

  // Arms out and back, palms trailing — the shape a child makes when she
  // pretends to fly, which is the only reference that matters here.
  rig.leftArm.rotation.x = lerp(rig.leftArm.rotation.x, 0.55, weight);
  rig.rightArm.rotation.x = lerp(rig.rightArm.rotation.x, 0.55, weight);
  rig.leftArm.rotation.z = lerp(rig.leftArm.rotation.z, 1.05, weight);
  rig.rightArm.rotation.z = lerp(rig.rightArm.rotation.z, -1.05, weight);

  // Legs together and trailing, with the smallest kick apart so she is not a
  // plank.
  const kick = Math.sin(phase) * 0.12 * lean;
  rig.leftLeg.rotation.x = lerp(rig.leftLeg.rotation.x, 0.34 + kick, weight);
  rig.rightLeg.rotation.x = lerp(rig.rightLeg.rotation.x, 0.34 - kick, weight);

  // Chin up, looking where she is going rather than at her own shoes.
  rig.head.rotation.x = lerp(rig.head.rotation.x, 0.16, weight);
  rig.head.rotation.z = lerp(rig.head.rotation.z, 0, weight);
}
