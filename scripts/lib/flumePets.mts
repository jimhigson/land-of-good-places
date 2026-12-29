/**
 * **Her pets come down the flume's fall after her, one at a time**, for
 * `check:log-flume`: the real `Player` and `Parade`, on the built park, with
 * the logs running.
 */
import { Group, Quaternion, Vector3 } from 'three';
import { RealPlayer } from '../realPlayer.mts';
import { quietly, type HeadlessPark } from '../park-harness.mts';
import { shopItem } from '../../src/world/building/shops/catalogue.ts';
import { gameStore } from '../../src/state/store.ts';
import { IsoCamera } from '../../src/core/IsoCamera.ts';
import { Parade } from '../../src/entities/parade/index.ts';
import type { RideHolder } from '../../src/entities/Player.ts';
import { terrainHeight } from '../../src/world/terrain.ts';
import { playerNavGrid } from '../../src/world/playerLattice.ts';
import { FLUME_CIRCUIT, FLUME_DROP_LANE, FLUME_MARKS, FLUME_WATER } from '../../src/world/flume/circuit.ts';
import { FLUME_CHANNEL_TO } from '../../src/world/flume/channel.ts';
import { FLUME_WAY } from '../../src/world/flume/course.ts';
import { FLUME_CHANNEL_HALF, FLUME_FLOOR } from '../../src/world/flume/dimensions.ts';
import type { RidePlace } from '../../src/world/thrillRide/frame.ts';
import type { ThrillRide } from '../../src/world/thrillRide/ThrillRide.ts';

const PETS = ['bunny', 'kitten', 'mouse', 'puff', 'snakeMint', 'keebKerb', 'ripika', 'axolotl'];
/** The last of them is out of the water so long after her at the most, seconds. */
const LAST = 9;
/** One in her backpack for want of room pops out as she walks on: she walks on for up to so long, seconds. */
const WALK_ON = 25;

