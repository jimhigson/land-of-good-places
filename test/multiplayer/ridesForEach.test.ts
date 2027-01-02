import { beforeAll, describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/core/types';
import type { Player } from '../../src/entities/Player';
import type { Actor, ActorParts } from '../../src/world/players';
import type { SpaceTransitionControls } from '../../src/world/SpaceManager';
import type { World } from '../../src/world/World';

/**
 * **Every ride takes either child, and both** (branch `mp/s2-rides`; Jim,
 * 1 Jan 2027: *"both players should be able to do everything in their
 * split"*, and for one vehicle *"full screen and shows the external view of
 * both of them"*).
 *
 * The real park, headless, with two real `Player`s, as
 * `actionsForEach.test.ts` builds it. Each ride is driven by its own
 * `update`, with a frame whose `input` is player one's and presses nothing:
 * a second child's button is her own `Actor.controls`.
 *
 * **Seen red** (1 Jan 2027, park 5), each by breaking its clause; the
 * messages are beside each test.
 */

let world: World;
let one: Player;
let two: Player;
let first: Actor;
let second: Actor;
let aboard: typeof import('../../src/world/rides/aboard').aboard;
let terrainHeight: (x: number, z: number) => number;

const DT = 1 / 30;
let elapsed = 0;
/** What her own controls say this frame: set by a test, read by the ride. */
const pressed = new Set<string>();
const idle = { setMouseCaptureActive: () => {}, isDown: () => false, anyPress: false, pointerPress: null, justPressed: () => false, moveX: 0, moveY: 0, peekX: 0, peekY: 0 };
const hers = { justPressed: (action: string) => pressed.has(action), isDown: () => false, anyPress: false, pointerPress: null, moveX: 0, moveY: 0, peekX: 0, peekY: 0 };

function frame(): FrameContext {
  elapsed += DT;
  return { dt: DT, elapsed, frame: 0, playerPosition: one.position, cameraForward: { x: 0, y: 0, z: -1 }, input: idle } as unknown as FrameContext;
}

/** Stands `player` at (x, y, z) on foot, as a put-down does. */
function stand(player: Player, x: number, z: number, y = terrainHeight(x, z)): void {
  if (player.riding) player.endRide({ x, y, z });
  player.teleportTo(x, y, z, 0);
}

beforeAll(async () => {
  const BUILT_PARKS = '../../scripts/lib/builtParks.mts';
  const { builtParkFileOf } = (await import(/* @vite-ignore */ BUILT_PARKS)) as {
    builtParkFileOf: (root: string, seed: number, env: Readonly<Record<string, string | undefined>>) => unknown;
  };
  (globalThis as { __LGP_RESOLVE_PARK_FILE__?: (seed: number) => unknown }).__LGP_RESOLVE_PARK_FILE__ = (asked) =>
    builtParkFileOf(new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), asked, process.env);
  const HEADLESS_CANVAS = '../../scripts/headless-canvas.mjs';
  await import(/* @vite-ignore */ HEADLESS_CANVAS);
  await import('../../procgen/install.ts');
  const HARNESS = '../../scripts/park-harness.mts';
  const { buildHeadlessPark } = (await import(/* @vite-ignore */ HARNESS)) as { buildHeadlessPark: () => { world: World } };
  const { Vector3 } = await import('three');
  const { IsoCamera } = await import('../../src/core/IsoCamera');
  const { Player: PlayerClass } = await import('../../src/entities/Player');
  const { guestProfile } = await import('../../src/state/profile');
  aboard = (await import('../../src/world/rides/aboard')).aboard;
  terrainHeight = (await import('../../src/world/terrain')).terrainHeight;

  world = buildHeadlessPark().world;
  one = new PlayerClass(world.physics, new IsoCamera(), new Vector3(0, 0, 0));
  two = new PlayerClass(world.physics, new IsoCamera(), new Vector3(30, 0, 30), guestProfile(2).store);
  world.attachPlayer(one);
  const doors: SpaceTransitionControls = { cancelWalk: () => {}, snapCamera: () => {}, iris: (midpoint) => midpoint() };
  world.attachVisitor(two, doors);
  first = world.players.first;
  second = world.players.of(two)!;
  world.players.seat(second, { store: guestProfile(2).store, controls: hers, walkTo: () => false } as unknown as ActorParts);
  stand(one, 3, 4);
  stand(two, 30, 30);
}, 120_000);

