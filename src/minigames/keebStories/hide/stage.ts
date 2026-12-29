import { MathUtils, Matrix4, Vector3, type Group } from 'three';
import type { Expression } from '../../../art/style/faces';
import { playBreathIn, playLiftDing, playOpenChime, playPurr, playSurpriseChime } from '../../../ui/chime';
import { blinking, createHer, type HerPose } from '../her';
import { createHim, type HimPose } from '../him';
import { createRoom, seatGuests } from '../room';
import { createEye } from '../shots';
import { KEEB_KERB_SIZE, STOOL_HEIGHT } from '../sizes';
import type { Cast, Cue, StoryStage } from '../story';
import { ease, swell } from '../timetable';
import { AT, FINDS } from './script';
import { HIDE_SHOTS, NAP, NAP_RIGHT, NAP_ROUND } from './shots';

const HER = [-1.15, 0.35] as const;
const HIS = [1.05, 0.2] as const;
/** Asleep: how wide he is, and how far back he lies, radians; the blanket is modelled to fit. */
const NAP_WIDTH = 1.24;
const LAIN_BACK = 0.55;
/** How high the blanket is swung over him. */
const LIFTED = 0.85;
/** How far to his side she sits. */
const BESIDE = 1.62;
/** The rug's thickness, and a little. */
const ON_THE_RUG = 0.05;
/** The stools his pies stand on, made low. */
const STAND = 0.42;
const UP_L: Readonly<Vector3> = new Vector3(0.62, 0.78, 0.2);
const UP_R: Readonly<Vector3> = new Vector3(-0.62, 0.78, 0.2);
/** Holding a book up in front of his eyes. */
const BOOK_L: Readonly<Vector3> = new Vector3(-0.1, 0.42, 0.9);
const BOOK_R: Readonly<Vector3> = new Vector3(0.1, 0.42, 0.9);

