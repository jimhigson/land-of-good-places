import { Euler, Quaternion, Vector3, type Object3D } from 'three';
import type { Bite } from '../art/models/foodPlan';
import { KID_ARM, KID_HAND_DROP, KID_HEAD_HEIGHT, KID_HOLD, kidMouthCentre } from '../art/models/kid';
import { lerp, smoothstep } from '../core/mathUtils';
import type { Food } from './food';

/**
 * **How everybody eats.** Jim, 27 December 2026: *"she could turn her head
 * towards her hand when eating as a way of avoiding the issues of the short arms
 * not being able to reach mouths"*.
 *
 * Her arm comes up as far as it goes without her fist in her chin, she tips the
 * food, and her head turns and nods until her painted mouth is on the very
 * place the next bite is taken from ({@link Bite}). Worked out once for each
 * bite: her shoulder and her neck are in the same places on every child, sat,
 * stood, walking or in a wheelchair, and a taller one is the same child bigger.
 *
 * All in the frame of her `body`: +Z out in front of her, +X her right.
 */

/** Her right arm: what she is looking at in her hand, and brought to her mouth. */
const HELD = { x: -1.02, z: 0.16 } as const;
const RAISED = { x: -1.5, z: -0.08 } as const;
/** The food tipped away from her face: carried, and where the search for a bite's own tip starts. */
const TIP_HELD = 0.62;
const TIP_RAISED = 0.55;
/** Between her lips and the food, metres: touching, not through. */
export const LIPS = 0.004;

/** One bite's times, seconds: up to her mouth, the bite, down, and chewing till the next. */
const UP = 0.42;
export const BITE_AT = 0.52;
const LEAVES = 0.64;
const DOWN = 1;
export const BITE_SECONDS = 1.42;

const NECK: Readonly<Vector3> = new Vector3(0, KID_HEAD_HEIGHT, 0);
const mouth = kidMouthCentre();
const mouthOut = mouth.length();
const UPWARD: Readonly<Vector3> = new Vector3(0, 1, 0); // flat-ok: her own body's frame

/** Where the food is, and how her head is turned, for one bite. */
export interface BitePose {
  readonly tip: number;
  /** Turned about its own length, so that the bite is on her side of it. */
  readonly spin: number;
  readonly head: Quaternion;
}

const armTurn = new Euler();
function handAt(x: number, z: number, out: Vector3): Vector3 {
  out.set(0, -KID_HAND_DROP, 0).applyEuler(armTurn.set(x, 0, z));
  out.x += KID_ARM.out;
  out.y += KID_ARM.up;
  return out;
}

const away = new Vector3();
const axis = new Vector3();
const spun = new Quaternion();
const long = new Vector3();
/** The food's foot and turn, for her hand at `hand`. */
function foodAt(hand: Vector3, tip: number, spin: number, lift: number, at: Vector3, turn: Quaternion): void {
  away.set(hand.x, 0, hand.z).normalize();
  axis.crossVectors(UPWARD, away);
  turn.setFromAxisAngle(axis, tip).multiply(spun.setFromAxisAngle(UPWARD, spin));
  at.copy(hand).addScaledVector(long.copy(UPWARD).applyQuaternion(turn), lift);
}

/** The pose for `bite` of `food`. Throws if no tip of it brings that place to her mouth. */
export function solveBite(food: Food, bite: Bite): BitePose {
  const hand = handAt(RAISED.x, RAISED.z, new Vector3());
  const at = new Vector3();
  const turn = new Quaternion();
  const lips = new Vector3();
  // The bite's own side, turned to face her neck.
  const spin = Math.atan2(-hand.x, -hand.z) - Math.atan2(bite.from[0], bite.from[2]);
  const gap = (tip: number): number => {
    foodAt(hand, tip, spin, food.lift, at, turn);
    lips.set(...bite.at).multiplyScalar(food.size).applyQuaternion(turn).add(at).sub(NECK);
    return lips.length() - mouthOut - LIPS;
  };
  // Outwards from the usual tip: the nearest one that puts it at her lips.
  const STEP = 0.02;
  for (let out = 0; out < 2; out += STEP) {
    for (const [a, b] of [[TIP_RAISED + out, TIP_RAISED + out + STEP], [TIP_RAISED - out, TIP_RAISED - out - STEP]] as const) {
      if (gap(a) > 0 === gap(b) > 0) continue;
      let [low, high] = gap(a) < 0 ? [a, b] : [b, a];
      for (let i = 0; i < 24; i += 1) {
        const mid = (low + high) / 2;
        if (gap(mid) < 0) low = mid;
        else high = mid;
      }
      gap((low + high) / 2);
      return { tip: (low + high) / 2, spin, head: turnMouthTo(lips) };
    }
  }
  throw new Error(`eatingPose: no tip of the food brings (${bite.at.join(', ')}) to her mouth: ${gap(TIP_RAISED).toFixed(3)} m off`);
}