describe('the park train, for two children', () => {
  /** Runs the railway until `until` is true, or `seconds` have gone. */
  const run = (until: () => boolean, seconds: number): boolean => {
    for (let t = 0; t < seconds; t += DT) {
      if (until()) return true;
      world.train.update(frame());
    }
    return until();
  };
  const onPlatform = (player: Player, stop: number): void => {
    const station = world.train.stations[stop]!;
    // Off it first, so the step onto it is a step onto it (`platformWait.ts`).
    stand(player, station.standX + 40, station.standZ + 40);
    world.train.update(frame());
    stand(player, station.standX, station.standZ, station.surfaceY);
  };

  it('a second child waits on a platform for herself, and the train takes her and not player one', () => {
    // Seen red with `PlatformWait.update` not looking at the children after the first:
    // "the train took her: expected false to be true".
    stand(one, 3, 4);
    onPlatform(two, 0);
    const took = run(() => world.train.riddenBy(second) !== null, 240);
    expect(took, 'the train took her').toBe(true);
    expect(two.riding).toBe(true);
    expect(one.riding).toBe(false);
    expect(world.train.isRiding, 'player one is not aboard').toBe(false);
    expect(aboard.of(second)?.vehicle, 'her screen is told which train').toBe(world.train.riddenBy(second));
    expect(aboard.of(first)).toBeNull();
  });

  it('player one boards the same train at the next platform: the same vehicle, a seat each', () => {
    // Seen red with one seat for "the player": "player one got on too: expected false to be true".
    const train = world.train.riddenBy(second)!;
    // The platform her train stands at next.
    expect(run(() => train.stoppedAt() === null, 120)).toBe(true);
    expect(run(() => train.stoppedAt() !== null, 400)).toBe(true);
    const stop = train.stoppedAt()!;
    onPlatform(one, stop);
    const took = run(() => world.train.isRiding, 30);
    expect(took, 'player one got on too').toBe(true);
    expect(world.train.ridden).toBe(train);
    expect(aboard.of(first)!.vehicle).toBe(aboard.of(second)!.vehicle);
    expect(one.position.distanceTo(two.position), 'not in one seat').toBeGreaterThan(0.5);
    // A pet of each has a bench of its own.
    const seatA = { x: 0, y: 0, z: 0, facing: 0, turn: one.group.quaternion.clone() };
    const seatB = { x: 0, y: 0, z: 0, facing: 0, turn: one.group.quaternion.clone() };
    const beside = (player: Player, seat: unknown): boolean => {
      const companion = player.rideHolder!.companion;
      return typeof companion === 'object' && companion.beside(seat as never);
    };
    expect(beside(one, seatA)).toBe(true);
    expect(beside(two, seatB)).toBe(true);
    expect(Math.hypot(seatA.x - seatB.x, seatA.z - seatB.z), 'their pets are not in one seat').toBeGreaterThan(0.5);
  });

  it('her own hop lets her off at a platform, and player one rides on', () => {
    // Seen red with the hop read off the frame's input (player one's):
    // "she is off: expected true to be false".
    const train = world.train.ridden!;
    if (train.stoppedAt() === null) expect(run(() => train.stoppedAt() !== null, 400)).toBe(true);
    else run(() => false, 2);
    pressed.add('jump');
    world.train.update(frame());
    pressed.clear();
    expect(two.riding, 'she is off').toBe(false);
    expect(one.riding, 'player one rides on').toBe(true);
    expect(aboard.of(second)).toBeNull();
    expect(aboard.of(first)).not.toBeNull();
    const station = world.train.stations[train.stoppedAt()!]!;
    expect(Math.hypot(two.position.x - station.standX, two.position.z - station.standZ), 'on the platform').toBeLessThan(4);
  });

  it('"let me off" mid-journey is hers alone, and the "Get off" chip is every child\'s', () => {
    const train = world.train.ridden!;
    expect(run(() => train.stoppedAt() === null, 120)).toBe(true);
    aboard.of(first)!.end();
    expect(one.riding).toBe(false);
    expect(world.train.isRiding).toBe(false);
    for (const zone of world.train.interactZones()) expect(zone.everyone).toBe(true);
  });
});

describe('the big rides (the rollercoaster, the log flume), for either child', () => {
  it('whoever asks is the one who rides, one at a time, and her own "let me off" puts her down', () => {
    // Seen red with `board` seating player one whoever asked:
    // "she is the one riding: expected false to be true".
    expect(world.thrillRides.length).toBeGreaterThan(0);
    for (const ride of world.thrillRides) {
      stand(one, 3, 4);
      stand(two, 30, 30);
      expect(ride.requestBoard(second), `${ride.name} takes her`).toBe(true);
      expect(two.riding, 'she is the one riding').toBe(true);
      expect(one.riding).toBe(false);
      expect(ride.isRiding, 'it is not player one who rides').toBe(false);
      expect(aboard.of(second)?.camera, 'her screen has the ride\'s camera').toBe(ride.camera);
      // Player one, away from the platform, is not offered it. (Beside her in the same train: `vehiclesForBoth.test.ts`, branch mp/s3-vehicles.)
      expect(ride.interactZones(first)).toEqual([]);
      for (let i = 0; i < 30; i += 1) ride.update(frame());
      expect(two.riding).toBe(true);
      aboard.of(second)!.end();
      expect(two.riding, 'she is off').toBe(false);
      expect(aboard.of(second)).toBeNull();
      // And then it is player one's to ride, as ever.
      expect(ride.requestBoard(), 'bare, it is player one').toBe(true);
      expect(ride.isRiding).toBe(true);
      expect(aboard.of(first)?.camera).toBe(ride.camera);
      ride.endRide();
      expect(one.riding).toBe(false);
    }
  });
});

