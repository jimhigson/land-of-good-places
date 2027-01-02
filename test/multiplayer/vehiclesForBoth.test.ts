import { beforeAll, describe, expect, it } from 'vitest';
import type { PerspectiveCamera } from 'three';
import type { FrameContext } from '../../src/core/types';
import type { Player } from '../../src/entities/Player';
import type { Actor, ActorParts } from '../../src/world/players';
import type { SpaceTransitionControls } from '../../src/world/SpaceManager';
import type { World } from '../../src/world/World';

/**
 * **Both children in one vehicle** (branch `mp/s3-vehicles`; Jim, 1 Jan 2027:
 * *"Both in the same vehicle: full screen, outside view of both"*, and no
 * release until *"both players [can] do everything in their split"*).
 *
 * The real park, headless, with two real `Player`s, as
 * `ridesForEach.test.ts` builds it. Nobody may be left stuck: every case
 * ends with both children on their feet.
 *
 * **Seen red** (2 Jan 2027, park 5), each by breaking its clause; the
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

/** How far `player` is from the middle of what `camera` sees, radians. */
function offCentre(camera: PerspectiveCamera, player: Player): number {
  const looks = camera.getWorldDirection(player.position.clone());
  return looks.angleTo(player.position.clone().sub(camera.position).normalize());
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


describe('a big ride (the rollercoaster, the log flume), both children in one train', () => {
  it('the second to ask sits beside the first in the same train, and each gets off for herself', () => {
    // Seen red with `ThrillRide.board` refusing a second child ("if (this.riding) return false"):
    // "she sits beside her: expected false to be true".
    expect(world.thrillRides.length).toBeGreaterThan(0);
    for (const ride of world.thrillRides) {
      stand(one, 3, 4);
      stand(two, 30, 30);
      expect(ride.requestBoard(first), `${ride.name} takes player one`).toBe(true);
      expect(ride.requestBoard(second), 'she sits beside her').toBe(true);
      expect(one.riding && two.riding).toBe(true);
      expect(aboard.of(second)!.vehicle, 'the same vehicle: one picture').toBe(aboard.of(first)!.vehicle);
      expect(aboard.of(first)!.outside, "the one picture is the ride's own view from outside").toBe(ride.camera);
      expect(ride.showsHer, 'never through one child\'s eyes while both are aboard').toBe(true);
      for (let i = 0; i < 90; i += 1) ride.update(frame());
      expect(one.position.distanceTo(two.position), 'a seat each').toBeGreaterThan(0.3);
      expect(one.position.distanceTo(two.position), 'in the same car').toBeLessThan(3);
      expect(ride.showsHer).toBe(true);
      // Her pets ride in her backpack: the seat beside the first child is the other child's.
      expect(one.rideHolder!.companion).toBe('in her backpack');
      // A third press does nothing: it has two seats for children.
      expect(ride.interactZones(second)).toEqual([]);

      // The second gets off by her own button mid-ride; the first rides on.
      aboard.of(second)!.end();
      expect(two.riding, 'she is off').toBe(false);
      expect(one.riding, 'player one rides on').toBe(true);
      expect(aboard.of(second)).toBeNull();
      expect(aboard.of(first)).not.toBeNull();
      ride.endRide();
      expect(one.riding).toBe(false);
    }
  });

  it('the first gets off and the second rides on to the end, and is put down at the way out', () => {
    // Seen red with the second seat let go only when the first child's ride ends
    // (no `home` in `update`): "she is put down when her train is home: expected true to be false".
    const ride = world.thrillRides[0]!;
    stand(one, 3, 4);
    stand(two, 30, 30);
    expect(ride.requestBoard(second)).toBe(true);
    expect(ride.requestBoard(first), 'player one sits beside her').toBe(true);
    expect(aboard.of(first)!.passenger, 'player one is the one in the second seat').toBe(true);
    for (let i = 0; i < 300; i += 1) ride.update(frame());
    // The child whose ride it is gets off: the other stays in her seat, on a moving train.
    aboard.of(second)!.end();
    expect(two.riding).toBe(false);
    expect(one.riding, 'she rides on').toBe(true);
    const before = one.position.clone();
    for (let i = 0; i < 60; i += 1) ride.update(frame());
    expect(one.position.distanceTo(before), 'her train still carries her').toBeGreaterThan(0.5);
    // Her picture is still the ride's, from outside and of her own train. Seen red with no `watchFriend`:
    // "they look at her: expected 2.610867585285055 to be less than 0.5".
    expect(aboard.of(first)!.camera, "the ride's shots are hers now").toBe(ride.camera);
    expect(ride.showsHer, 'never through eyes').toBe(true);
    expect(offCentre(ride.camera, one), "the ride's shots go on for her: they look at her").toBeLessThan(0.5);
    for (let t = 0; t < 400 && one.riding; t += DT) ride.update(frame());
    expect(one.riding, 'she is put down when her train is home').toBe(false);
    expect(aboard.of(first)).toBeNull();
  });

  it('a child who leaves the game on a ride is taken off it', () => {
    // Seen red without `letGo` in `World.releaseVisitor`: "off her ride: expected true to be false".
    const ride = world.thrillRides[0]!;
    stand(one, 3, 4);
    stand(two, 30, 30);
    expect(ride.requestBoard(first)).toBe(true);
    expect(ride.requestBoard(second)).toBe(true);
    world.releaseVisitor(two);
    expect(two.riding, 'off her ride').toBe(false);
    expect(aboard.of(second)).toBeNull();
    expect(one.riding, 'player one rides on').toBe(true);
    ride.endRide();
    expect(one.riding).toBe(false);
  });
});

describe('the Skyride, both children in one train', () => {
  const run = (until: () => boolean, seconds: number): boolean => {
    for (let t = 0; t < seconds; t += DT) {
      if (until()) return true;
      world.rideLifts.update(DT);
      world.coaster.update(frame());
    }
    return until();
  };

  /** Her train waits to be filled from the crowd, and this park has none: it goes without them. */
  const nobodyToFill = (): void => {
    (world.coaster as unknown as { riders: { filling: unknown } }).riders.filling = null;
  };

  it('the second to ask sits behind the first in the same train; she gets off and the first rides on', () => {
    // Seen red with `Coaster.requestBoard` refusing while it has a child (no `roomBeside`):
    // "she sits behind her: expected false to be true".
    stand(one, 3, 4);
    stand(two, 30, 30);
    expect(world.coaster.requestBoard(first)).toBe(true);
    expect(run(() => one.riding, 300), 'player one is in').toBe(true);
    expect(world.coaster.requestBoard(second), 'she sits behind her').toBe(true);
    expect(two.riding).toBe(true);
    expect(aboard.of(second)!.vehicle, 'the same vehicle: one picture').toBe(aboard.of(first)!.vehicle);
    run(() => false, 20);
    expect(one.riding && two.riding, 'both still aboard, going round').toBe(true);
    const apart = one.position.distanceTo(two.position);
    expect(apart, 'a seat each').toBeGreaterThan(0.4);
    expect(apart, 'in the same car').toBeLessThan(2.5);
    // The one picture is the train's own, from outside. Seen red with no `boarding.outside`:
    // "a view of both from outside: expected undefined to be truthy";
    // and with no `showBoth` a frame: "it goes with the train: expected 16.27762568302301 to be less than 6".
    const outside = aboard.of(first)!.outside;
    expect(outside, 'a view of both from outside').toBeTruthy();
    expect(aboard.of(second)!.outside).toBe(outside);
    const from = one.position.clone();
    nobodyToFill();
    expect(run(() => one.position.distanceTo(from) > 20, 120), 'the train goes').toBe(true);
    expect(outside!.position.distanceTo(one.position), 'it goes with the train').toBeLessThan(6);
    aboard.of(second)!.end();
    expect(two.riding, 'she is off').toBe(false);
    expect(one.riding, 'player one rides on').toBe(true);
    world.coaster.endRide();
    expect(one.riding).toBe(false);
  });

  it('the first gets off and the second rides on home, and is put down by the door', () => {
    // Seen red with nothing putting her down as her train comes home (no `friend.off()` in `arrive`):
    // "put down when her train is home: expected true to be false".
    stand(one, 3, 4);
    stand(two, 30, 30);
    expect(run(() => world.coaster.requestBoard(second), 300)).toBe(true);
    expect(run(() => two.riding, 300)).toBe(true);
    expect(world.coaster.requestBoard(first), 'player one sits behind her').toBe(true);
    run(() => false, 20);
    aboard.of(second)!.end();
    expect(two.riding).toBe(false);
    expect(one.riding, 'she rides on').toBe(true);
    const from = one.position.clone();
    nobodyToFill();
    expect(run(() => one.position.distanceTo(from) > 20, 120), 'the train goes').toBe(true);
    expect(aboard.of(first)!.camera!.position.distanceTo(one.position), 'her picture still goes with the train').toBeLessThan(7);
    expect(run(() => !one.riding, 600), 'put down when her train is home').toBe(true);
    expect(aboard.of(first)).toBeNull();
    const door = world.coaster.doorSpot();
    if (door) expect(Math.hypot(one.position.x - door.x, one.position.z - door.z), 'by the door').toBeLessThan(3);
  });
});

describe('the hot air balloon, both children in the basket', () => {
  it('the other child gets in beside the first while she is getting in; each jumps out under her own parachute', () => {
    // Seen red with `BalloonRide.requestBoard` refusing while it has a child ("if (this.rider) return false"):
    // "she gets in beside her: expected false to be true".
    const balloon = world.balloon;
    expect(balloon, 'park 5 has a balloon').not.toBeNull();
    if (!balloon) return;
    stand(one, 3, 4);
    stand(two, 30, 30);
    expect(balloon.requestBoard({}, first)).toBe(true);
    expect(balloon.requestBoard({}, second), 'she gets in beside her').toBe(true);
    expect(one.riding && two.riding).toBe(true);
    expect(aboard.of(second)!.vehicle, 'the same vehicle: one picture').toBe(aboard.of(first)!.vehicle);
    expect(one.rideHolder!.companion, 'the place beside her is the other child\'s').toBe('in her backpack');
    for (let t = 0; t < 120 && !balloon.canJumpOut; t += DT) balloon.update(frame());
    expect(balloon.canJumpOut, 'high enough to jump').toBe(true);
    expect(aboard.of(first)!.outside, "the one picture is the ride's own view from outside").toBeDefined();
    expect(balloon.showsHer, 'never through one child\'s eyes').toBe(true);
    expect(one.position.distanceTo(two.position), 'a place each in the basket').toBeGreaterThan(0.4);
    expect(balloon.mayJump(two), 'the second child may jump too').toBe(true);
    // Her own chip, and her own jump button (the frame's input is player one's and presses nothing).
    expect(balloon.interactZones(second)[0]?.actions?.(second).map((action) => action.label)).toEqual(['Use parachute', 'Change view']);
    pressed.add('jump');
    balloon.update(frame());
    pressed.clear();
    expect(balloon.parachutes(two), 'she floats down under her own parachute').toBe(true);
    expect(balloon.parachutes(one)).toBe(false);
    expect(one.riding, 'player one is still in the basket').toBe(true);
    expect(aboard.of(second), 'out of the vehicle: a half each again').toBeNull();
    // Then the first jumps as well: two parachutes at once.
    expect(balloon.jumpOut(), 'player one jumps').toBe(true);
    expect(balloon.parachutes(one)).toBe(true);
    for (let t = 0; t < 180 && (one.riding || two.riding); t += DT) balloon.update(frame());
    expect(two.riding, 'she is on her feet').toBe(false);
    expect(one.riding, 'player one is on her feet').toBe(false);
    // Flown home with nobody in it, and offered to either child again.
    const offered = (by: typeof first): boolean => balloon.interactZones(by).some((zone) => zone.id === 'hotAirBalloon-basket');
    for (let t = 0; t < 300 && !(offered(first) && offered(second)); t += DT) balloon.update(frame());
    expect(offered(first) && offered(second), 'the balloon is home for the next flight').toBe(true);
  });

  it('the first child ends the flight for herself and the other flies on, and is put down on the deck at the end', () => {
    // Seen red with `letHerOff` putting both down (no `leaveToFriend`): "player one flies on: expected false to be true".
    const balloon = world.balloon;
    if (!balloon) return;
    for (let t = 0; t < 120 && balloon.isRiding; t += DT) balloon.update(frame());
    stand(one, 3, 4);
    stand(two, 30, 30);
    let asked = false;
    for (let t = 0; t < 200 && !asked; t += DT) {
      balloon.update(frame());
      asked = balloon.requestBoard({}, second);
    }
    expect(asked, 'the balloon is back for another flight').toBe(true);
    expect(balloon.requestBoard({}, first), 'player one gets in beside her').toBe(true);
    for (let t = 0; t < 30; t += DT) balloon.update(frame());
    expect(one.riding && two.riding, 'both up in it').toBe(true);
    aboard.of(second)!.end();
    expect(two.riding).toBe(false);
    expect(one.riding, 'player one flies on').toBe(true);
    expect(balloon.requestBoard({}, second), 'not for anybody to board while it is up').toBe(false);
    for (let t = 0; t < 2; t += DT) balloon.update(frame());
    expect(offCentre(aboard.of(first)!.camera!, one), "her picture is the ride's, looking at her").toBeLessThan(0.5);
    for (let t = 0; t < 400 && one.riding; t += DT) balloon.update(frame());
    expect(one.riding, 'home: she is out on the deck').toBe(false);
    expect(aboard.of(first)).toBeNull();
    expect(one.position.distanceTo(two.position), 'not in one spot').toBeGreaterThan(0.8);
    // And it is there for another flight.
    let again = false;
    for (let t = 0; t < 60 && !again; t += DT) {
      balloon.update(frame());
      again = balloon.requestBoard({}, first);
    }
    expect(again, 'the balloon takes the next child').toBe(true);
    balloon.endRide();
    expect(one.riding).toBe(false);
  });
});
