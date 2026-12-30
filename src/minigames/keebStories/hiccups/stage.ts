import { CircleGeometry, Color, Group, MathUtils, Mesh, SphereGeometry, Vector3 } from 'three';
import type { Expression } from '../../../art/style/faces';
import { toonMaterial } from '../../../art/style/materials';
import { PALETTE } from '../../../core/palette';
import { playGulp, playLiftDing, playOpenChime, playSecretThunk, playSquirt, playSurpriseChime } from '../../../ui/chime';
import { KEEB_HOUSE_MODEL } from '../../../world/keebHouse/model';
import { blinking, createHer, type HerPose } from '../her';
import { createHim, type HimPose } from '../him';
import { createRoom, seatGuests } from '../room';
import { createEye } from '../shots';
import { KEEB_KERB_SIZE, SEAT_HEIGHT, STOOL_HEIGHT, TABLE_HEIGHT } from '../sizes';
import type { Cast, Cue, StoryStage } from '../story';
import { ease, swell, talking } from '../timetable';
import { AT, LINES, HICS } from './script';
import { HICCUPS_SHOTS, HOUSE_SIZE, OUTSIDE_X } from './shots';

const HER_X = -1.28;
const HIS_X = 1.42;
/** The table, smaller than for a feast. */
const TABLE = [0.54, 0.92, 0.54] as const;
/** How much lower it and his stool are for her in her wheelchair, who sits lower than on his chair. */
const LOWER = 0.24;
/** Behind him, where she cannot be seen; and up at his elbow. */
const BEHIND = [1.45, -1.65] as const;
const BOO = [0.15, -1.3] as const;
/** Beside her chair, where she lands off it, and away. */
const DOWN = [-1.95, 0.8] as const;
const AWAY = [-3, 1.4] as const;
/** Out on the grass, and how high his doorstep is. */
const OUT_Z = 7.7;
const STEP = 0.07 * HOUSE_SIZE;
const AFTER = AT.end + 9;
const UP_L: Readonly<Vector3> = new Vector3(0.62, 0.78, 0.2);
const UP_R: Readonly<Vector3> = new Vector3(-0.62, 0.78, 0.2);
/** Both hands over his mouth. */
const HUSH_L: Readonly<Vector3> = new Vector3(-0.4, 0.2, 0.9);
const HUSH_R: Readonly<Vector3> = new Vector3(0.4, 0.2, 0.9);

/** Up and down, and up and down a little: from `from`, metres for one metre high. */
function hop(at: number, from: number, long = 0.55): number {
  const u = (at - from) / long;
  if (u <= 0 || u >= 1.6) return 0;
  return u < 1 ? 4 * u * (1 - u) : (u - 1) * (1.6 - u) * 2.2;
}

function stepAt(z: number): number {
  return STEP * (1 - ease(z, 5.4, 5.8));
}