describe('the Skyride, for either child', () => {
  const run = (until: () => boolean, seconds: number): boolean => {
    for (let t = 0; t < seconds; t += DT) {
      if (until()) return true;
      world.rideLifts.update(DT);
      world.coaster.update(frame());
    }
    return until();
  };

  it('takes the second child who asked, not player one, and is not offered to player one meanwhile', () => {
    // Seen red with `seatHer` seating player one whoever asked:
    // "she is the one riding: expected false to be true".
    stand(one, 3, 4);
    stand(two, 30, 30);
    expect(world.coaster.requestBoard(second)).toBe(true);
    expect(run(() => two.riding, 300), 'she is the one riding').toBe(true);
    expect(one.riding).toBe(false);
    expect(world.coaster.isRiding, 'it is not player one who rides').toBe(false);
    expect(aboard.of(second), 'her screen is told').not.toBeNull();
    // Player one, away from the platform, is not offered it. (Behind her in the same train: `vehiclesForBoth.test.ts`, branch mp/s3-vehicles.)
    expect(world.coaster.interactZones(first)).toEqual([]);
    run(() => false, 5);
    aboard.of(second)!.end();
    expect(two.riding, 'let off').toBe(false);
    expect(aboard.of(second)).toBeNull();
  });

  it('and then player one, asked bare as a check asks', () => {
    stand(two, 30, 30);
    expect(world.coaster.requestBoard()).toBe(true);
    expect(run(() => one.riding, 300)).toBe(true);
    expect(world.coaster.isRiding).toBe(true);
    expect(aboard.of(first)).not.toBeNull();
    world.coaster.endRide();
    expect(one.riding).toBe(false);
    expect(aboard.of(first)).toBeNull();
  });
});

describe('the hot air balloon, for either child', () => {
  it('takes the child who asked, shows her its own view once it flies, and lets her off by her own button', () => {
    // Seen red with `requestBoard` taking player one whoever asked:
    // "she is the one in the basket: expected false to be true".
    const balloon = world.balloon;
    expect(balloon, 'park 5 has a balloon').not.toBeNull();
    if (!balloon) return;
    stand(one, 3, 4);
    stand(two, 30, 30);
    expect(balloon.requestBoard({}, second)).toBe(true);
    expect(two.riding, 'she is the one in the basket').toBe(true);
    expect(one.riding).toBe(false);
    expect(balloon.isRiding, 'it is not player one who rides').toBe(false);
    expect(aboard.of(second)?.camera ?? null, 'seen getting in by her own camera').toBeNull();
    // (Player one in beside her while she gets in: `vehiclesForBoth.test.ts`, branch mp/s3-vehicles.)
    for (let t = 0; t < 40 && !aboard.of(second)?.camera; t += DT) balloon.update(frame());
    // Once it flies it is not offered to player one, and she cannot take it.
    expect(balloon.requestBoard({}, first)).toBe(false);
    expect(balloon.interactZones(first)).toEqual([]);
    expect(aboard.of(second)?.camera, 'flying, her picture is the ride\'s').toBe(balloon.viewCamera);
    expect(one.riding).toBe(false);
    aboard.of(second)!.end();
    expect(two.riding, 'she is off').toBe(false);
    expect(aboard.of(second)).toBeNull();
    // And then it is player one's, asked bare.
    expect(balloon.requestBoard()).toBe(true);
    expect(balloon.isRiding).toBe(true);
    balloon.endRide();
    expect(one.riding).toBe(false);
  });

  it('a press on the park steers the parachute of the child under it, and never another child\'s', () => {
    // Seen red with `parachutes` answering for anybody ("return this.parachuting"):
    // "player one's press is a walk: expected true to be false".
    const balloon = world.balloon;
    if (!balloon) return;
    stand(one, 3, 4);
    stand(two, 30, 30);
    expect(balloon.requestBoard({}, second)).toBe(true);
    for (let t = 0; t < 120 && !balloon.canJumpOut; t += DT) balloon.update(frame());
    expect(balloon.canJumpOut, 'high enough to jump').toBe(true);
    pressed.add('jump');
    balloon.update(frame());
    pressed.clear();
    expect(balloon.parachuting, 'she jumped').toBe(true);
    expect(balloon.parachutes(two), 'it is her own parachute').toBe(true);
    expect(balloon.parachutes(one), "player one's press is a walk").toBe(false);
    for (let t = 0; t < 120 && two.riding; t += DT) balloon.update(frame());
    expect(two.riding, 'she is on her feet').toBe(false);
  });
});

