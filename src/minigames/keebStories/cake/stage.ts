import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { Expression } from '../../../art/style/faces';
import { playBite, playBreathIn, playBurp, playGulp, playLiftDing, playOpenChime, playSurpriseChime, playYum } from '../../../ui/chime';
import { blinking, createHer, type HerPose } from '../her';
import { createHim, type HimPose } from '../him';
import { createRoom, seatGuests } from '../room';
import { endOnPets, shareOut } from '../share';
import { createEye } from '../shots';
import { KEEB_KERB_SIZE, STOOL_HEIGHT } from '../sizes';
import type { Cast, Cue, StoryStage } from '../story';
import { ease, swell } from '../timetable';
import { AT, PET_BITES, PETS_EAT, VISITS, type Visit } from './script';
import { CAKE_SHOTS } from './shots';

const HER = [-1.15, 0.35] as const;
const CAKE_AT = [0.02, 0.25] as const;
const CAKE_SIZE = 1;
/** The stool it stands on, made low, so that she and he both see over it. */
const STAND = 0.42;
/** Where he stands by the cake, and out of sight. */
const HIS_X = 1.55;
const OFF_X = 4.4;
const AFTER = AT.end + 9;
const UP_L: Readonly<Vector3> = new Vector3(0.62, 0.78, 0.2);
const UP_R: Readonly<Vector3> = new Vector3(-0.62, 0.78, 0.2);
/** His hand nearer to her, out with the slice. */
const OUT_R: Readonly<Vector3> = new Vector3(-0.75, 0.15, 0.85);
/** Over his mouth. */
const SHY_L: Readonly<Vector3> = new Vector3(-0.45, 0.25, 0.9);

