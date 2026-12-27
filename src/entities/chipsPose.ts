import { Euler, Quaternion, Vector3, type BufferGeometry, type Object3D } from 'three';
import { CHIP, CHIP_HALF } from '../art/models/chipsPlan';
import { KID_ARM, KID_HAND_DROP, KID_HEAD_HEIGHT } from '../art/models/kid';
import { lerp, smoothstep } from '../core/mathUtils';
import { handAt, newMeal, PUTS_IT_AWAY, solveBite, TAKES_IT, type EatingRig, type Meal } from './eatingPose';
import type { Food, Picks } from './food';

/**
 * **How she eats out of a carton**: it is in her right hand, and her left takes
 * a chip from it, dips every other one, and brings it to her mouth, which
 * turns to it as it does to everything she eats (`eatingPose.ts`). Two bites,
 * and the next. All in the frame of her `body`.
 */

/** One chip, seconds from when her hand sets out for it. */
const TAKEN = 0.28;
const OUT = 0.22;
const DIP = 0.38;
const UP = 0.32;
const BITE = 0.05;
const CHEW = 0.42;
const SWALLOW = 0.16;

/** Her right hand under the carton's side, and the carton's foot from there. */
const HOLDS: Readonly<Vector3> = new Vector3(0.235, 0.41, 0.24);
const CARTON: Readonly<Vector3> = new Vector3(-0.265, -0.1, 0.12);
/** Her left hand once a chip is out, and over the pot. */
const CLEAR: Readonly<Vector3> = new Vector3(-0.34, 0.78, 0.28);
const OVER_POT: Readonly<Vector3> = new Vector3(-0.32, 0.77, 0.28);
/** From the middle of her fist to the end of the chip in it. */
const HELD = 0.03;
/** Her arm for each bite, as if it were her right: the second is lower: there is less of it. */
const RAISED = [{ x: -1.62, z: -0.1 }, { x: -1.5, z: -0.2 }] as const;

export interface ChipMeal extends Meal {
  /** Which chip, and how far into it, seconds. */
  chip: number;
  u: number;
  dips: boolean;
  /** What is in her other hand. */
  held: BufferGeometry | null;
}
export const newChipMeal = (): ChipMeal => ({ ...newMeal(), chip: 0, u: 0, dips: false, held: null });

const dipsIt = (picks: Picks, chip: number): boolean => picks.pot !== null && chip % 2 === 0;
/** When it is at her mouth, and how long the whole of it takes. */
const mouthAt = (dips: boolean): number => TAKEN + OUT + (dips ? DIP : 0) + UP;
const secondsFor = (dips: boolean): number => mouthAt(dips) + BITE + CHEW + SWALLOW;

export function chipSeconds({ places, pot }: Pick<Picks, 'places' | 'pot'>): number {
  return places.reduce((sum, _, i) => sum + secondsFor(pot !== null && i % 2 === 0), PUTS_IT_AWAY);
}

/** `t` seconds into a carton of them. */
export function chipsAt(food: Food, picks: Picks, t: number, meal: ChipMeal): void {
  const all = picks.places.length;
  let chip = 0;
  let u = t;
  while (chip < all && u >= secondsFor(dipsIt(picks, chip))) {
    u -= secondsFor(dipsIt(picks, chip));
    chip += 1;
  }
  const eating = chip < all;
  const dips = eating && dipsIt(picks, chip);
  const first = mouthAt(dips) + BITE;
  const second = first + CHEW;
  const taken = eating && u >= TAKEN;
  meal.chip = chip;
  meal.u = u;
  meal.dips = dips;
  meal.bitten = 2 * chip + (eating ? Number(u >= first) + Number(u >= second) : 0);
  meal.bite = eating ? 2 * chip + (u >= first ? 1 : 0) : food.bites.length;
  meal.open = eating && ((u > first - 0.2 && u < first + 0.04) || (u > second - 0.14 && u < second + 0.04));
  // On the last one still, as her hand sets out for the next.
  const chewing = u >= second ? u - second : u >= first ? u - first : u + SWALLOW;
  meal.chew = (chip > 0 || u >= first) && chewing < (u >= first && u < second ? CHEW - 0.14 : SWALLOW + 0.35) ? Math.abs(Math.sin(chewing * 13)) : 0;
  meal.up = eating ? smoothstep(first - BITE - UP, first - BITE, u) * (1 - smoothstep(second + 0.02, second + SWALLOW, u)) : 0;
  meal.away = eating ? 0 : smoothstep(0, PUTS_IT_AWAY, u);
  meal.on = smoothstep(0, TAKES_IT, t) * (1 - meal.away);
  meal.shape = meal.away > 0.55 ? null : (food.stages[chip + (taken ? 1 : 0)] ?? null);
  const dipped = dips && u >= TAKEN + OUT + DIP * 0.6;
  meal.held = !taken || u >= second ? null : u >= first ? picks.bitten : dipped ? picks.dipped : picks.whole;
}