export function flumePets(world: HeadlessPark['world'], ride: ThrillRide, place: RidePlace, say: (ok: boolean, what: string) => void): void {
  const { physics } = world;
  gameStore.earn(5000);
  const uids = PETS.map((id) => {
    const bought = gameStore.buy(shopItem(`pet.${id}`)!);
    if (bought.outcome !== 'kept') throw new Error(`flumePets: no ${id}`);
    return bought.item.uid;
  });
  gameStore.setCarried(null);
  const her = quietly(() => new RealPlayer(physics, 0, 0));
  const { player } = her;
  ride.attachPlayer(player);
  const parade = quietly(() => new Parade(player, world, new IsoCamera()));
  new Group().add(parade.group);
  parade.setNavGrid(playerNavGrid(world));
  ride.attachPets!(parade);
  const slides = (ride as unknown as { works: { foot: { pets: { turns: { pet: unknown; sliding: boolean; slider: { body: { sliding: boolean; speed: number }; along: number | null; struckAt: number | null } | null }[] } } } }).works.foot.pets;

  const w = new Vector3();
  const d = new Vector3();
  let elapsed = 0;
  let fps = 60;
  const costs: number[] = [];
  const frame = (to: { x: number; z: number } | null, jump = false): void => {
    const dt = 1 / fps;
    elapsed += dt;
    if (to) place.world({ x: to.x, y: place.design(player.position, d).y, z: to.z }, w);
    her.push(dt, to ? w.x - player.position.x : 0, to ? w.z - player.position.z : 0, false, jump);
    const context = { dt, elapsed, frame: Math.round(elapsed * fps) } as never;
    const t0 = performance.now();
    ride.update(context);
    if (player.riding || slides.turns.some((turn) => turn.pet)) costs.push(performance.now() - t0);
    parade.update(context);
    physics.step(dt);
  };
  /** The store tells the parade once this script has let go of the thread, which it never does: told here. */
  const tellParade = (): void => (parade as unknown as { sync(state: unknown): void }).sync(gameStore.get());
  /** This many of her pets out, in her line. */
  const out = (n: number): void => {
    uids.forEach((uid, i) => {
      if (gameStore.get().inventory.find((item) => item.uid === uid)?.following !== (i < n)) gameStore.setFollowing(uid, i < n);
    });
    tellParade();
  };
  const atTop = (n: number, stands = 1.5): void => {
    if (player.riding) player.letGo();
    out(n);
    // The logs first, and their bodies with them: put down inside one she was
    // stood on the channel's rim instead, fell off it, and walked all the way
    // round from the pool ("0 came down", two runs in three on 29 Dec 2026).
    ride.setLap(20);
    frame(null);
    FLUME_WAY.poseAt(FLUME_MARKS.lip - 11, { position: d, turn: new Quaternion() });
    place.world({ x: d.x, y: d.y + FLUME_FLOOR, z: d.z }, w);
    her.teleportTo(w.x, w.y, w.z);
    const off = w.distanceTo(player.position);
    if (off > 0.5) throw new Error(`flumePets: she was put ${off.toFixed(1)} m from where she was asked for, at the top: something is standing there`);
    for (let k = 0; k < fps * stands; k += 1) frame(null);
  };
  /** Along the trough from where she is, a stride on. */
  const down = (): { x: number; z: number } => {
    const p = place.design(player.position, d);
    let best = 0;
    FLUME_CIRCUIT.forEach((c, i) => {
      const off = (k: number): number => Math.hypot(FLUME_CIRCUIT[k]!.p[0] - p.x, FLUME_CIRCUIT[k]!.p[1] - p.y, FLUME_CIRCUIT[k]!.p[2] - p.z);
      if (off(i) < off(best)) best = i;
    });
    const on = FLUME_CIRCUIT[Math.min(FLUME_CIRCUIT.length - 1, best + 6)]!;
    return { x: on.p[0], z: on.p[2] };
  };
  const members = () => parade.companions;
  const name = (uid: string): string => PETS[uids.indexOf(uid)] ?? uid;
  const cost = (share: number): string => costs.sort((a, b) => a - b)[Math.floor((costs.length - 1) * share)]!.toFixed(2);
  /** What is wrong with where they are, once it is over. */
  const astray = (n: number): string[] => {
    const wrong: string[] = [];
    if (members().length !== n) wrong.push(`${members().length} of ${n} in her line`);
    for (const pet of members()) {
      const far = pet.root.position.distanceTo(player.position);
      if (pet.onSlide) wrong.push(`the ${name(pet.uid)} is still on the fall`);
      else if (!pet.drawn) wrong.push(`the ${name(pet.uid)} is in her backpack`);
      else if (far > 11) wrong.push(`the ${name(pet.uid)} is ${far.toFixed(0)} m off`);
    }
    if (slides.turns.some((turn) => turn.pet || turn.slider?.body.sliding)) wrong.push('a body was left on the fall');
    return wrong;
  };
  /** Out of the pool, and away over the grass. */
  const walkOff = (seconds: number): void => {
    for (let k = 0; k < fps * seconds; k += 1) frame({ x: -9, z: -8 - (k / fps) * 6 }, k % Math.round(fps * 0.8) === 0);
  };

  /** To and fro over the grass until they are all with her. */
  const walkOn = (n: number): void => {
    for (let k = 0; k < fps * WALK_ON && (k < fps || astray(n).length > 0); k += 1) {
      const p = place.design(player.position, d);
      frame(Math.floor(k / fps / 4) % 3 === 2 ? null : { x: p.x + (Math.floor(k / fps / 12) % 2 ? 2 : -2), z: p.z - 0.4 });
    }
  };

  const wrong: string[] = [];
  const told: string[] = [];
  for (const n of [1, 3, 8]) {
    for (const rate of [60, 30, 120]) {
      fps = rate;
      // Stood there long enough, once each, for a log to come up behind them all.
      atTop(n, rate === 60 ? 26 : 1.5);
      costs.length = 0;
      const what = `${n} pets, ${rate} fps`;
      const began = new Map<object, number>();
      const wet = new Map<object, number>();
      const gaps: number[] = [];
      const strayed = new Map<string, string>();
      let hers = -1;
      let last = 0;
      let fastest = 0;
      let nearest = Infinity;
      let logged = false;
      const start = elapsed;
      while (elapsed - start < 22) {
        frame(hers < 0 ? down() : null);
        if (hers < 0) {
          if (player.riding) hers = elapsed;
          continue;
        }
        const going = slides.turns.filter((turn) => turn.pet && turn.sliding);
        for (const turn of going) {
          if (!began.has(turn.pet!)) {
            if (began.size > 0) gaps.push(elapsed - last);
            last = elapsed;
            began.set(turn.pet!, elapsed);
          }
          fastest = Math.max(fastest, turn.slider!.body.speed);
          const s = turn.slider!.along!;
          if (turn.slider!.struckAt !== null) wet.set(turn.pet!, elapsed);
          const c = FLUME_CIRCUIT.reduce((best, one) => (Math.abs(one.s - s) < Math.abs(best.s - s) ? one : best));
          const pet = turn.pet as { root: { position: Vector3 }; uid: string };
          const p = place.design(pet.root.position, d);
          if (turn.slider!.struckAt === null && s < FLUME_CHANNEL_TO && (Math.abs(p.z - FLUME_DROP_LANE) > FLUME_CHANNEL_HALF || p.y < c.p[1] + FLUME_FLOOR - 0.9 || p.y > c.p[1] + 1.6)) strayed.set(name(pet.uid), `${what}: the ${name(pet.uid)} left the fall, ${(p.y - c.p[1]).toFixed(1)} m over the water at ${s.toFixed(0)} m`);
          for (const other of going) if (other !== turn && turn.slider!.struckAt === null && other.slider!.struckAt === null) nearest = Math.min(nearest, Math.abs(other.slider!.along! - s));
        }
        for (const turn of slides.turns) {
          if (!turn.pet) continue;
          const pet = turn.pet as { root: { position: Vector3 } };
          for (const log of [0, 1, 2]) {
            FLUME_WAY.poseAt(ride.alongOf(log), { position: d, turn: new Quaternion() });
            place.world(d.clone(), w);
            if (w.distanceTo(pet.root.position) < 1.7) logged = true;
          }
        }
        if (elapsed - hers > 1 && slides.turns.every((turn) => !turn.pet)) break;
      }
      const took = elapsed - hers;
      wrong.push(...strayed.values());
      if (logged) wrong.push(`${what}: a log ran into one`);
      if (began.size !== n) wrong.push(`${what}: ${began.size} came down`);
      if (wet.size !== n) wrong.push(`${what}: ${wet.size} went into the pool`);
      if (gaps.some((gap) => gap < 0.45)) wrong.push(`${what}: two went at once`);
      if (took > LAST) wrong.push(`${what}: the last was down after ${took.toFixed(1)} s`);
      for (let k = 0; k < fps * 2; k += 1) frame(null);
      const inPoolWithHer = astray(n);
      walkOff(7);
      walkOn(n);
      wrong.push(...astray(n).map((one) => `${what}, after: ${one}`));
      if (inPoolWithHer.some((one) => one.includes('fall'))) wrong.push(`${what}: ${inPoolWithHer.join(', ')}`);
      told.push(`${what}: ${took.toFixed(1)} s, ${fastest.toFixed(0)} m/s, ${n > 1 ? `${nearest.toFixed(1)} m apart, ` : ''}${cost(0.5)} ms a frame, ${cost(1)} at worst`);
    }
  }
  say(wrong.length === 0, `her pets come down after her one at a time, into the pool and back to her side (${told.join('; ')})${wrong.length > 0 ? `; but ${wrong.slice(0, 12).join('; ')}` : ''}`);

  // ---- whatever she does meanwhile
  fps = 60;
  const bad: string[] = [];
  const holder = (companion: RideHolder['companion']): RideHolder => ({ holding: 'something else', letGo: () => undefined, companion });
  const meanwhile: readonly [string, () => void][] = [
    ['she walks off at once', () => walkOff(9)],
    ['she is let go half way down', () => {
      player.letGo();
      walkOff(9);
    }],
    ['she slides again before they are down', () => {
      for (let k = 0; k < 130; k += 1) frame(null);
      const top = FLUME_CIRCUIT.find((c) => c.s > FLUME_MARKS.lip - 2)!;
      if (player.riding) player.letGo();
      place.world({ x: top.p[0], y: top.p[1] + FLUME_FLOOR, z: top.p[2] }, w);
      her.teleportTo(w.x, w.y, w.z);
      for (let k = 0; k < 60 * 14; k += 1) frame(player.riding || place.design(player.position, d).y < FLUME_WATER ? null : down());
      walkOff(8);
    }],
    ['she is taken across the park', () => {
      if (player.riding) player.letGo();
      // On the grass there: at height 0 she was put inside a tree, 2.9 m up, and never came down.
      her.teleportTo(-1, terrainHeight(-1, 40), 40);
      for (let k = 0; k < 60 * 3; k += 1) frame(null);
      for (let k = 0; k < 60 * 6; k += 1) her.push(1 / 60, 0, -1, false, false), parade.update({ dt: 1 / 60, elapsed: (elapsed += 1 / 60), frame: 0 } as never), ride.update({ dt: 1 / 60, elapsed, frame: 0 } as never), physics.step(1 / 60);
    }],
    ['she gets on something else', () => {
      for (let k = 0; k < 60; k += 1) frame(null);
      if (player.riding) player.letGo();
      const seat = player.position.clone();
      player.beginRide(holder({ beside: (at) => (Object.assign(at, { x: seat.x + 0.8, y: seat.y, z: seat.z, facing: 0 }), true) }));
      for (let k = 0; k < 60 * 2; k += 1) frame(null);
      if (members().some((pet) => pet.onSlide)) bad.push('she gets on something else: a pet is still on the fall');
      player.endRide({ x: seat.x, y: seat.y, z: seat.z, facing: 0 });
      walkOff(9);
    }],
    ['she gets down and hops at the foot of it', () => {
      for (let k = 0; k < 60 * 11; k += 1) frame(null);
      const foot = FLUME_CIRCUIT.find((c) => c.s > FLUME_CHANNEL_TO - 3)!;
      for (let k = 0; k < 60 * 6; k += 1) {
        frame(player.riding ? null : { x: foot.p[0], z: foot.p[2] }, k % 40 === 0);
        if (slides.turns.some((turn) => turn.pet)) bad.push('she hops at the foot of it: a pet was taken to the top');
      }
      walkOff(9);
    }],
    ['one is put away half way down', () => {
      gameStore.setFollowing(uids[1]!, false);
      tellParade();
      for (let k = 0; k < 60 * 5; k += 1) frame(null);
      gameStore.setFollowing(uids[1]!, true);
      tellParade();
      walkOff(9);
    }],
  ];
  for (const n of [3, 8]) {
    for (const [what, act] of meanwhile) {
      atTop(n);
      for (let k = 0; k < 600 && !player.riding; k += 1) frame(down());
      for (let k = 0; k < 75; k += 1) frame(null);
      act();
      walkOn(n);
      bad.push(...astray(n).map((one) => `${what}, ${n} pets: ${one}`));
    }
  }
  say(bad.length === 0, `and they end at her side whatever she does meanwhile (${meanwhile.map(([what]) => what).join(', ')})${bad.length > 0 ? `; but ${bad.join('; ')}` : ''}`);
}