export function stageCake({ him: figure, her: kid, guests: pets, calm }: Cast): StoryStage {
  const room = createRoom();
  const { scene, lamp, put } = room;
  const eye = createEye(endOnPets(CAKE_SHOTS, pets.length, PETS_EAT), AT.end);
  const shake = calm ? 0 : 1;
  const him = createHim(figure, room);
  const her = createHer(kid, room, 'afoot');
  const guests = seatGuests(room, pets);

  // ---- the cake, and what is left of it after each bite
  const top = STOOL_HEIGHT * STAND + 0.02;
  const stand = put('stool', CAKE_AT[0], 0, CAKE_AT[1]);
  stand.scale.set(1.2, STAND, 1.2);
  const cakes = ['bigcake', 'bigcakeb', 'bigcakec', 'bigcaked'].map((name) => {
    const cake = put(name, CAKE_AT[0], top, CAKE_AT[1]);
    cake.scale.setScalar(CAKE_SIZE);
    // The bites on his side, and a little to us.
    cake.rotation.y = -0.6;
    return cake;
  });
  const cherry = put('bigcherry', 0, 0, 0);
  const slice = put('slice', 0, 0, 0);
  // Hers to look at a while yet: her pets do not wait.
  const shared = shareOut(room, pets, {
    name: 'petcake',
    size: 1.1,
    flight: (i) => ({ from: AT.saved + 0.7 + i * 0.16, to: AT.saved + 1.9 + i * 0.16 }),
    bites: PET_BITES,
    tipped: 0.35,
  });

  // ---- who he says he is
  const moustache = put('moustache', 0, 0, 0);
  const shade = put('lampshade', 0, 0, 0);
  const pot = put('flowerpot', 0, 0, 0);
  const leaves = put('leaves', 0, 0, 0);

  const crown = new Vector3();
  const at3 = new Vector3();
  const basis = new Matrix4();
  const turn = new Quaternion();
  const inHand = new Vector3();

  const visitAt = (at: number): Visit | undefined => VISITS.find((visit) => at >= visit.from - 0.2 && at < (visit.off ?? AT.gone) + 0.9);
  /** How far off to the side he is: 0 by the cake, 1 out of sight. */
  const offAt = (at: number): number => {
    if (at < VISITS[0].from) return ease(at, AT.go, AT.go + 1.3);
    let off = 1;
    for (const visit of VISITS) if (at >= visit.from) off = Math.max(1 - ease(at, visit.from, visit.here), visit.off === null ? 0 : ease(at, visit.off, visit.off + 0.6));
    return off;
  };
  const bittenBy = (at: number): number => VISITS.filter(({ bite }) => at >= bite).length;

  const howHeIs = (at: number): HimPose => {
    const off = offAt(at);
    const visit = visitAt(at);
    const moving = off > 0.001 && off < 0.999 ? 1 : 0;
    const dressed = at >= AT.lamp;
    // A lamp and a plant have no feet to walk on: they hop, when nobody looks.
    const hopping = moving && dressed && at < AT.gone ? Math.abs(Math.sin(at * 9)) * 0.16 : 0;
    const lunge = VISITS.reduce((most, { bite }) => Math.max(most, swell(at, bite - 0.4, bite + 0.5, 0.32, 0.42)), 0);
    const wide = VISITS.reduce((most, { bite }) => Math.max(most, swell(at, bite - 0.38, bite + 0.06, 0.26, 0.08)), 0);
    const chewing = VISITS.reduce((most, { bite }) => Math.max(most, swell(at, bite + 0.1, bite + 1, 0.1, 0.2)), 0);
    const burp = swell(at, AT.burp, AT.burp + 0.6, 0.08, 0.3);
    const shy = swell(at, AT.me - 0.2, AT.saved, 0.3);
    const glad = swell(at, AT.guard, AT.go, 0.3) * 0.7 + swell(at, AT.saved, AT.cherry, 0.3) * 0.6 + swell(at, AT.pop + 0.2, AFTER, 0.3);
    const holding = swell(at, AT.saved, AT.give + 0.7, 0.4);
    const nibble = swell(at, AT.pop - 0.3, AT.pop + 0.05, 0.2, 0.05);
    const leaving = at < VISITS[0].from ? ease(at, AT.go - 0.2, AT.go + 0.2) : (visit?.off ?? null) === null ? 0 : ease(at, visit!.off! - 0.05, visit!.off! + 0.15);
    // Too good to be true, whenever she looks.
    const innocent = visit && at > visit.back && at < AT.gone;
    return {
      x: MathUtils.lerp(HIS_X, OFF_X, off) - lunge * 0.3,
      y: hopping + lunge * 0.09 + swell(at, AT.saved - 0.35, AT.saved + 0.25, 0.25) * 0.75 + glad * Math.abs(Math.sin(at * 5.2)) * 0.12,
      z: 0.2 + lunge * 0.05,
      yaw: MathUtils.lerp(-0.55 - lunge * 0.55, 1.35, leaving) - 0.2 * swell(at, AT.burp, AT.me, 0.3),
      tilt: lunge * 0.4,
      tip: moving && !dressed ? Math.sin(at * 13) * 0.08 : 0,
      width: KEEB_KERB_SIZE * (1 + bittenBy(at) * 0.03),
      walk: at * 2.6,
      stride: moving && !dressed ? 1 : 0,
      inhale: Math.max(wide, burp, nibble),
      full: Math.max(chewing * (0.6 + 0.4 * Math.abs(Math.sin(at * 10))), at > VISITS[2].bite && at < AT.burp ? 1 : 0, swell(at, AT.pop + 0.05, AT.pop + 0.8, 0.05, 0.3)),
      puff: at > VISITS[2].bite ? 0.35 * (1 - ease(at, AT.burp, AT.burp + 0.4)) : 0,
      squash: burp * 0.7 + chewing * Math.abs(Math.sin(at * 10)) * 0.15,
      nod: shy * 0.2,
      grin: glad > 0 ? 1 : 0,
      earDroop: Math.max(shy, visit === VISITS[1] ? 1 : 0),
      earRaise: [glad * 0.35 + burp * 0.9, glad * 0.35 + burp * 0.9],
      expression:
        at < AT.go + 1.5 ? 'gleeful'
        : at < AT.gone ? (chewing > 0 ? 'full' : innocent ? 'dreamy' : 'happy')
        : at < AT.burp ? 'full'
        : at < AT.me ? 'surprised'
        : at < AT.saved ? 'shy'
        : 'gleeful',
      open: Math.max(wide, burp * 0.7, nibble * 0.6),
      left: at < AT.gone ? [UP_L, swell(at, AT.guard, AT.someone, 0.3)] : [SHY_L, shy],
      right: at < AT.gone ? [UP_R, Math.max(swell(at, AT.guard, AT.someone, 0.3), swell(at, VISITS[0].here, VISITS[0].here + 1.4, 0.25) * (0.75 + 0.25 * Math.sin(at * 12)))] : [OUT_R, holding],
    };
  };

  const herFace = (at: number): Expression => {
    if (VISITS.some(({ back }) => at >= back + 0.2 && at < back + 1.3)) return 'surprised';
    if (at >= AT.burp && at < AT.burp + 1.2) return 'surprised';
    return blinking(at, 'happy');
  };
  const howSheIs = (at: number): HerPose => {
    // Round the other way, on guard, while he helps himself.
    const away = VISITS.reduce((most, visit) => Math.max(most, swell(at, visit.away, visit.back + 0.3, 0.35, 0.3)), 0) + swell(at, AT.go + 1.2, VISITS[0].from + 0.7, 0.3) * 0.8;
    const looking = VISITS.reduce((most, { back }) => Math.max(most, swell(at, back + 0.2, back + 1.2, 0.25)), 0);
    const laugh = swell(at, AT.me + 0.3, AT.saved + 0.3, 0.3);
    const holding = swell(at, AT.give + 0.2, AFTER, 0.4);
    const giving = swell(at, AT.cherry, AT.pop, 0.4);
    return {
      x: HER[0],
      z: HER[1],
      yaw: 0.8 - away * 1.65 - giving * -0.2,
      lift: Math.abs(Math.sin(at * 6)) * 0.08 * (laugh + swell(at, AT.pop + 0.3, AFTER, 0.3)),
      nod: looking * 0.2 - away * 0.05 + laugh * Math.sin(at * 14) * 0.05,
      // A hand to her brow would be too much: she looks this way and that.
      turn: away * Math.sin(at * 5) * 0.35,
      lean: looking * 0.12,
      point: swell(at, AT.burp + 0.5, AT.saved - 0.6, 0.25),
      hold: holding,
      face: herFace(at),
    };
  };

  const pose = (at: number, dt: number): void => {
    const how = howHeIs(at);
    him.pose(at, dt, how);
    her.pose(at, dt, howSheIs(at));
    const { root } = figure;
    const { width } = how;
    const { mouth } = him;

    // ---- the cake
    const bitten = bittenBy(at);
    const wobble = shake * VISITS.reduce((most, { bite }) => Math.max(most, swell(at, bite, bite + 0.5, 0.05, 0.45)), 0) * Math.sin(at * 34) * 0.05;
    cakes.forEach((cake, k) => {
      cake.visible = k === bitten;
      cake.rotation.z = wobble;
    });

    // ---- who he is
    const visit = visitAt(at);
    moustache.visible = visit === VISITS[0];
    shade.visible = visit === VISITS[1];
    pot.visible = at >= AT.plant - 0.2;
    leaves.visible = pot.visible;
    if (moustache.visible) {
      // Between his mouth and his eyes, a little higher as it opens; and it wiggles as he chews.
      const open = how.open ?? 0;
      at3.copy(mouth.middle).addScaledVector(mouth.up, mouth.half.up * open + (0.03 * Math.min(1, open * 3) - 0.002) * width).addScaledVector(mouth.out, 0.008 * width);
      moustache.position.copy(at3);
      moustache.quaternion.setFromRotationMatrix(basis.makeBasis(mouth.across, mouth.up, mouth.out));
      moustache.rotateZ(Math.sin(at * 11) * 0.07 * (how.full ?? 0));
      moustache.scale.setScalar(width);
    }
    root.getWorldQuaternion(turn);
    if (shade.visible) {
      him.crown(shade.position, -0.42 * width);
      shade.quaternion.copy(turn);
      shade.scale.setScalar(width * 0.95);
      // The cord with its bobble swings.
      shade.rotateY(Math.sin(at * 6) * 0.06);
    }
    if (pot.visible) {
      const fallen = ease(at, AT.saved - 0.3, AT.saved + 0.2);
      pot.position.copy(root.position);
      // It stands still when he leans out of it.
      pot.rotation.set(0, root.rotation.y, 0);
      pot.scale.set(width * 1.02, width * 0.62, width * 1.02);
      // He hops up out of it, and it is left behind him.
      pot.position.y = at < AT.gone && visit && at < visit.here ? root.position.y : 0;
      pot.position.x += fallen * 0.75;
      pot.position.z -= fallen * 1.35;
      him.crown(leaves.position, -0.1 * width);
      leaves.quaternion.copy(turn);
      leaves.scale.setScalar(width * 1.05);
      // The burp blows it off, over and over, down to the floor beside him.
      const blown = MathUtils.clamp((at - AT.burp - 0.05) / 1, 0, 1);
      if (blown > 0) {
        leaves.position.lerp(at3.set(2.6, 0.6, 0.75), blown);
        leaves.position.y += Math.sin(blown * Math.PI) * 1.3;
        leaves.rotateX(blown * (Math.PI * 2 + 1.5));
      }
    }

    // ---- the cherry on the top, and then on the slice he kept for her
    const shown = ease(at, AT.saved, AT.saved + 0.5);
    slice.visible = shown > 0;
    cherry.visible = (bitten < 3 || shown > 0) && at < AT.pop;
    cherry.scale.setScalar(1.25);
    cherry.rotation.set(0, 0, wobble);
    cherry.position.set(CAKE_AT[0] - 0.15, top + 0.66 * CAKE_SIZE, CAKE_AT[1] - 0.08);
    if (slice.visible) {
      const over = ease(at, AT.give, AT.give + 0.8);
      slice.position.copy(him.rightHand).lerp(inHand.copy(her.hands).add(at3.set(0.44, -0.14, 0.42)), over);
      slice.position.y += 0.05 + Math.sin(over * Math.PI) * 0.4;
      slice.rotation.set(0.12, 1.05, 0);
      slice.scale.setScalar(1.45 * shown);
      cherry.position.copy(slice.position);
      cherry.position.y += 0.36 * 1.45 * shown;
      cherry.scale.setScalar(1.25 * Math.max(0.01, shown));
      // Hers to give away.
      const flown = ease(at, AT.pop - 0.75, AT.pop);
      cherry.position.lerp(at3.copy(mouth.middle).addScaledVector(mouth.out, 0.02), flown);
      cherry.position.y += Math.sin(flown * Math.PI) * 0.7;
    }

    const glad = swell(at, AT.saved, AFTER, 0.3);
    const chew = shared.chewing(at);
    guests.pose(at, dt, { face: herFace(at), look: [figure.root.position.x, 1.6], hop: glad * (1 - 0.8 * chew), chew });
    // Out from behind the slice.
    shared.pose(at, (into, turned) => turned.copy(slice.quaternion) && into.copy(him.rightHand).add(at3.set(0, 0.2, -0.05)), at > AT.saved + 0.7 ? ease(at, AT.saved + 0.7, AT.saved + 0.9) : 0);
    lamp.rotation.z = Math.sin(at * 1.3) * 0.03;
    // Last her pets, with nobody in front of them.
    const alone = pets.length > 0 && at >= PETS_EAT;
    for (const one of [stand, root, kid.root]) one.visible = !alone;
    if (alone) for (const one of [...cakes, slice, cherry, pot, leaves]) one.visible = false;
    if (at >= AT.cherry - 0.1) her.crown(crown);
    else {
      him.crown(crown);
      if (visit === VISITS[1]) crown.y += 0.15;
      if (pot.visible && at < AT.burp) crown.y += 0.45;
    }
    eye.aim(at);
    eye.camera.updateMatrixWorld();
    him.seenFrom(eye.camera.position);
  };

  const cues: readonly Cue[] = [
    [AT.guard, playSurpriseChime],
    ...VISITS.flatMap(({ here, bite }, k): Cue[] => [
      [here, playLiftDing],
      [bite - 0.35, () => playBreathIn(0.35)],
      [bite, playBite],
      [bite + 0.55, () => playGulp(k * 3)],
    ]),
    [AT.burp, playBurp],
    [AT.saved + 0.1, playOpenChime],
    [AT.pop, playYum],
    ...(pets.length > 0 ? PET_BITES.map((bite): Cue => [bite, playBite]) : []),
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