export function stageHiccups({ him: figure, her: kid, guests: pets, calm }: Cast): StoryStage {
  const model = KEEB_HOUSE_MODEL.loaded;
  if (!model) throw new Error(`${KEEB_HOUSE_MODEL.name} has not loaded`);
  const room = createRoom();
  const { scene, lamp, put, own } = room;
  const eye = createEye(HICCUPS_SHOTS, AT.end);
  /** How high all but he and she are thrown. */
  const gentle = calm ? 0.25 : 1;
  const him = createHim(figure, room);
  const her = createHer(kid, room, 'afoot');
  const guests = seatGuests(room, pets);

  // ---- a table for two
  const table = put('table', 0, 0, 0);
  const lower = kid.wheelchair ? LOWER : 0;
  table.scale.set(TABLE[0], TABLE[1] - lower / TABLE_HEIGHT, TABLE[2]);
  // In her own wheelchair she needs none of his, and that place is hers.
  const chair = kid.wheelchair ? null : put('chair', HER_X - 0.14, 0, -0.12, 0.85);
  const stool = put('stool', HIS_X, 0, 0);
  stool.scale.y = 1 - lower / STOOL_HEIGHT;
  const top = TABLE_HEIGHT * TABLE[1] - lower;
  // Higher up its beam: she jumps for joy under it with a hat on.
  lamp.position.y += 0.4;
  const laid = [
    ['juice', -0.44, 0.34, 1.15],
    ['juice', 0.4, 0.38, 1.15],
    ['berries', 0, -0.12, 0.95],
    ['plate', -0.36, -0.36, 0.6],
    ['plate', 0.4, -0.36, 0.6],
  ].map(([name, x, z, scale], k) => {
    const thing = put(name as string, x as number, top, z as number, k * 0.9);
    thing.scale.setScalar(scale as number);
    return { thing, k, yaw: k * 0.9 };
  });

  // ---- his house, from outside
  const indoors = scene.background;
  const outdoors = new Color(PALETTE.skyDayBottom);
  const outside = new Group();
  outside.position.x = OUTSIDE_X;
  outside.scale.setScalar(HOUSE_SIZE);
  scene.add(outside);
  const house = model.createKeebHouseExterior();
  const grass = own(toonMaterial(PALETTE.grass));
  const lawn = new Mesh(own(new CircleGeometry(24, 40)), grass);
  lawn.rotation.x = -Math.PI / 2; // flat-ok: a set of its own, not the park
  const hill = own(new SphereGeometry(1, 24, 10));
  const hillGrass = own(toonMaterial(PALETTE.grassDark));
  outside.add(house.root, lawn);
  for (const [x, z, wide, high] of [[-11, -15, 13, 5], [9, -17, 15, 4]] as const) {
    const rise = new Mesh(hill, hillGrass);
    rise.position.set(x, -0.5, z);
    rise.scale.set(wide, high, 7);
    outside.add(rise);
  }

  const crown = new Vector3();
  const isOutside = (at: number): boolean => (at >= AT.outside && at < AT.stop - 0.1) || at >= AT.quiet;
  /** How high a hiccup has thrown him, metres. */
  const thrown = (at: number): number => HICS.reduce((most, { at: from, big }) => Math.max(most, hop(at, from) * (0.2 + big * 0.5)), 0);
  /** …and things on the floor of his room: only the bigger ones. */
  const shaken = (at: number): number => gentle * HICS.reduce((most, { at: from, big }) => Math.max(most, hop(at, from + 0.04) * Math.max(0, big - 0.35) * 0.75), 0);

  const howHeIs = (at: number): HimPose => {
    const hic = HICS.reduce((most, { at: from }) => Math.max(most, swell(at, from, from + 0.5, 0.05, 0.3)), 0);
    // Down, just before each.
    const coming = HICS.reduce((most, { at: from }) => Math.max(most, swell(at, from - 0.35, from + 0.03, 0.3, 0.03)), 0);
    const held = swell(at, AT.hold + 0.4, AT.hic3, 0.5, 0.1);
    const boo = hop(at, AT.boo + 0.12, 1.1);
    const startled = swell(at, AT.boo + 0.08, AT.boo + 1.3, 0.08, 0.3);
    const glad = swell(at, AT.juice, AT.hic - 0.5, 0.3) * 0.6 + swell(at, AT.gone, AT.quiet, 0.3) + swell(at, AT.bless + 0.3, AFTER, 0.3);
    const worried = swell(at, AT.stop, AT.boo, 0.3);
    const bounce = Math.abs(Math.sin(at * 5.2)) * 0.12 * glad;
    const pose = {
      width: KEEB_KERB_SIZE,
      inhale: Math.max(hic, startled),
      full: held,
      puff: held * 0.4,
      squash: coming * 0.7 + held * Math.abs(Math.sin(at * 16)) * 0.08,
      nod: worried * 0.12 * (1 - hic),
      grin: glad > 0 ? 1 : 0,
      earDroop: worried * (1 - hic) * 0.8,
      earRaise: [hic * 1.3 + startled * 1.5 + glad * 0.35, hic * 1.3 + startled * 1.5 + glad * 0.35] as const,
      expression:
        at < AT.hic ? 'gleeful' as const
        : at < AT.hold ? 'surprised' as const
        : at < AT.stop - 0.1 ? 'puffy' as const
        : at < AT.boo ? 'shy' as const
        : at < AT.boo + 1.4 ? 'surprised' as const
        : 'gleeful' as const,
      open: Math.max(hic * 0.75, startled * 0.8, talking(at, LINES)),
      left: held > 0 ? [HUSH_L, held] as const : [UP_L, Math.max(glad, startled)] as const,
      right: held > 0 ? [HUSH_R, held] as const : [UP_R, Math.max(glad, startled)] as const,
    };
    if (at >= AT.quiet) {
      // Out of the door, he first and she after him, to see what that was.
      const out = ease(at, AT.door + 0.15, AT.bless + 0.3);
      const z = MathUtils.lerp(4.7, OUT_Z, out);
      return { ...pose, x: OUTSIDE_X + 0.15 + 0.6 * ease(z, 6.2, OUT_Z), y: bounce + stepAt(z), z, yaw: -0.2, walk: at * 2.6, stride: out > 0 && out < 1 ? 1 : 0 };
    }
    // To and fro, looking for her.
    const seek = swell(at, AT.hide + 1, AT.boo, 0.4, 0.1);
    return {
      ...pose,
      x: HIS_X,
      y: STOOL_HEIGHT - lower + 0.05 + thrown(at) + shaken(at) + boo * 0.75 + bounce,
      z: 0,
      yaw: MathUtils.lerp(-0.7, -0.15 + Math.sin(at * 2.4) * 0.55, seek),
    };
  };

  const herFace = (at: number): Expression => {
    if (HICS.some(({ at: from }) => at >= from && at < from + 1.2) || (at >= AT.outside && at < AT.stop)) return 'surprised';
    if (at >= AT.stop && at < AT.hide) return at < AT.stop + 1 ? 'neutral' : 'happy';
    if (at >= AT.houseHic && at < AT.bless + 0.4) return 'surprised';
    return blinking(at, 'happy');
  };
  // Further back, for her wheels.
  const behindZ = BEHIND[1] - (kid.wheelchair ? 0.2 : 0);
  const howSheIs = (at: number): HerPose => {
    const face = herFace(at);
    if (at >= AT.quiet) {
      const out = ease(at, AT.door + 0.5, AT.bless + 0.7);
      const z = MathUtils.lerp(3.8, OUT_Z, out);
      const laugh = swell(at, AT.bless + 0.8, AFTER, 0.3);
      return { x: OUTSIDE_X - 0.1 - 0.65 * ease(z, 6.4, OUT_Z), z, yaw: 0.25, walking: out > 0 && out < 1 ? 1 : 0, walked: out * 3.8, lift: stepAt(z), hop: laugh * Math.abs(Math.sin(at * 6)) * 0.08, cheer: laugh * 0.6, face };
    }
    if (at >= AT.hide + 0.9) {
      const boo = ease(at, AT.boo - 0.12, AT.boo + 0.16);
      const glad = swell(at, AT.gone, AT.quiet, 0.3);
      return {
        x: MathUtils.lerp(BEHIND[0], BOO[0], boo),
        z: MathUtils.lerp(behindZ, BOO[1], boo),
        yaw: 0.35 + boo * 0.35,
        sit: 1 - boo,
        // Down behind him in her wheelchair, too.
        lean: kid.wheelchair ? 0.4 * (1 - boo) : 0,
        nod: kid.wheelchair ? 0.3 * (1 - boo) : 0,
        hop: hop(at, AT.boo - 0.05, 0.6) * 0.35 + glad * Math.abs(Math.sin(at * 6)) * 0.08,
        cheer: swell(at, AT.boo - 0.05, AT.boo + 1.5, 0.12, 0.4) + glad * 0.6,
        face,
      };
    }
    // At the table; then an idea, up, off the side of her chair, and away.
    const up = ease(at, AT.hide - 0.3, AT.hide);
    const off = ease(at, AT.hide - 0.05, AT.hide + 0.4);
    const down = ease(at, AT.hide + 0.2, AT.hide + 0.45);
    const going = ease(at, AT.hide + 0.35, AT.hide + 1);
    return {
      x: MathUtils.lerp(MathUtils.lerp(HER_X, DOWN[0], off), AWAY[0], going),
      z: MathUtils.lerp(DOWN[1] * off, AWAY[1], going),
      yaw: MathUtils.lerp(0.85, -1, ease(at, AT.hide - 0.05, AT.hide + 0.4)),
      sit: 1 - up,
      lift: kid.wheelchair ? shaken(at) : SEAT_HEIGHT * (1 - down) + Math.sin(off * Math.PI) * 0.15 + shaken(at) * 1.15,
      walking: swell(at, AT.hide + (kid.wheelchair ? 0 : 0.35), AT.hide + 1, 0.1),
      walked: going * 1.3,
      nod: -0.06 * swell(at, AT.hic2, AT.hold, 0.3),
      cheer: swell(at, AT.stop + 1.1, AT.hide + 0.1, 0.2) * 0.5,
      face,
    };
  };

  const pose = (at: number, dt: number): void => {
    const out = isOutside(at);
    him.pose(at, dt, howHeIs(at));
    her.pose(at, dt, howSheIs(at));
    scene.background = out ? outdoors : indoors;
    // Not until the door opens: a house in the air has no feet under it.
    figure.root.visible = kid.root.visible = at < AT.quiet || at >= AT.door + 0.3;
    outside.visible = out;

    // ---- all that hops
    const floor = shaken(at);
    table.position.y = floor * 0.8;
    table.rotation.z = floor * 0.12;
    stool.position.y = floor;
    if (chair) {
      chair.position.y = floor;
      const back = ease(at, AT.hide, AT.hide + 0.4);
      chair.position.x = HER_X - 0.14 - back * 0.1;
    }
    for (const { thing, k, yaw } of laid) {
      // Each its own way, and higher than the table.
      const up = gentle * HICS.reduce((most, { at: from, big }) => Math.max(most, hop(at, from + 0.05, 0.5 + (k % 3) * 0.07) * (0.16 + big * 0.5) * (0.75 + (k % 2) * 0.4)), 0);
      thing.position.y = top + up;
      thing.rotation.set(Math.sin(k * 2.3) * up * 0.5, yaw + up * 1.5, Math.cos(k * 1.7) * up * 0.5);
    }
    lamp.rotation.z = Math.sin(at * 1.3) * 0.03 + gentle * HICS.reduce((sum, { at: from, big }) => sum + swell(at, from, from + 1.8, 0.1, 1.6) * Math.sin((at - from) * 8) * 0.22 * big, 0);
    guests.pose(at, dt, { face: herFace(at), look: [figure.root.position.x, 1.8], hop: swell(at, AT.gone, AT.quiet, 0.3), lift: floor });

    // ---- the house: down before each, up off the grass, and its door flaps
    if (out) {
      const own = at >= AT.quiet;
      const hics = own ? [{ at: AT.houseHic, big: 1.2 }] : HICS;
      const up = hics.reduce((most, { at: from, big }) => Math.max(most, hop(at, from, 0.7) * big), 0);
      const low = hics.reduce((most, { at: from }) => Math.max(most, swell(at, from - 0.4, from + 0.03, 0.35, 0.03), swell(at, from + 0.62, from + 0.95, 0.08, 0.2) * 0.8), 0);
      house.house.position.y = up * 1.25 * gentle;
      const flat = (0.13 * low - 0.07 * up) * Math.max(gentle, 0.4);
      house.house.scale.set(1 + flat * 0.6, 1 - flat, 1 + flat * 0.6);
      house.house.rotation.z = Math.sin(at * 9) * 0.035 * up * gentle;
      house.openDoor(own ? Math.max(up * 0.35, ease(at, AT.door - 0.1, AT.door + 0.25)) : up * 0.45);
    }

    const speaking = at >= AT.boo - 0.1 && at < AT.boo + 1.6;
    if (speaking) her.crown(crown);
    else if (at >= AT.bless) crown.set(OUTSIDE_X, 2.75, OUT_Z);
    else if (out && at < AT.door) crown.set(OUTSIDE_X + 0.4 * HOUSE_SIZE, 5.6 * HOUSE_SIZE, 0);
    else him.crown(crown);
    eye.aim(at);
    eye.camera.updateMatrixWorld();
  };

  const hicSound = (big: number): void => {
    playGulp(Math.round(14 - big * 6));
    if (big > 0.4) playSecretThunk();
  };
  const cues: readonly Cue[] = [
    [AT.juice, playSurpriseChime],
    ...HICS.map(({ at, big }): Cue => [at, () => hicSound(big)]),
    [AT.hide, playLiftDing],
    [AT.boo, playSurpriseChime],
    [AT.boo + 0.1, playSquirt],
    [AT.gone, playOpenChime],
    [AT.houseHic, () => hicSound(1.6)],
    [AT.houseHic + 0.65, playSecretThunk],
    [AT.bless, playOpenChime],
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
      house.dispose();
      room.dispose();
    },
  };
}