interface Raised {
  readonly hand: Vector3;
  /** Which way the chip points. */
  readonly along: Vector3;
  readonly head: Quaternion;
}
let raised: readonly Raised[] | null = null;
/** Each bite, worked out as her right hand's are, and seen in a mirror. */
export function chipBites(): readonly Raised[] {
  return (raised ??= [CHIP.long, CHIP_HALF].map((long, i) => {
    const arm = RAISED[i]!;
    const hand = handAt(arm.x, arm.z, new Vector3());
    const { tip, head } = solveBite({ size: 1, lift: HELD }, { at: [0, long, 0], from: [0, 0, 1] }, arm);
    const out = Math.hypot(hand.x, hand.z); // flat-ok: her own body's frame
    const along = new Vector3((hand.x / out) * Math.sin(tip), Math.cos(tip), (hand.z / out) * Math.sin(tip));
    hand.x *= -1;
    along.x *= -1;
    return { hand, along, head: new Quaternion(head.x, -head.y, -head.z, head.w) };
  }));
}

const FULL: Readonly<Vector3> = new Vector3(0, 1, 0); // flat-ok: her own body's frame
const AHEAD: Readonly<Vector3> = new Vector3(-0.35, 0.1, 1);
const DOWN: Readonly<Vector3> = new Vector3(0.12, -1, 0.3).normalize();
/** Looking at what is in the carton. */
const LOOKS = /* @__PURE__ */ new Quaternion().setFromEuler(new Euler(0.14, -0.1, 0, 'YXZ'));

const way = new Vector3();
const goal = new Vector3();
const carton = new Vector3();
const pot = new Vector3();
const along = new Vector3();
const from = new Vector3();
const back = new Quaternion();
const headTurn = new Quaternion();

/** Turns `arm` until its hand is as near `to` as it goes; `side` 1 is her right. */
function reach(arm: Object3D, side: 1 | -1, to: Readonly<Vector3>, on: number, hand: Vector3): void {
  way.copy(to);
  way.x -= side * KID_ARM.out;
  way.y -= KID_ARM.up;
  way.normalize();
  const turn = arm.rotation;
  turn.set(lerp(turn.x, Math.atan2(-way.z, -way.y), on), 0, lerp(turn.z, Math.asin(way.x), on));
  hand.set(0, -KID_HAND_DROP, 0).applyEuler(turn).add(way.set(side * KID_ARM.out, KID_ARM.up, 0));
}

/** Where the carton and the chip in her other hand go, in her body's frame. */
export interface ChipPlaces {
  readonly at: Vector3;
  readonly turn: Quaternion;
  readonly chipAt: Vector3;
  readonly chipTurn: Quaternion;
}
export const newChipPlaces = (): ChipPlaces => ({ at: new Vector3(), turn: new Quaternion(), chipAt: new Vector3(), chipTurn: new Quaternion() });

