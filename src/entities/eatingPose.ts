import { Euler, Quaternion, Vector3, type BufferGeometry, type Object3D } from 'three';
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
const HELD = { x: -0.92, z: 0.34 } as const;
/** Sat at a table: her fist over its edge, not in it. */
const AT_TABLE = { x: -1.2, z: 0.1 } as const;
const RAISED = { x: -1.5, z: -0.08 } as const;
/** The food tipped away from her face: carried, and where the search for a bite's own tip starts. */
const TIP_HELD = 0.95;
const TIP_RAISED = 0.55;
/** A spoon, down in a bowl this far in front of her. */
const DIPPED = { x: -1, z: -0.45, tip: 1.7 } as const;
export const BOWL_REACH = 0.58;
/** Between her lips and the food, metres: touching, not through. */
const LIPS = 0.012;

/** One bite's times, seconds: up to her mouth, the bite, down, and chewing till the next. */
const UP = 0.42;
const BITE_AT = 0.52;
const LEAVES = 0.64;
const DOWN = 1;
const BITE_SECONDS = 1.42;

export const NECK: Readonly<Vector3> = new Vector3(0, KID_HEAD_HEIGHT, 0);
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
/** Her right hand, for her arm turned so. */
export function handAt(x: number, z: number, out: Vector3): Vector3 {
  out.set(0, -KID_HAND_DROP, 0).applyEuler(armTurn.set(x, 0, z));
  out.x += KID_ARM.out;
  out.y += KID_ARM.up;
  return out;
}

const axis = new Vector3();
const spun = new Quaternion();
const long = new Vector3();
/** The food's turn, tipped towards `(x, z)`. */
function tipped(x: number, z: number, tip: number, spin: number, turn: Quaternion): Quaternion {
  axis.crossVectors(UPWARD, long.set(x, 0, z).normalize());
  return turn.setFromAxisAngle(axis, tip).multiply(spun.setFromAxisAngle(UPWARD, spin));
}
/** Its foot, for her hand at `hand`. */
function footAt(hand: Vector3, turn: Quaternion, lift: number, at: Vector3): void {
  at.copy(hand).addScaledVector(long.copy(UPWARD).applyQuaternion(turn), lift);
}