/** Her head turned, then nodded, until her mouth is along `to` from her neck. */
function turnMouthTo(to: Vector3): Quaternion {
  const nod = Math.atan2(mouth.y, mouth.z) - Math.atan2(to.y, Math.hypot(to.x, to.z));
  return new Quaternion().setFromEuler(new Euler(nod, Math.atan2(to.x, to.z), 0, 'YXZ'));
}

/** Where she is in her meal, `t` seconds in. */
export interface Mouthful {
  /** Which bite; past the last once it is all eaten. */
  readonly bite: number;
  /** 0 in her hand, 1 at her mouth. */
  readonly up: number;
  /** This bite has been taken. */
  readonly taken: boolean;
  readonly open: boolean;
  /** 0 to 1 and back while she chews. */
  readonly chew: number;
}

export function mouthfulAt(t: number, bites: number): Mouthful {
  const bite = Math.min(bites, Math.floor(t / BITE_SECONDS));
  const u = t - bite * BITE_SECONDS;
  if (bite >= bites) return { bite, up: 0, taken: false, open: false, chew: 0 };
  const chewing = u - LEAVES;
  return {
    bite,
    up: smoothstep(0, UP, u) * (1 - smoothstep(LEAVES, DOWN, u)),
    taken: u >= BITE_AT,
    open: u > UP * 0.45 && u < BITE_AT + 0.05,
    chew: chewing > 0 && chewing < 0.72 ? Math.abs(Math.sin((chewing / 0.72) * Math.PI * 3)) : 0,
  };
}

/** The rig every child has, hers and the crowd's. */
export interface EatingRig {
  readonly head: Object3D;
  readonly leftArm: Object3D;
  readonly rightArm: Object3D;
}

const hand = new Vector3();
const headTurn = new Quaternion();
const NO_TURN = new Quaternion();

/**
 * Lays eating over whatever posed her: `on` 0 to 1 eases it in and out,
 * `up` 0 to 1 takes this bite to her mouth. Where that puts the food, in her
 * body's frame, goes to `at` and `turn`. `spin` is the food's own turn now.
 */
export function poseEating(rig: EatingRig, food: Food, pose: BitePose, on: number, up: number, chew: number, spin: number, at: Vector3, turn: Quaternion): void {
  const arm = rig.rightArm.rotation;
  arm.x = lerp(arm.x, lerp(HELD.x, RAISED.x, up), on);
  arm.y = 0;
  arm.z = lerp(arm.z, lerp(HELD.z, RAISED.z, up), on);
  // Between bites she still looks at it a little.
  headTurn.copy(NO_TURN).slerp(pose.head, lerp(0.3, 1, up));
  rig.head.quaternion.slerp(headTurn, on);
  rig.head.rotation.x += chew * 0.045 * on;
  rig.head.position.y = lerp(rig.head.position.y, KID_HEAD_HEIGHT, on * up);
  handAt(arm.x, arm.z, hand);
  foodAt(hand, lerp(TIP_HELD, pose.tip, up), spin, food.lift, at, turn);
}

const back = new Quaternion();
/** The same place, for something hung on her right hand's own anchor. */
export function onHerHand(rig: EatingRig, food: Object3D, at: Vector3, turn: Quaternion): void {
  back.copy(rig.rightArm.quaternion).invert();
  food.quaternion.copy(back).multiply(turn);
  food.position.copy(at).sub(rig.rightArm.position).applyQuaternion(back).sub(hand.set(...KID_HOLD));
}