/** Lays `meal` over whatever posed her. */
export function poseChips(rig: EatingRig, picks: Picks, meal: ChipMeal, out: ChipPlaces): void {
  const { on, chip, u, dips, away } = meal;
  const { places } = picks;
  reach(rig.rightArm, 1, HOLDS, on, carton);
  rig.rightArm.rotation.x += Math.sin(away * Math.PI) * 0.7;
  out.at.copy(carton.add(CARTON));
  out.turn.identity();

  const bites = chipBites();
  const place = places[Math.min(chip, places.length - 1)]!;
  const lifted = TAKEN + OUT;
  const dipped = lifted + (dips ? DIP : 0);
  const first = dipped + UP;
  if (picks.pot) pot.set(...picks.pot).add(out.at);

  // Her hand: from the last bite, or her side, to the chip, clear of the carton, over the pot, and up.
  goal.set(...place.at).add(out.at);
  // Out round her chin on every way past it.
  let aside = 0;
  if (u < TAKEN) {
    const t = smoothstep(0, TAKEN, u);
    goal.lerpVectors(chip > 0 ? bites[1]!.hand : CLEAR, goal, t);
    aside = Math.sin(t * Math.PI) * 0.14;
  } else if (u < lifted) {
    const t = smoothstep(TAKEN, lifted, u);
    goal.lerp(CLEAR, t);
    aside = Math.sin(t * Math.PI) * 0.1;
  } else if (u < dipped) goal.lerpVectors(CLEAR, OVER_POT, Math.sin(smoothstep(lifted, dipped, u) * Math.PI));
  else if (u < first) {
    const t = smoothstep(dipped, first, u);
    goal.lerpVectors(CLEAR, bites[0]!.hand, t);
    aside = Math.sin(t * Math.PI) * 0.09;
  }
  else {
    const t = smoothstep(first + BITE + 0.05, first + BITE + CHEW - 0.05, u);
    goal.lerpVectors(bites[0]!.hand, bites[1]!.hand, t);
    aside = Math.sin(t * Math.PI) * 0.05;
  }
  goal.x -= aside;
  reach(rig.leftArm, -1, chip < places.length ? goal : CLEAR, on, from);

  // The chip: as it stood, hanging, its end in the pot, and round to her mouth.
  along.set(...place.to).sub(way.set(...place.at)).normalize();
  const hanging = smoothstep(TAKEN, lifted, u);
  along.lerp(DOWN, hanging);
  if (dips && u >= lifted && u < dipped) along.lerp(way.copy(pot).sub(from).normalize(), Math.min(1, Math.sin(smoothstep(lifted, dipped, u) * Math.PI) * 1.4));
  if (u >= dipped) {
    const t = smoothstep(dipped, first, u);
    const s = 1 - t;
    const second = smoothstep(first + BITE + 0.05, first + BITE + CHEW - 0.05, u);
    way.lerpVectors(bites[0]!.along, bites[1]!.along, second);
    along.multiplyScalar(s * s).addScaledVector(AHEAD, 2 * s * t).addScaledVector(way, t * t);
  }
  along.normalize();
  out.chipTurn.setFromUnitVectors(FULL, along);
  out.chipAt.copy(from).addScaledVector(along, HELD);
  if (hanging < 1) out.chipAt.lerp(way.set(...place.at).add(out.at), 1 - hanging);

  const nearer = smoothstep(first + BITE + 0.05, first + BITE + CHEW - 0.05, u);
  headTurn.copy(LOOKS).slerp(back.copy(bites[0]!.head).slerp(bites[1]!.head, nearer), meal.up);
  rig.head.quaternion.slerp(headTurn, on);
  rig.head.rotation.x += meal.chew * 0.045 * on;
  rig.head.position.y = lerp(rig.head.position.y, KID_HEAD_HEIGHT, on * meal.up);
}

/** Hung on her left arm itself, where `at` and `turn` put it. */
export function inHerOtherHand(rig: EatingRig, held: Object3D, at: Vector3, turn: Quaternion): void {
  back.copy(rig.leftArm.quaternion).invert();
  held.quaternion.copy(back).multiply(turn);
  held.position.copy(at).sub(rig.leftArm.position).applyQuaternion(back);
}
