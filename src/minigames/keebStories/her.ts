import { MathUtils, Vector3 } from 'three';
import { KID_HEAD_HEIGHT, type KidHandle } from '../../art/models/kid';
import { poseInWheelchair, tipWheelie } from '../../art/models/wheelchair';
import type { Expression } from '../../art/style/faces';
import type { Room } from './room';
import { SEAT_HEIGHT } from './sizes';

/**
 * **Her, in one of his stories**: on her feet, in her own wheelchair, or sat on
 * his chair. A story says where she is and what she is doing, and this puts
 * every joint there, so nothing is left over from the moment before.
 */
export interface HerPose {
  readonly x: number;
  readonly z: number;
  /** Metres off the floor, or off the chair. */
  readonly lift?: number;
  /** Jumping for joy, metres up. In her wheelchair she does a wheelie, as she does in the park. */
  readonly hop?: number;
  /** Which way she faces: 0 towards us, a quarter turn towards him. */
  readonly yaw: number;
  /** 0 still, 1 walking; and metres walked, for her stride and her wheels. */
  readonly walking?: number;
  readonly walked?: number;
  /** Her head: down, and round towards her left. */
  readonly nod?: number;
  readonly turn?: number;
  /** Her body: forward. */
  readonly lean?: number;
  /** 0 to 1: both hands out in front of her, holding something. */
  readonly hold?: number;
  /** 0 to 1: both hands up and waving. */
  readonly cheer?: number;
  /** 0 to 1: both hands over her eyes. */
  readonly hide?: number;
  /** 0 to 1: her hand nearer to us pointing ahead. */
  readonly point?: number;
  /** 0 to 1: sat down on the floor, if she is on her feet. */
  readonly sit?: number;
  /** Her head, leant over to her left, radians. */
  readonly tilt?: number;
  readonly face: Expression;
}

export interface Her {
  pose(at: number, dt: number, how: HerPose): void;
  /** Between her two hands, in the world. */
  readonly hands: Vector3;
  /** The top of her head, or of the hat on it, in her head's own frame. */
  readonly top: number;
  /** Over her head, in the world. */
  crown(into: Vector3): Vector3;
}

const STRIDE = 1.1;
/** A hop this high is her whole wheelie. */
const HIGH_HOP = 0.16;

/** What her two arms do, each as [forward from hanging (negative), in towards the middle]. */
const HOLD = [-1.3, 0.3] as const;
const CHEER = [-2.7, -0.35] as const;
const HIDE = [-2.05, 0.42] as const;

export function createHer(kid: KidHandle, room: Room, seat: 'chair' | 'afoot'): Her {
  room.scene.add(kid.root);
  kid.root.updateMatrixWorld(true);
  const hips = kid.limbs.leftLeg.getWorldPosition(new Vector3()).y;
  const floor = seat === 'chair' ? SEAT_HEIGHT - hips + 0.12 : 0;
  const wheels = kid.wheelchair;
  const leftHand = kid.root.getObjectByName('hand-l')!;
  const rightHand = kid.root.getObjectByName('hand-r')!;
  const hands = new Vector3();
  const other = new Vector3();
  const top = kid.height - kid.head.getWorldPosition(new Vector3()).y;
  const tipped = { rotation: { x: 0 }, position: { y: 0, z: 0 } };
  let face: Expression | null = null;
  return {
    hands,
    top,
    crown: (into) => kid.head.localToWorld(into.set(0, top + 0.12, 0)),
    pose(at, dt, how) {
      const { lift = 0, hop = 0, walking = 0, walked = 0, hold = 0, cheer = 0, hide = 0, point = 0, sit = 0 } = how;
      const { limbs, head, body, root } = kid;
      root.position.set(how.x, floor + lift + (wheels ? 0 : hop), how.z);
      root.rotation.set(0, how.yaw, 0, 'YXZ');
      const breath = Math.sin(at * 1.7) * 0.012;
      const phase = walked / STRIDE;
      if (wheels) {
        poseInWheelchair({ body, head, ...limbs }, { phase: phase * Math.PI * 2, gait: walking, breathe: breath, headHeight: KID_HEAD_HEIGHT });
        wheels.chair.roll(walked);
        tipWheelie(tipped, Math.min(1, hop / HIGH_HOP));
        root.rotation.x = tipped.rotation.x;
        root.position.x += Math.sin(how.yaw) * tipped.position.z;
        root.position.y += tipped.position.y;
        root.position.z += Math.cos(how.yaw) * tipped.position.z;
      } else if (seat === 'chair') {
        limbs.leftLeg.rotation.x = -1.35 + Math.sin(at * 3) * 0.07;
        limbs.rightLeg.rotation.x = -1.35 - Math.sin(at * 3) * 0.07;
        limbs.leftArm.rotation.set(-0.75, 0, 0);
        limbs.rightArm.rotation.set(-0.75, 0, 0);
      } else {
        limbs.leftArm.rotation.set(0, 0, 0);
        limbs.rightArm.rotation.set(0, 0, 0);
        kid.setWalkPhase(phase % 1, walking);
        limbs.leftLeg.rotation.x = MathUtils.lerp(limbs.leftLeg.rotation.x, -1.45, sit);
        limbs.rightLeg.rotation.x = MathUtils.lerp(limbs.rightLeg.rotation.x, -1.45, sit);
        root.position.y -= sit * (hips - 0.19);
      }
      body.rotation.x = (how.lean ?? 0) + breath;
      head.rotation.set(how.nod ?? 0, how.turn ?? 0, -(how.tilt ?? 0));
      const wave = Math.sin(at * 11) * 0.22;
      for (const [arm, sign] of [[limbs.leftArm, 1], [limbs.rightArm, -1]] as const) {
        const to = ([forward, inward]: readonly [number, number], amount: number, more = 0): void => {
          arm.rotation.x = MathUtils.lerp(arm.rotation.x, forward + more, amount);
          arm.rotation.z = MathUtils.lerp(arm.rotation.z, sign * inward, amount);
        };
        to(HOLD, hold);
        to(CHEER, cheer, wave * sign);
        to(HIDE, hide);
        if (sign === -1) to([-1.55, 0], point);
      }
      if (how.face !== face) kid.setExpression((face = how.face));
      kid.update?.(dt);
      root.updateMatrixWorld(true);
      leftHand.getWorldPosition(hands).add(rightHand.getWorldPosition(other)).multiplyScalar(0.5);
    },
  };
}

/** Her everyday face, blinking. */
export function blinking(at: number, face: Expression): Expression {
  return at % 3.3 > 3.18 ? 'blink' : face;
}
