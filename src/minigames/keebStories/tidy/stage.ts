import { Euler, MathUtils, Quaternion, Vector3, type Group } from 'three';
import type { Expression } from '../../../art/style/faces';
import { playBreathIn, playGulp, playLiftDing, playOpenChime, playSquirt, playSurpriseChime } from '../../../ui/chime';
import { biggestThatFits } from '../fits';
import { blinking, createHer, type HerPose } from '../her';
import { createHim, type HimPose } from '../him';
import { createRoom, seatGuests } from '../room';
import { createEye } from '../shots';
import { KEEB_KERB_SIZE } from '../sizes';
import type { Cast, Cue, StoryStage } from '../story';
import { createAir, flyIn, morsel, type Way } from '../swallow';
import { ease, LINED_UP, swell, through } from '../timetable';
import { AT, flights, IN_THE_BOX, OVER_THE_BOX, sneezed, TOYS } from './script';
import { TIDY_SHOTS } from './shots';

/** Where they stand, and where she goes to put one away. */
const HER = [-1.2, 0.4] as const;
const AT_THE_BOX = [-1.7, -0.6] as const;
const HIS_X = 1.12;
/** As round as he gets, on top of his own puffing up. */
const GROWS = 0.3;
const AFTER = AT.end + 9;
/** His hands: up in the air, and out in front with something in one of them. */
const UP: Readonly<Vector3> = new Vector3(0.62, 0.78, 0.2);
const UP_R: Readonly<Vector3> = new Vector3(-0.62, 0.78, 0.2);
const OUT_R: Readonly<Vector3> = new Vector3(-0.8, 0.05, 0.95);
/** The way to his mouth of those that would go through somebody: the hoop stood on its edge, between her and her pets. */
const WAYS: Readonly<Record<string, Way>> = {
  hoop: { by: new Vector3(-0.8, 1.5, -1.4), turned: new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2) },
  teddy: { by: new Vector3(-0.2, 1.2, 0.15), turned: new Quaternion() },
  ball: { by: new Vector3(1.6, 0.7, 1.8), turned: new Quaternion() },
};

