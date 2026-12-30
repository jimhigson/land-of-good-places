import { Group, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { KID_HEAD_HEIGHT, type KidHandle } from '../../../art/models/kid';
import { poseInWheelchair } from '../../../art/models/wheelchair';
import type { Expression } from '../../../art/style/faces';
import { EAT_BITES, playBite, playBreathIn, playBurp, playEatingSound, playGulp, playOpenChime, playSurpriseChime } from '../../../ui/chime';
import type { KeebKerbMouth } from '../../keebKerb/mouth';
import { biggestThatFits } from '../fits';
import { createRoom, seatGuests } from '../room';
import { createEye } from '../shots';
import { KEEB_KERB_SIZE, SEAT_HEIGHT, STOOL_HEIGHT, TABLE_HEIGHT } from '../sizes';
import type { Cast, Cue, StoryStage } from '../story';
import { createAir, flyIn, morsel, type Morsel, type Way } from '../swallow';
import { LINED_UP, swell, talking, type Flight } from '../timetable';
import { reachOut } from '../reach';
import { endOnPets, shareOut } from '../share';
import { holdOut, shouldersOf } from './hands';
import { AT, BITES, LINES, PET_BITES, PETS_EAT, CLOTH_FLIGHT, flights, type Menu, mouthFor, mouthOpen } from './script';
import { DINNER_SHOTS } from './shots';

/**
 * **The dinner as it is seen**: his room, the feast, him, her and her pets, and
 * where all of them are at any moment of `script.ts`. No page and no save here,
 * so `test/keebDinnerFits.test.ts` measures the very dinner she watches.
 */

/** She sits on one side of the table, he stands on his stool at the other, both turned a little to the camera. */
const HER_X = -2.15;
const HIS_X = 2.12;
const TO_CAMERA = 0.4;
/** How wide he is, metres, before dinner, and how much bigger after. */
const GROWS = 0.4;
/** He turns this much more to the camera to eat, so his open mouth is seen. */
const TURNS = 0.4;
const DISH_SCALE = 1.12;
/** Round the table: how far out the dishes stand, and her plate. */
const DISH_RING = 1.02;
/** The tablecloth, gathered up as it is sucked in. */
const BUNCHED: Readonly<Vector3> = new Vector3(0.36, 1.3, 0.4);
/** Where his hand goes from his shoulder, in his own frame: out with the biscuit, and to his mouth. */
const HELD_UP: Readonly<Vector3> = new Vector3(0.6, 0.3, 0.74);
const TO_HIS_MOUTH: Readonly<Vector3> = new Vector3(-0.5, 0.32, 0.9);
/** Where her pets' bit was in his half. */
const END_OF_HIS: Readonly<Vector3> = new Vector3(0.11, 0.04, 0.21);
/** In her wheelchair she rolls up to the table as the curtain opens: from this far back, metres, and there by then. */
const ROLLS_UP = 0.7;
const ROLLED_UP = 1.9;
/** After it is all over: the last of it is held until the curtain is down. */
const AFTER = AT.end + 9;

export interface DinnerCast extends Cast {
  readonly menu: Menu;
}

export interface DinnerStage extends StoryStage {
  readonly mouth: KeebKerbMouth;
  readonly flights: readonly Flight[];
  /** All he eats and when, in order, the tablecloth last. */
  readonly eaten: readonly { readonly thing: Group; readonly flight: Flight; readonly small: number }[];
  readonly her: KidHandle;
  /** Her half of the biscuit. */
  readonly hers: Group;
}

export function stageDinner({ him, her, guests: pets, menu }: DinnerCast): DinnerStage {
  her.root.updateMatrixWorld(true);
  const hips = her.limbs.leftLeg.getWorldPosition(new Vector3()).y;
  const herSeat = SEAT_HEIGHT - hips + 0.12;
  // In her own wheelchair the place at the table is hers and his chair is not
  // there. She sits lower in it, so the table and his stool are lower too: all
  // else is where it was, and the floor comes up to meet her wheels.
  const wheels = her.wheelchair;
  const level = wheels ? herSeat : 0;
  const room = createRoom(level);
  const { scene, lamp, put } = room;
  const eye = createEye(endOnPets(DINNER_SHOTS, pets.length, PETS_EAT, level), AT.end);

  // ---- the room
  const table = put('table', 0, level, 0);
  table.scale.y = 1 - level / TABLE_HEIGHT;
  // Its back clear of the back of her head.
  const chair = wheels ? null : put('chair', HER_X - 0.22, 0, -0.07, Math.PI / 2 - TO_CAMERA);
  const stool = put('stool', HIS_X, level, 0);
  stool.scale.y = 1 - level / STOOL_HEIGHT;

  // ---- the feast
  const top = TABLE_HEIGHT + 0.03;
  const cloth = put('cloth', 0, 0, 0);
  const plateAt = new Vector3(-0.96, top, 0.12);
  const plate = put('plate', plateAt.x, top, plateAt.z);
  const laid: Morsel[] = [];
  const lay = (name: string, x: number, y: number, z: number, yaw: number): void => {
    const thing = put(name, x, y, z, yaw);
    thing.scale.setScalar(DISH_SCALE);
    laid.push(morsel(thing));
  };
  menu.round.forEach((dish, i) => {
    const round = ((i + 1) / 8) * Math.PI * 2;
    lay(dish, -Math.cos(round) * DISH_RING, top, Math.sin(round) * DISH_RING, i * 0.7);
  });
  lay(menu.middle, 0.05, top, 0, 0.3);
  lay(menu.hers, plateAt.x, top + 0.04, plateAt.z, 0);
  const clothes = morsel(cloth, BUNCHED);
  /** In the order he eats them: the smallest first, and hers last. */
  const roomy = { across: 0.4, up: 0.3 };
  const need = (one: Morsel): number => -biggestThatFits(one.corners, one.middle, roomy, 9);
  const hersToo = laid.pop()!;
  /** Up over her hands, and flat until it is. */
  const hersGoes: Way = { by: new Vector3(-0.25, 2, 0.45), turned: hersToo.facing };
  const feast = [...laid.sort((a, b) => need(a) - need(b)), hersToo];
  const going = flights(feast.length);

  // ---- him
  him.setSize(KEEB_KERB_SIZE);
  him.root.position.set(HIS_X, STOOL_HEIGHT + 0.05, 0);
  him.root.rotation.y = -Math.PI / 2 + TO_CAMERA;
  scene.add(him.root);
  const { mouth } = him;
  const hisArm = him.root.getObjectByName('keebKerb-arm-L')!;
  const hisHand = him.root.getObjectByName('keebKerb-hand-L')!;
  const hisArmAtRest = hisArm.quaternion.clone();

  // ---- her
  her.root.rotation.y = Math.PI / 2 - TO_CAMERA;
  scene.add(her.root);
  her.root.position.set(HER_X, herSeat, 0);
  const shoulders = shouldersOf(her.limbs);
  let herFace: Expression | null = null;

  const guests = seatGuests(room, pets);

  // ---- the biscuit, and the air rushing in
  /** A half: whole, with one bite out of it, and with two. */
  const biscuit = (name: string): Group => {
    const half = put(name, 0, 0, 0);
    half.add(room.make(`${name}1`), room.make(`${name}2`));
    return half;
  };
  const left = biscuit('lefthalf');
  // Her pets have the end of his.
  const right = pets.length === 0 ? biscuit('righthalf') : put('rightshort', 0, 0, 0);
  if (pets.length > 0) right.add(room.make('righthalf2'), room.make('righthalf3'));
  const shared = shareOut(room, pets, {
    name: 'petbit',
    size: 1.15,
    flight: (i) => ({ from: AT.share + 0.15 + i * 0.16, to: AT.share + 1.35 + i * 0.16 }),
    bites: PET_BITES,
    tipped: 1.15,
  });
  const air = createAir(room, mouth);

  const crown = new Vector3();
  const at3 = new Vector3();
  const size3 = new Vector3();
  const palm = new Vector3();
  const inHands = new Matrix4();
  const upright = new Matrix4();
  const across = new Matrix4();
  const inward = new Vector3();

  const faceOf = (at: number): Expression => {
    const blinking = at % 3.3 > 3.18;
    if (at < AT.taste) return blinking ? 'blink' : at > AT.tada ? 'happy' : 'neutral';
    if (at < AT.full + 1) return 'surprised';
    if (at < AT.hidden) return blinking ? 'blink' : 'sad';
    // A big open mouth for each bite.
    if (BITES.some((bite) => at > bite - 0.22 && at < bite + 0.06)) return 'surprised';
    return blinking ? 'blink' : 'happy';
  };

  /** Him, `at` seconds in, and where that puts his mouth. */
  const poseHim = (at: number, dt: number, open = Math.max(mouthOpen(at, going) + swell(at, AT.munch - 0.2, AT.cheer, 0.1) * 0.5 * Math.abs(Math.cos((at - AT.munch) * 5)), talking(at, LINES))): void => {
    const breath = Math.max(swell(at, AT.taste - 0.1, AT.taste + 0.95, 0.25, 0.1), swell(at, AT.breathe, CLOTH_FLIGHT.to, 0.5, 0.12));
    const stuffed = MathUtils.smoothstep(at, AT.breathe, AT.full) * (1 - 0.45 * MathUtils.smoothstep(at, AT.burp, AT.oops));
    const gulp = going.reduce((most, flight) => Math.max(most, swell(at, flight.to, flight.to + 0.16, 0.06, 0.1)), swell(at, CLOTH_FLIGHT.to, CLOTH_FLIGHT.to + 0.3, 0.08, 0.2));
    const pleased = swell(at, AT.tada, AT.hungry, 0.3) + swell(at, AT.hidden, AFTER, 0.3) * (1 - swell(at, AT.lift, AT.cheer, 0.2));
    const burp = swell(at, AT.burp, AT.burp + 0.5, 0.12, 0.3);
    const munching = swell(at, AT.munch, AT.cheer, 0.2);
    him.setSize(KEEB_KERB_SIZE * (1 + GROWS * stuffed));
    him.root.position.y = STOOL_HEIGHT + 0.05 + pleased * Math.abs(Math.sin(at * 5.2)) * 0.12;
    him.root.position.x = HIS_X - breath * 0.12;
    him.root.rotation.y = -Math.PI / 2 + TO_CAMERA + TURNS * (swell(at, AT.eyeing, AT.breathe, 0.6) + swell(at, AT.breathe, AT.share + 0.4, 0.6));
    him.pose({
      time: at,
      dt,
      stride: 0,
      inhale: Math.max(breath, burp),
      mouthOpen: open,
      full: Math.min(1, stuffed + munching * Math.abs(Math.sin(at * 9)) * 0.5),
      puff: stuffed * 0.55 * (1 - burp * 0.6),
      squash: gulp * 0.4 + burp,
      nod: breath * -0.08 + swell(at, AT.oops - 0.6, AT.hidden, 0.4) * 0.22 + swell(at, AT.eyeing, AT.taste, 0.4) * 0.16,
      grin: pleased > 0 ? 1 : 0,
      earRaise: [pleased * 0.35, pleased * 0.35],
      earDroop: swell(at, AT.oops, AT.hidden, 0.4),
      expression:
        at < AT.eyeing ? 'gleeful'
        : at < AT.taste ? 'dreamy'
        : at < AT.breathe ? 'happy'
        : at < AT.burp ? 'full'
        : at < AT.plate ? 'surprised'
        : at < AT.hidden ? 'shy'
        : at < AT.munch ? 'gleeful'
        : at < AT.cheer ? 'happy'
        : 'gleeful',
    });
    // His arm nearer us: up with the biscuit, then round to his mouth.
    const holding = swell(at, AT.hidden, AT.cheer + 0.3, 0.4);
    const toMouth = swell(at, AT.lift, AT.cheer + 0.3, AT.munch - AT.lift, 0.3);
    reachOut(hisArm, hisHand, hisArmAtRest, at3.lerpVectors(HELD_UP, TO_HIS_MOUTH, toMouth), holding);
    him.root.updateMatrixWorld(true);
    mouth.place();
  };

  // How big each may be to go through his mouth, as it will be when it gets there.
  for (const [k, one] of [...feast, clothes].entries()) {
    const flight = going[k] ?? CLOTH_FLIGHT;
    const wide = going[k] ? mouthFor(k, going.length) : 1;
    poseHim(MathUtils.lerp(flight.from, flight.to, LINED_UP), 0, wide);
    one.small = biggestThatFits(one.corners, one.middle, { across: mouth.half.across * wide, up: mouth.half.up * wide }, DISH_SCALE);
  }

  const pose = (at: number, dt: number): void => {
    const breath = swell(at, AT.breathe, CLOTH_FLIGHT.to, 0.5, 0.12);
    poseHim(at, dt);
    him.root.localToWorld(crown.set(0, (him.rig.height + 0.12) * him.rig.frame.scale.x, 0));

    // ---- everything he eats
    going.forEach((flight, k) => {
      const one = feast[k]!;
      flyIn(one, mouth, flight, at, k, one === hersToo ? hersGoes : undefined);
      // A tremble before it goes, once he is breathing in.
      if (at > AT.breathe && at < flight.from) {
        one.thing.position.x += Math.sin(at * 41 + k * 2) * 0.015;
        one.thing.rotation.z += Math.sin(at * 37 + k) * 0.06;
      }
    });
    flyIn(clothes, mouth, CLOTH_FLIGHT, at, 0.5);
    // Her plate is left behind, spinning down on to the bare table.
    const drop = MathUtils.clamp((at - CLOTH_FLIGHT.from) / 0.9, 0, 1);
    plate.position.y = drop === 0 ? top : TABLE_HEIGHT + Math.abs(Math.sin(drop * Math.PI * 2)) * 0.22 * (1 - drop);
    plate.rotation.set(Math.sin(at * 26) * 0.2 * (drop > 0 ? 1 - drop : 0), drop * 5, 0);

    // ---- her: leant back from the wind, then down at her empty plate
    const wind = swell(at, AT.breathe + 0.2, CLOTH_FLIGHT.to, 0.5, 0.2);
    const sad = swell(at, AT.plate, AT.hidden + 0.2, 0.5);
    const eager = swell(at, AT.hungry, AT.eyeing, 0.25);
    const catching = MathUtils.smootherstep(at, AT.share, AT.caught) * (1 - MathUtils.smoothstep(at, AT.cheer, AT.cheer + 0.4));
    const lift = MathUtils.smootherstep(at, AT.lift, AT.munch - 0.25);
    // The less there is left, the higher her hands come up with it.
    const last = BITES.reduce((sum, bite, n) => sum + [0, 0.4, 0.6][n]! * MathUtils.smoothstep(at, bite - 0.35, bite - 0.05), 0);
    const biting = BITES.reduce((most, bite) => Math.max(most, swell(at, bite - 0.2, bite + 0.2, 0.18)), 0);
    const looking = swell(at, AT.caught - 0.2, AT.lift + 0.2, 0.3);
    const yaw = her.root.rotation.y;
    const back = wheels ? ROLLS_UP * (1 - MathUtils.smootherstep(at, 0, ROLLED_UP)) : 0;
    her.root.position.set(HER_X + wind * 0.1 - Math.sin(yaw) * back, herSeat + (wheels ? 0 : eager * Math.abs(Math.sin(at * 7)) * 0.05), -Math.cos(yaw) * back);
    if (wheels) {
      poseInWheelchair({ body: her.body, head: her.head, ...her.limbs }, { phase: -back * 5.7, gait: swell(at, 0.1, ROLLED_UP, 0.2, 0.5), breathe: 0, headHeight: KID_HEAD_HEIGHT });
      wheels.chair.roll(wind * 0.1 - back);
    }
    her.body.rotation.x = wind * 0.14 + Math.sin(at * 1.7) * 0.012;
    her.head.rotation.x = sad * 0.2 - eager * 0.05 + looking * 0.3 + (lift * 0.16 + biting * 0.16) * catching;
    her.head.rotation.y = swell(at, AT.feast + 0.3, AT.hungry, 0.4) * Math.sin((at - AT.feast) * 2.1) * 0.4;
    if (!wheels) {
      her.limbs.leftLeg.rotation.x = -1.35 + Math.sin(at * 3) * 0.07 * (1 - sad);
      her.limbs.rightLeg.rotation.x = -1.35 - Math.sin(at * 3) * 0.07 * (1 - sad);
    }
    const hands = -0.75 - eager * 1.5 - wind * 0.9 + sad * 0.45;
    // Off her wheels once she is there.
    const free = wheels ? MathUtils.smootherstep(at, ROLLED_UP - 0.4, ROLLED_UP + 0.2) : 1;
    for (const [arm, sign] of [[her.limbs.leftArm, 1], [her.limbs.rightArm, -1]] as const) {
      arm.rotation.set(MathUtils.lerp(arm.rotation.x, hands + sign * eager * Math.sin(at * 9) * 0.2, free), 0, arm.rotation.z * (1 - free));
    }
    holdOut(her.limbs, shoulders, catching, lift, last, inHands);
    const face = faceOf(at);
    if (face !== herFace) her.setExpression((herFace = face));
    her.update?.(dt);
    her.root.updateMatrixWorld(true);
    inHands.premultiply(her.body.matrixWorld);

    // ---- the biscuit: out from behind him and up in his hand, snapped, and
    // her half over to her two hands; then each to its own mouth.
    const found = MathUtils.smootherstep(at, AT.hidden, AT.hidden + 0.7);
    const bitten = at < AT.munch ? 0 : BITES.filter((bite) => at >= bite).length;
    left.visible = right.visible = found > 0 && bitten < EAT_BITES;
    if (left.visible) {
      const parted = MathUtils.smoothstep(at, AT.snap, AT.snap + 0.25);
      hisHand.getWorldPosition(palm);
      // Held up: its long way up, its face between his front and us.
      upright.makeBasis(at3.copy(mouth.across).addScaledVector(mouth.out, -0.8).normalize(), size3.copy(mouth.out).addScaledVector(mouth.across, 0.8).normalize(), inward.copy(mouth.up).negate());
      upright.setPosition(at3.copy(palm).addScaledVector(mouth.up, 0.3 * found).addScaledVector(mouth.out, 0.1));
      // To his mouth: from his palm along to his lips.
      size3.copy(mouth.middle).addScaledVector(mouth.up, mouth.half.up * 0.3).addScaledVector(mouth.out, 0.04).sub(palm).addScaledVector(mouth.out, 0.06).normalize();
      at3.copy(mouth.out).addScaledVector(size3, -mouth.out.dot(size3)).normalize();
      across.makeBasis(inward.crossVectors(at3, size3), at3, size3);
      across.setPosition(size3.multiplyScalar(0.2).add(palm).addScaledVector(mouth.out, 0.1));
      blend(right, upright, across, lift, 0);
      right.position.addScaledVector(mouth.across, parted * 0.05);
      const over = MathUtils.smootherstep(at, AT.share, AT.caught);
      blend(left, upright, inHands, over, 0.75);
      left.position.addScaledVector(mouth.across, -parted * 0.1 * (1 - over));
      left.position.y += parted * 0.1 * (1 - over);
      for (const half of [left, right]) {
        half.scale.setScalar(found);
        half.children.forEach((step, i) => (step.visible = i === bitten));
      }
    }

    // ---- her pets, watching it go, and sliding a little towards him
    const chew = shared.chewing(at);
    guests.pose(at, dt, { face, look: [HIS_X * 0.4, 2.6], hop: eager + swell(at, AT.share, AFTER, 0.3) * (1 - 0.8 * chew), wind, lift: level, chew });
    shared.pose(at, (into, turned) => right.getWorldQuaternion(turned) && right.localToWorld(into.copy(END_OF_HIS)), found);
    lamp.rotation.z = Math.sin(at * 1.3) * 0.03 - wind * 0.3;

    // ---- and last her pets, with nobody in front of them
    const alone = pets.length > 0 && at >= PETS_EAT;
    for (const one of [table, chair, stool, plate, him.root, her.root]) if (one) one.visible = !alone;
    if (alone) left.visible = right.visible = false;

    // ---- the air
    air.pose(at, breath);
    eye.aim(at);
    eye.camera.updateMatrixWorld();
  };

  pose(0, 0);
  return {
    scene,
    camera: eye.camera,
    crown,
    cues: [
      [AT.tada, playSurpriseChime],
      [AT.taste, () => playBreathIn(0.8)],
      ...Array.from({ length: 6 }, (_, i): Cue => [AT.breathe + i, () => playBreathIn(1.25)]),
      ...going.map((flight, k): Cue => [flight.to, () => playGulp(k)]),
      [CLOTH_FLIGHT.to, () => playGulp(going.length + 2)],
      [AT.burp, playBurp],
      [AT.hidden + 0.2, playOpenChime],
      [AT.munch, playEatingSound],
      ...(pets.length > 0 ? PET_BITES.slice(1).map((bite): Cue => [bite, playBite]) : []),
    ],
    mouth,
    flights: going,
    eaten: [...feast, clothes].map((one, k) => ({ thing: one.thing, flight: going[k] ?? CLOTH_FLIGHT, small: one.small })),
    her,
    hers: left,
    pose,
    resize: eye.resize,
    dispose() {
      him.dispose();
      her.dispose?.();
      guests.dispose();
      air.dispose();
      room.dispose();
    },
  };
}

const fromAt = new Vector3();
const toAt = new Vector3();
const fromTurn = new Quaternion();
const toTurn = new Quaternion();
const noScale = new Vector3();

/** Part of the way from one place to another, up over an arch `high`. */
function blend(thing: Group, from: Matrix4, to: Matrix4, u: number, high: number): void {
  from.decompose(fromAt, fromTurn, noScale);
  to.decompose(toAt, toTurn, noScale);
  thing.position.lerpVectors(fromAt, toAt, u);
  thing.position.y += Math.sin(u * Math.PI) * high;
  thing.quaternion.slerpQuaternions(fromTurn, toTurn, u);
}