/** The pose for `bite` of `food`, her arm `raised` for it. Throws if no tip of it brings that place to her mouth. */
export function solveBite(food: Pick<Food, 'size' | 'lift'>, bite: Bite, raised: { readonly x: number; readonly z: number } = RAISED): BitePose {
  const hand = handAt(raised.x, raised.z, new Vector3());
  const at = new Vector3();
  const turn = new Quaternion();
  const lips = new Vector3();
  // The bite's own side, turned to face her neck.
  const spin = Math.atan2(-hand.x, -hand.z) - Math.atan2(bite.from[0], bite.from[2]);
  const gap = (tip: number): number => {
    footAt(hand, tipped(hand.x, hand.z, tip, spin, turn), food.lift, at);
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

/** Into her hand, and out of it again. */
export const TAKES_IT = 0.3;
/** After the last bite: her arm goes down, and what is left (a stick) goes behind her. */
export const PUTS_IT_AWAY = 0.75;

const solved = new WeakMap<Food, readonly BitePose[]>();
/** {@link solveBite} for every bite of it, worked out once. */
export function bitePoses(food: Food): readonly BitePose[] {
  let poses = solved.get(food);
  if (!poses) solved.set(food, (poses = food.bites.map((bite) => solveBite(food, bite))));
  return poses;
}

/** Where somebody is in a meal. */
export interface Meal {
  /** Which bite; past the last once it is all eaten. */
  bite: number;
  /** How many have been taken. */
  bitten: number;
  /** 0 in her hand, 1 at her mouth. */
  up: number;
  /** Her mouth is open for it. */
  open: boolean;
  /** 0 to 1 and back while she chews. */
  chew: number;
  /** 0 to 1: her arm and her head are the meal's. */
  on: number;
  /** 0 to 1 once it is eaten: what is left goes away. */
  away: number;
  /** 0 to 1: the food turned round in her fingers, on its way down, for the next bite. */
  round: number;
  /** What is in her hand. */
  shape: BufferGeometry | null;
}
export const newMeal = (): Meal => ({ bite: 0, bitten: 0, up: 0, open: false, chew: 0, on: 0, away: 0, round: 0, shape: null });

export function mealSeconds(food: Food): number {
  return food.bites.length * BITE_SECONDS + PUTS_IT_AWAY;
}

/** The one clock of a meal: `t` seconds into `food`, into `meal`. */
export function mealAt(food: Food, t: number, meal: Meal): void {
  const all = food.bites.length;
  const bite = Math.min(all, Math.floor(t / BITE_SECONDS));
  const u = t - bite * BITE_SECONDS;
  const eating = bite < all;
  const taken = eating && u >= BITE_AT;
  const chewing = (u - LEAVES) / 0.72;
  meal.bite = bite;
  meal.bitten = bite + (taken ? 1 : 0);
  meal.up = eating ? smoothstep(0, UP, u) * (1 - smoothstep(LEAVES, DOWN, u)) : 0;
  meal.open = eating && u > UP * 0.45 && u < BITE_AT + 0.05;
  meal.chew = eating && chewing > 0 && chewing < 1 ? Math.abs(Math.sin(chewing * Math.PI * 3)) : 0;
  meal.away = eating ? 0 : smoothstep(0, PUTS_IT_AWAY, u);
  meal.round = eating ? smoothstep(LEAVES, BITE_SECONDS, u) : 0;
  meal.on = smoothstep(0, TAKES_IT, t) * (1 - meal.away);
  // A spoon goes back to the bowl empty, and is full again by the next bite.
  meal.shape = taken && food.emptied && u < DOWN ? food.emptied : meal.away > 0.55 ? null : (food.stages[taken && food.emptied && bite + 1 < all ? bite : meal.bitten] ?? null);
}

/** The rig every child has, hers and the crowd's. */
export interface EatingRig {
  readonly head: Object3D;
  readonly leftArm: Object3D;
  readonly rightArm: Object3D;
}

const back = new Quaternion();
const hand = new Vector3();
const headTurn = new Quaternion();
const NO_TURN = new Quaternion();

/**
 * Lays `meal` over whatever posed her. Where that puts the food, in her body's
 * frame, goes to `at` and `turn`. `sat`: she is at a table, or on a seat.
 */
export function poseEating(rig: EatingRig, food: Food, meal: Meal, sat: boolean, at: Vector3, turn: Quaternion): void {
  const { on, up, chew } = meal;
  const poses = bitePoses(food);
  const pose = poses[Math.min(meal.bite, poses.length - 1)]!;
  const next = poses[Math.min(meal.bite + 1, poses.length - 1)]!;
  const spin = pose.spin + meal.round * Math.atan2(Math.sin(next.spin - pose.spin), Math.cos(next.spin - pose.spin));
  const dips = sat && food.emptied !== undefined;
  const held = dips ? DIPPED : sat ? AT_TABLE : HELD;
  const arm = rig.rightArm.rotation;
  arm.x = lerp(arm.x, lerp(held.x, RAISED.x, up), on);
  arm.y = 0;
  arm.z = lerp(arm.z, lerp(held.z, RAISED.z, up), on);
  // Down and round behind her, with what is left.
  if (!sat) arm.x += Math.sin(meal.away * Math.PI) * 0.7;
  // Between bites she still looks at it a little.
  headTurn.copy(NO_TURN).slerp(pose.head, lerp(0.3, 1, up));
  rig.head.quaternion.slerp(headTurn, on);
  rig.head.rotation.x += chew * 0.045 * on;
  rig.head.position.y = lerp(rig.head.position.y, KID_HEAD_HEIGHT, on * up);
  handAt(arm.x, arm.z, hand);
  if (dips) tipped(-hand.x, BOWL_REACH - hand.z, DIPPED.tip, Math.atan2(hand.x, hand.z - BOWL_REACH), turn);
  else tipped(hand.x, hand.z, TIP_HELD, spin, turn);
  turn.slerp(tipped(hand.x, hand.z, pose.tip, spin, back), up);
  footAt(hand, turn, food.lift, at);
}

/** The same place, for something hung on her right hand's own anchor. */
export function onHerHand(rig: EatingRig, food: Object3D, at: Vector3, turn: Quaternion): void {
  back.copy(rig.rightArm.quaternion).invert();
  food.quaternion.copy(back).multiply(turn);
  food.position.copy(at).sub(rig.rightArm.position).applyQuaternion(back).sub(hand.set(...KID_HOLD));
}