export function stageHide({ him: figure, her: kid, guests: pets }: Cast): StoryStage {
  const room = createRoom();
  const { scene, lamp, put } = room;
  const eye = createEye(HIDE_SHOTS, AT.end);
  const him = createHim(figure, room);
  const her = createHer(kid, room, 'afoot');
  const guests = seatGuests(room, pets);

  // ---- what he hides behind, under, in and behind: each only for its own part
  const only: { readonly thing: Group; readonly from: number; readonly to: number }[] = [];
  const during = (from: number, to: number, thing: Group, scale = 1): Group => {
    thing.scale.setScalar(scale);
    only.push({ thing, from, to });
    return thing;
  };
  const book = during(AT.book, AT.cushion, put('book', 0, 0, 0), 1.15);
  const onTop = during(AT.cushion, AT.pie, put('cushionb', 0, 0, 0), 1.25);
  during(AT.cushion, AT.pie, put('cushiona', 0.2, 0, 1.05, 0.4), 1.15);
  during(AT.cushion, AT.pie, put('cushionb', 1.75, 0, 1.15, -0.3), 1.15);
  during(AT.cushion, AT.pie, put('cushiona', 1.72, 0.3, 1.1, 0.5), 1.1);
  const stands = [[0.02, 0.75], [HIS[0], HIS[1]], [1.85, 0.95]].map(([x, z]) => during(AT.pie, AT.lost, put('stool', x!, 0, z!)));
  // Their tops overlap: the big one's is a little under the others'.
  stands.forEach((stand, k) => stand.scale.set(k === 1 ? 1.7 : 1, k === 1 ? STAND * 0.9 : STAND, k === 1 ? 1.7 : 1));
  const shelfTop = STOOL_HEIGHT * STAND + 0.02;
  during(AT.pie, AT.lost, put('pie', 0.02, shelfTop, 0.75), 1.15);
  during(AT.pie, AT.lost, put('pie', 1.85, shelfTop, 0.95), 1.15);
  const bigPie = during(AT.pie, AT.lost, put('pie', HIS[0], shelfTop - 0.03, HIS[1]));
  bigPie.scale.set(2.2, 1.5, 2.2);
  const box = during(AT.lost, Infinity, put('toybox', 0.3, 0, 1.17, 0.12), 1.35);
  const teddy = during(AT.lost, Infinity, put('teddy', 0, 0, 0), 0.9);
  const pillow = during(AT.asleep, Infinity, put('cushiona', 0, 0, 0), 1.7);
  const blanket = during(AT.blanket, Infinity, put('blanket', 0, 0, 0));
  // Its star to the front, its toys in it.
  const duck = during(AT.lost, Infinity, put('duck', 0.05, 0.42, 1.17, 2), 1.1);
  const ball = during(AT.lost, Infinity, put('ball', 0.62, 0.4, 1.15), 0.9);
  void [box, duck, ball];

  const crown = new Vector3();
  const at3 = new Vector3();
  const basis = new Matrix4();
  const back = new Vector3();

  /** Found: he pops up, laughing. */
  const foundIn = (at: number, from: number, to: number): number => swell(at, from + FINDS + 0.7, to + 1, 0.25);
  const howHeIs = (at: number): HimPose => {
    const hop = Math.abs(Math.sin(at * 5.6));
    if (at < AT.book) {
      const glad = swell(at, AT.never, AT.count - 0.2, 0.3);
      const gone = ease(at, AT.count + 0.4, AT.count + 1.9);
      const running = gone > 0 && gone < 1 ? 1 : 0;
      return {
        x: MathUtils.lerp(HIS[0], 4.4, gone),
        y: glad * hop * 0.12,
        z: HIS[1],
        yaw: MathUtils.lerp(-0.5, 1.35, ease(at, AT.count + 0.1, AT.count + 0.5)),
        tip: running * Math.sin(at * 15) * 0.1,
        width: KEEB_KERB_SIZE,
        walk: at * 3,
        stride: running,
        grin: 1,
        earRaise: [glad * 0.35, glad * 0.35],
        expression: 'gleeful',
        left: [UP_L, glad],
        right: [UP_R, glad],
      };
    }
    if (at < AT.cushion) {
      const found = foundIn(at, AT.book, AT.cushion);
      return { x: HIS[0], y: found * hop * 0.1, z: HIS[1], yaw: -0.25, width: KEEB_KERB_SIZE, grin: found, earRaise: [found * 0.4, found * 0.4], expression: found > 0 ? 'gleeful' : 'determined', left: [BOOK_L, 1 - found * 0.55], right: [BOOK_R, 1 - found * 0.55] };
    }
    if (at < AT.pie) {
      const found = foundIn(at, AT.cushion, AT.pie);
      // Flat, and as still as a cushion; his eyes go to her when she comes.
      return { x: HIS[0], y: found * hop * 0.12, z: HIS[1] - 0.1, yaw: -0.15 - 0.3 * ease(at, AT.cushion + 0.9, AT.cushion + 1.3), width: KEEB_KERB_SIZE, squash: 0.95 * (1 - found), grin: found, earRaise: [found * 0.4, found * 0.4], expression: found > 0 ? 'gleeful' : 'calm', left: [UP_L, found], right: [UP_R, found] };
    }
    if (at < AT.lost) {
      const found = foundIn(at, AT.pie, AT.lost);
      return { x: HIS[0], y: shelfTop + 0.16 + found * hop * 0.14, z: HIS[1], yaw: -0.15 - 0.3 * ease(at, AT.pie + 0.9, AT.pie + 1.3), width: KEEB_KERB_SIZE * 0.98, grin: found, earRaise: [found * 0.4, found * 0.4], expression: found > 0 ? 'gleeful' : 'calm', left: [UP_L, found], right: [UP_R, found] };
    }
    const breath = 0.5 + 0.5 * Math.sin(at * 2.1);
    return {
      x: NAP[0],
      // Out of sight he sits; as she finds him he has lain back on his cushion.
      y: at < AT.asleep ? 0 : 0.1 * NAP_WIDTH,
      z: NAP[1],
      yaw: -NAP_ROUND,
      tilt: at < AT.asleep ? 0 : -LAIN_BACK,
      width: NAP_WIDTH,
      squash: 0.2,
      puff: 0.12 * breath,
      earDroop: 1,
      // Shut tight, and smiling.
      expression: 'shy',
      open: at < AT.sit ? 0.2 * breath : 0,
    };
  };

  const herFace = (at: number): Expression => {
    if (at > AT.count && at < AT.book) return 'blink';
    if ([AT.book, AT.cushion, AT.pie].some((from) => at >= from + 0.9 && at < from + FINDS + 0.3)) return 'surprised';
    if (at >= AT.lost && at < AT.asleep) return blinking(at, 'surprised');
    if (at > AT.sit + 2.6) return 'blink';
    return blinking(at, 'happy');
  };
  const howSheIs = (at: number): HerPose => {
    const face = herFace(at);
    if (at < AT.book) return { x: HER[0], z: HER[1], yaw: 0.8 - 0.65 * ease(at, AT.count - 0.3, AT.count + 0.1), hide: ease(at, AT.count - 0.2, AT.count + 0.2), nod: 0.12 * swell(at, AT.count, AT.book, 0.3), lift: 0, face };
    for (const [from, to] of [[AT.book, AT.cushion], [AT.cushion, AT.pie], [AT.pie, AT.lost]] as const) {
      if (at >= to) continue;
      const come = ease(at, from + 0.1, from + 1.1);
      const laugh = foundIn(at, from, to);
      return { x: MathUtils.lerp(-3.4, HER[0], come), z: HER[1], yaw: MathUtils.lerp(1.4, 0.85, come), walking: swell(at, from, from + 1.15, 0.05, 0.2), walked: come * 2.25, lean: 0.12 * swell(at, from + 0.9, from + FINDS + 0.6, 0.3), point: swell(at, from + FINDS - 0.1, to + 1, 0.2), lift: laugh * Math.abs(Math.sin(at * 6)) * 0.07, face };
    }
    if (at < AT.asleep) {
      // High and low, and everywhere but behind the box.
      const look = at - AT.lost;
      return { x: HER[0], z: 0.5, yaw: 0.35 + Math.sin(look * 1.9) * 0.55, turn: Math.sin(look * 1.9) * 0.6, nod: Math.sin(look * 3.1) * 0.18, face };
    }
    // From the front of the room, clear of the oven, to his side.
    const come = ease(at, AT.asleep + 1.7, AT.blanket + 0.7);
    const sit = ease(at, AT.sit, AT.sit + 0.7);
    return {
      x: MathUtils.lerp(3.1, NAP[0] + NAP_RIGHT[0] * BESIDE, come),
      z: MathUtils.lerp(-1.3, NAP[1] + NAP_RIGHT[1] * BESIDE, come),
      yaw: -NAP_ROUND - 1.1 * (1 - sit),
      walking: swell(at, AT.asleep + 1.7, AT.blanket + 0.8, 0.1, 0.3) * 0.8,
      walked: come * 2.1,
      hold: 1 - ease(at, AT.blanket + 0.9, AT.sit),
      lean: 0.25 * swell(at, AT.blanket + 0.6, AT.sit, 0.3),
      sit,
      // Her head down on his.
      tilt: 0.36 * ease(at, AT.sit + 1.6, AT.sit + 2.8),
      nod: 0.12 * ease(at, AT.sit + 1.6, AT.sit + 2.8),
      face,
    };
  };

  const pose = (at: number, dt: number): void => {
    const how = howHeIs(at);
    him.pose(at, dt, how);
    her.pose(at, dt, howSheIs(at));
    // Not in the room while he snores: she comes in with the next picture.
    kid.root.visible = at < AT.asleep || at >= AT.blanket;
    for (const { thing, from, to } of only) thing.visible = at >= from && at < to;
    const { mouth } = him;
    if (book.visible) {
      const found = foundIn(at, AT.book, AT.cushion);
      // Stood up before his eyes, its cover to us; then down, so there he is.
      book.quaternion.setFromRotationMatrix(basis.makeBasis(mouth.across, back.copy(mouth.up), mouth.out));
      book.rotateX(Math.PI / 2); // flat-ok: turned in his own frame, in a room that is its own scene
      book.position.copy(mouth.middle).addScaledVector(mouth.up, 0.3 - found * 0.52).addScaledVector(mouth.out, 0.2);
    }
    if (onTop.visible) {
      him.crown(onTop.position, -0.22 + (how.squash ?? 0) * -0.1);
      onTop.rotation.set(0, figure.root.rotation.y + 0.5, 0.06);
    }
    if (bigPie.visible) bigPie.position.y = shelfTop - 0.03 + (how.y! - shelfTop - 0.16) * 0.4;
    if (teddy.visible) {
      // In his arms.
      teddy.position.copy(figure.root.position).addScaledVector(at3.set(-NAP_RIGHT[0], 0, -NAP_RIGHT[1]), 0.75);
      teddy.position.x += 0.25;
      teddy.rotation.y = -NAP_ROUND + 0.2;
    }
    if (pillow.visible) {
      // Behind his back.
      const [rx, rz] = [Math.cos(NAP_ROUND), Math.sin(NAP_ROUND)];
      pillow.position.set(NAP[0] - -rz * 1.1, 0.28, NAP[1] - rx * 1.1);
      pillow.rotation.set(0.75, -NAP_ROUND, 0, 'YXZ');
    }
    if (blanket.visible) {
      // Spread out over him first, and then down.
      const over = ease(at, AT.blanket + 0.7, AT.blanket + 1.3);
      const laid = ease(at, AT.blanket + 1.1, AT.sit + 0.1);
      blanket.scale.setScalar(MathUtils.lerp(0.42, NAP_WIDTH, over));
      blanket.position.copy(at3.copy(her.hands).add(back.set(Math.sin(kid.root.rotation.y) * 0.35, -0.2, Math.cos(kid.root.rotation.y) * 0.35))).lerp(back.set(NAP[0], at3.y, NAP[1]), over);
      blanket.position.y = MathUtils.lerp(MathUtils.lerp(blanket.position.y, LIFTED, ease(at, AT.blanket + 0.55, AT.blanket + 0.95)), ON_THE_RUG, laid);
      blanket.rotation.y = -NAP_ROUND + (1 - over) * 1.2;
    }
    guests.pose(at, dt, { face: herFace(at), look: at < AT.asleep ? [figure.root.position.x, 1.8] : [NAP[0], NAP[1]], hop: [AT.book, AT.cushion, AT.pie].reduce((most, from, k) => Math.max(most, at < [AT.cushion, AT.pie, AT.lost][k]! ? foundIn(at, from, AT.lost) : 0), 0) });
    lamp.rotation.z = Math.sin(at * 1.3) * 0.03;
    if (at < AT.count - 0.1 || (at >= AT.asleep && at < AT.blanket - 0.1)) him.crown(crown);
    else her.crown(crown);
    eye.aim(at);
    eye.camera.updateMatrixWorld();
    him.seenFrom(eye.camera.position);
  };

  const cues: readonly Cue[] = [
    [AT.never, playSurpriseChime],
    [AT.count, playLiftDing],
    [AT.count + 0.8, playLiftDing],
    [AT.count + 1.6, playLiftDing],
    ...[AT.book, AT.cushion, AT.pie].map((from): Cue => [from + FINDS + 0.6, playSurpriseChime]),
    [AT.asleep + 0.2, () => playBreathIn(1.1)],
    [AT.asleep + 1.6, () => playBreathIn(1.1)],
    [AT.sit + 0.9, playOpenChime],
    [AT.sit + 2.4, playPurr],
  ];
  pose(0, 0);
  return {
    scene,
    camera: eye.camera,
    crown,
    cues,
    pose,
    resize: eye.resize,
    dispose() {
      him.dispose();
      kid.dispose?.();
      guests.dispose();
      room.dispose();
    },
  };
}