describe('the Rail Race, for either child', () => {
  const race = (): { phase: string; activeLevel: number } => world.railRace as unknown as { phase: string; activeLevel: number };
  const platform = (by: Actor) => world.railRace.interactZones(by).find((zone) => zone.id === 'railRace:platform');

  it('the child who presses on the platform is the one who races, with her own controls, one at a time', () => {
    // Seen red with the platform's press boarding player one whoever pressed
    // ("() => this.requestBoard()"): "she is the one in the cart: expected false to be true".
    stand(one, 3, 4);
    stand(two, 30, 30);
    const zone = platform(second);
    expect(zone?.everyone, "the platform's press is every child's").toBe(true);
    zone!.actions!(second)[0]!.run(second);
    expect(two.riding, 'she is the one in the cart').toBe(true);
    expect(one.riding).toBe(false);
    expect(world.railRace.racer).toBe(second);
    expect(aboard.of(second)?.camera, "her picture is the race's").toBe(world.railRace.rideView?.camera);
    expect(aboard.of(first)).toBeNull();
    // First come, first served.
    // mp/s3-vehicles: the other child is told plainly that hers is the next turn, by a chip that presses nothing.
    // Seen red with the zone left out while it has a child: "she is told: expected undefined to be true".
    expect(platform(first)?.actions?.(first)[0]?.taken, 'she is told').toBe(true);
    expect(platform(first)!.actions!(first)[0]!.label).toBe('Your turn next!');
    expect(world.railRace.requestBoard()).toBe(false);

    // The level choice is her own stick and her own button: the frame's input is player one's and presses nothing.
    // Seen red with the race reading `context.input`: "her stick chose: expected 1 to be 2".
    expect(race().phase).toBe('levelSelect');
    world.railRace.update(frame());
    hers.moveY = -1;
    world.railRace.update(frame());
    hers.moveY = 0;
    world.railRace.update(frame());
    pressed.add('jump');
    world.railRace.update(frame());
    pressed.clear();
    expect(race().activeLevel, 'her stick chose').toBe(2);
    expect(race().phase, 'her button picked').toBe('countdown');

    // "Let me off" puts her back on the platform, and the ride is anybody's again.
    aboard.of(second)!.end();
    expect(two.riding, 'she is off').toBe(false);
    expect(aboard.of(second)).toBeNull();
    expect(platform(first), 'offered again').toBeDefined();
    // Asked bare, as the deep link and the checks ask: player one.
    expect(world.railRace.requestBoard()).toBe(true);
    expect(one.riding).toBe(true);
    expect(world.railRace.racer).toBe(first);
    aboard.of(first)!.end();
    expect(one.riding).toBe(false);
  });
});

describe("a ride's lift, for either child", () => {
  it('comes for the child who called it, takes her to its other stop by itself, and is not player one\'s meanwhile', async () => {
    // Seen red with the call going to the lift bare ("() => this.call()"), which waits for a panel she has not got:
    // "and lets her out: expected true to be false".
    const { Vector3 } = await import('three');
    const lift = world.railRaceLift;
    const zones = (by: Actor) => world.rideLifts.interactZones(by).filter((zone) => lift.ownsZone(zone.id));
    stand(one, 3, 4);
    const foot = lift.standAt(0, new Vector3());
    stand(two, foot.x, foot.z, foot.y);
    world.rideLifts.update(DT);
    const call = zones(second).find((zone) => zone.id.endsWith('bottom'));
    expect(call?.everyone, "the lift's doors are every child's").toBe(true);
    expect(lift.panelState(), "player one has no panel for another child's lift").toBeNull();
    call!.actions!(second)[0]!.run(second);
    let carried = false;
    for (let t = 0; t < 30 && !(carried && !two.riding); t += DT) {
      world.rideLifts.update(DT);
      if (two.riding) {
        carried = true;
        expect(zones(first), 'not offered to player one while it has her').toEqual([]);
        expect(lift.panelState()).toBeNull();
      }
      expect(one.riding, 'player one is never taken').toBe(false);
    }
    expect(carried, 'the lift has her').toBe(true);
    expect(two.riding, 'and lets her out').toBe(false);
    expect(lift.isAtDoors(1, two.position.x, two.position.y, two.position.z), 'at the top').toBe(true);
    // Player one at the bottom, alone: her panel, as ever.
    stand(two, 30, 30);
    stand(one, foot.x, foot.z, foot.y);
    world.rideLifts.update(DT);
    expect(lift.panelState()?.mode).toBe('call');
    stand(one, 3, 4);
  });
});