export function stageTidy({ him: figure, her: kid, guests: pets, calm }: Cast): StoryStage {
  const room = createRoom();
  const { scene, lamp, put } = room;
  const eye = createEye(TIDY_SHOTS, AT.end);
  const shake = calm ? 0 : 1;
  const him = createHim(figure, room);
  const her = createHer(kid, room, 'afoot');
  const guests = seatGuests(room, pets);
  const air = createAir(room, him.mouth);

  // ---- the mess
  const going = flights(TOYS.length);
  const toys = TOYS.map(({ name, lies: [x, y, z, yaw], lands: [lx, ly, lz, rx, ry, rz] }, k) => {
    const thing = put(name, x, y, z, yaw);
    // Hers goes in from over the box she put it in.
    if (name === 'teddy') thing.position.set(...OVER_THE_BOX);
    return {
      name,
      one: morsel(thing),
      lies: new Vector3(x, y, z),
      flight: going[k]!,
      out: sneezed(k),
      land: new Vector3(lx, ly, lz),
      landed: new Quaternion().setFromEuler(new Euler(rx, ry, rz)),
      spin: new Vector3(Math.sin(k * 2.4), Math.cos(k * 1.7), Math.sin(k * 5.1)).normalize(),
    };
  });
  const toy = (name: string) => toys.find((one) => one.name === name)!;
  const teddy = toy('teddy');
  const sock = toy('socka');
  const hoop = toy('hoop');
  const duck = toy('duck');
  const block = toy('blocka');
  // The sock that lands on her is one that has been pulled out of shape.
  const worn = put('hatsock', 0, 0, 0);
  const feather = put('feather', 0, 0, 0);

  const crown = new Vector3();
  const from = new Vector3();
  const to = new Vector3();
  const turn = new Quaternion();
  const upright = new Quaternion();

  /** Held in her two hands: this far out from them, and up. */
  const inFront = (out: number, up: number): Vector3 => to.copy(her.hands).add(from.set(Math.sin(kid.root.rotation.y) * out, up, Math.cos(kid.root.rotation.y) * out));

  const breathOf = (at: number): number => swell(at, AT.breathe, AT.box + 0.95, 0.5, 0.12);
  const howHeIs = (at: number, openTo?: number): HimPose => {
    const breath = breathOf(at);
    const stuffed = ease(at, AT.breathe + 0.6, AT.box + 1.1) * (1 - ease(at, AT.choo, AT.choo + 0.7));
    const gulp = going.reduce((most, flight) => Math.max(most, swell(at, flight.to, flight.to + 0.16, 0.06, 0.1)), 0);
    // Each "ah" further back, and then all of him forward.
    const ah = swell(at, AT.nose + 0.1, AT.nose + 0.9, 0.5, 0.25) * 0.6 + swell(at, AT.nose + 0.95, AT.choo + 0.02, 0.8, 0.08);
    const choo = swell(at, AT.choo, AT.choo + 1.1, 0.06, 0.55);
    const glad = swell(at, AT.help, AT.pick, 0.3) + swell(at, AT.faster + 0.2, AT.breathe - 0.3, 0.3) * 0.6 + swell(at, AT.oops + 0.2, AFTER, 0.3);
    const proud = swell(at, AT.tidy + 0.2, AT.tickle, 0.3);
    const hop = Math.abs(Math.sin(at * 5.2)) * 0.12;
    const look = ease(at, AT.pick, AT.pick + 0.4) * (1 - ease(at, AT.drop + 0.6, AT.faster));
    return {
      x: HIS_X + stuffed * 0.32 + choo * 0.25,
      y: glad * hop,
      z: 0.1,
      yaw: -0.35 - look * 0.75 - 0.35 * swell(at, AT.breathe - 0.2, AT.tidy, 0.6) - 0.3 * choo,
      // A ball does not stand quite still.
      tip: stuffed * Math.sin(at * 2.6) * 0.07 * shake,
      tilt: -0.2 * ah + 0.1 * swell(at, AT.choo, AT.choo + 0.6, 0.06, 0.4),
      width: KEEB_KERB_SIZE * (1 + GROWS * stuffed),
      inhale: Math.max(breath, ah * 0.9, choo),
      full: stuffed,
      puff: stuffed + ah * 0.12,
      squash: gulp * 0.4 + choo * 0.8,
      nod: breath * -0.06 + ease(at, AT.tickle, AT.tickle + 0.5) * (1 - ease(at, AT.nose, AT.choo)) * -0.1,
      grin: glad > 0 ? 1 : 0,
      earRaise: [glad * 0.35 + choo * 1.2, glad * 0.35 + choo * 1.2],
      expression:
        at < AT.pick ? 'gleeful'
        : at < AT.faster ? 'happy'
        : at < AT.breathe ? 'gleeful'
        : at < AT.tidy ? 'full'
        : at < AT.tickle ? 'happy'
        : at < AT.choo ? 'surprised'
        : at < AT.sock ? 'surprised'
        : at < AT.oops ? 'shy'
        : 'gleeful',
      open: openTo ?? Math.max(breath * (0.9 + 0.1 * stuffed), ah * 0.62, choo),
      left: [UP, Math.max(swell(at, AT.help, AT.pick - 0.2, 0.3), proud * 0.8)],
      right: at < AT.oops ? [UP_R, Math.max(swell(at, AT.help, AT.pick - 0.2, 0.3), proud * 0.8)] : [OUT_R, ease(at, AT.oops, AT.oops + 0.5)],
    };
  };

  // How big each may be to go through his mouth, as it will be when it gets there.
  for (const { one, flight } of toys) {
    him.pose(MathUtils.lerp(flight.from, flight.to, LINED_UP), 0, howHeIs(MathUtils.lerp(flight.from, flight.to, LINED_UP), 0.9));
    const { half } = him.mouth;
    one.small = biggestThatFits(one.corners, one.middle, { across: half.across * 0.9, up: half.up * 0.9 }, one.size);
  }

  const herFace = (at: number): Expression => {
    if (at < AT.breathe + 0.3) return blinking(at, 'happy');
    if (at < AT.box + 1.1) return 'surprised';
    if (at < AT.tickle + 0.6) return blinking(at, 'happy');
    if (at < AT.sock + 0.9) return 'surprised';
    return blinking(at, 'happy');
  };
  const howSheIs = (at: number): HerPose => {
    const there = ease(at, AT.carry, AT.drop);
    const back = ease(at, AT.drop + 0.6, AT.faster + 0.8);
    const away = there * (1 - back);
    const moving = Math.max(swell(at, AT.carry, AT.drop, 0.2), swell(at, AT.drop + 0.6, AT.faster + 0.8, 0.2));
    const wind = breathOf(at);
    const blown = swell(at, AT.choo, AT.choo + 1, 0.1, 0.6);
    const holding = Math.max(swell(at, AT.pick + 0.1, AT.drop + 0.4, 0.4, 0.3), swell(at, AT.oops, AFTER, 0.5));
    const stoop = swell(at, AT.pick, AT.carry, 0.35);
    const cheer = swell(at, AT.tidy + 0.5, AT.tickle, 0.3);
    // She feels something up there, and looks.
    const puzzled = swell(at, AT.sock + 0.2, AT.sock + 1.4, 0.3);
    const laugh = swell(at, AT.sock + 1.3, AT.oops + 0.3, 0.2);
    return {
      x: MathUtils.lerp(HER[0], AT_THE_BOX[0], away) + wind * 0.08 - blown * 0.18,
      z: MathUtils.lerp(HER[1], AT_THE_BOX[1], away),
      yaw: 0.65 - 0.3 * ease(at, AT.sock, AT.oops) + 0.92 * swell(at, AT.carry - 0.2, AT.faster + 0.5, 0.35, 0.5),
      lift: (cheer + laugh * 0.7) * Math.abs(Math.sin(at * 6)) * 0.09,
      walking: moving,
      walked: 1.45 * (there + back),
      lean: stoop * 0.3 - wind * 0.14 - blown * 0.26,
      nod: stoop * 0.3 - puzzled * 0.3 + laugh * Math.sin(at * 14) * 0.05,
      turn: puzzled * Math.sin((at - AT.sock) * 5) * 0.2,
      hold: holding,
      // Up as she lets it go over the edge of the box.
      cheer: Math.max(cheer, swell(at, AT.drop, AT.drop + 0.7, 0.25, 0.3) * 0.5),
      face: herFace(at),
    };
  };

  const pose = (at: number, dt: number): void => {
    him.pose(at, dt, howHeIs(at));
    her.pose(at, dt, howSheIs(at));

    for (const [k, one] of toys.entries()) {
      const { thing, size } = one.one;
      if (at < AT.choo) {
        flyIn(one.one, him.mouth, one.flight, at, k, WAYS[one.name]);
        // A tremble before it goes, once he is breathing in.
        if (at > AT.breathe && at < one.flight.from) {
          thing.position.x += Math.sin(at * 41 + k * 2) * 0.015 * shake;
          thing.rotation.z += Math.sin(at * 37 + k) * 0.06 * shake;
        }
        continue;
      }
      // ---- and out again: tumbling over and over, up and down where it lands
      const u = through(one.out, at);
      thing.visible = u > 0;
      if (!thing.visible) continue;
      to.copy(one.land);
      turn.copy(one.landed);
      if (one === teddy) him.crown(to, 0.15);
      from.copy(him.mouth.middle).addScaledVector(him.mouth.out, 0.2);
      // Clear of his own face on its way up on to his head.
      if (one === teddy) from.addScaledVector(him.mouth.out, Math.sin(Math.min(1, u * 1.6) * Math.PI) * 1.3);
      thing.position.lerpVectors(from, to, u);
      const high = Math.max(1, 2.6 - to.y * 0.4);
      const settle = through({ from: one.out.to, to: one.out.to + 0.45 }, at);
      thing.position.y += Math.sin(u * Math.PI) * high + Math.abs(Math.sin(settle * Math.PI * 2)) * 0.16 * (1 - settle);
      thing.quaternion.copy(turn).multiply(upright.setFromAxisAngle(one.spin, (1 - u) * (1 - u) * 11));
      thing.scale.setScalar(MathUtils.lerp(one.one.small * 0.6, size, Math.min(1, u * 3)));
      if (one === hoop) {
        // Out in front of him, up over his head, and flat down round him.
        const over = Math.min(1, u / 0.62);
        from.addScaledVector(him.mouth.out, Math.sin(over * Math.PI) * 1.5);
        thing.position.lerpVectors(from, to.set(figure.root.position.x, 2.7, figure.root.position.z), over * over);
        thing.position.y += Math.sin(over * Math.PI) * 0.9;
        thing.position.y = MathUtils.lerp(thing.position.y, 0.34, ease(u, 0.62, 1));
        thing.quaternion.setFromAxisAngle(one.spin, (1 - over) * (1 - over) * 11);
      }
    }
    // ---- the one she puts away: up into her hands, across, over the edge of the box, and down into it; and up out of it again
    const { thing: bear, home } = teddy.one;
    if (at < AT.breathe) {
      const up = ease(at, AT.pick + 0.1, AT.carry);
      // Out in front of her, up over the edge, and down between its sides.
      const across = 1 - (1 - through({ from: AT.drop, to: AT.drop + 0.65 }, at)) ** 1.4;
      bear.position.copy(teddy.lies).lerp(inFront(0.24, -0.5), up).lerp(home, across);
      if (across > 0) {
        bear.position.y = MathUtils.lerp(to.y, home.y + 0.25, ease(across, 0.14, 0.45));
        bear.position.y = MathUtils.lerp(bear.position.y, IN_THE_BOX[1], ease(across, 0.78, 1));
      }
      bear.rotation.set(0, 0.3 + kid.root.rotation.y * up * (1 - across), 0);
    } else if (at < teddy.flight.from) {
      bear.position.y = MathUtils.lerp(IN_THE_BOX[1], home.y, ease(at, teddy.flight.from - 0.5, teddy.flight.from));
    }
    // ---- what the sneeze puts on her
    sock.one.thing.visible = sock.one.thing.visible && at < AT.choo;
    const flown = through(sock.out, at);
    worn.visible = flown > 0;
    if (worn.visible) {
      const on = kid.head.localToWorld(to.set(0, her.top - (kid.height - kid.hatAnchorHeight > 0.35 ? 0.62 : 0.3), 0));
      worn.position.lerpVectors(from.copy(him.mouth.middle), on, flown);
      worn.position.y += Math.sin(flown * Math.PI) * 1.5;
      kid.head.getWorldQuaternion(worn.quaternion).multiply(upright.setFromAxisAngle(sock.spin, (1 - flown) * 9));
      worn.scale.setScalar(MathUtils.lerp(0.3, 1.5, Math.min(1, flown * 3)));
    }
    // ---- and one each, to start again with
    const again = ease(at, AT.oops, AT.oops + 0.6);
    if (again > 0) {
      duck.one.thing.position.lerp(inFront(0.28, -0.3), again);
      block.one.thing.position.lerp(to.copy(him.rightHand).setY(him.rightHand.y + 0.08), again);
    }

    // ---- the feather, rocking down to the end of his nose
    feather.visible = at > AT.tickle && at < AT.choo + 0.5;
    if (feather.visible) {
      const { middle, up, out, half } = him.mouth;
      const down = ease(at, AT.tickle, AT.nose);
      to.copy(middle).addScaledVector(up, half.up * 1.7).addScaledVector(out, 0.1);
      feather.position.copy(to);
      const rock = Math.sin(at * 3.2) * (1 - down);
      feather.position.x += rock * 0.55 + Math.sin(at * 13) * 0.03 * down;
      feather.position.y += (1 - down) * 2.4;
      feather.rotation.set(0.3, 0, rock * 0.9 + 0.7 + Math.sin(at * 13) * 0.15 * down);
      const blown = ease(at, AT.choo, AT.choo + 0.5);
      feather.position.addScaledVector(out, blown * 3).addScaledVector(up, blown * 1.5);
    }

    const wind = breathOf(at);
    const blast = swell(at, AT.choo, AT.choo + 0.9, 0.06, 0.6);
    const glad = swell(at, AT.tidy + 0.3, AT.tickle, 0.3) + swell(at, AT.oops, AFTER, 0.3);
    guests.pose(at, dt, { face: herFace(at), look: [HIS_X * 0.4, 2.6], hop: glad, wind: wind - blast * 1.4 });
    lamp.rotation.z = Math.sin(at * 1.3) * 0.03 - wind * 0.3 + shake * swell(at, AT.choo, AT.sock + 1.2, 0.1, 2) * Math.sin(at * 7) * 0.16;
    if (toy('cushionb').out.to < at) hang(toy('cushionb').one.thing, lamp);
    air.pose(at, blast > 0 ? -blast : wind);
    him.crown(crown);
    if (at > AT.choo + 0.9) crown.y += 0.55;
    eye.aim(at);
    eye.camera.updateMatrixWorld();
    him.seenFrom(eye.camera.position);
  };

  const cues: readonly Cue[] = [
    [AT.help, playSurpriseChime],
    [AT.drop + 0.4, playLiftDing],
    ...Array.from({ length: 5 }, (_, i): Cue => [AT.breathe + i, () => playBreathIn(1.25)]),
    ...going.map((flight, k): Cue => [flight.to, () => playGulp(k)]),
    [AT.tidy + 0.3, playSurpriseChime],
    [AT.nose + 0.1, () => playBreathIn(0.7)],
    [AT.nose + 0.95, () => playBreathIn(1)],
    [AT.choo, () => playBreathIn(0.35)],
    [AT.choo + 0.05, playSquirt],
    [AT.choo + 0.2, playSquirt],
    [AT.oops + 0.2, playOpenChime],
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
      air.dispose();
      room.dispose();
    },
  };
}

const below = new Vector3();

/** Lying on the lamp's shade, and swinging with it. */
function hang(thing: Group, lamp: Group): void {
  thing.position.copy(lamp.localToWorld(below.set(0.04, -0.98, 0)));
  thing.rotation.z = 0.22 + lamp.rotation.z;
}
