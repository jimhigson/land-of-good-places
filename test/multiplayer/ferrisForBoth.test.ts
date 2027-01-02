import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/core/types';
import type { Player } from '../../src/entities/Player';
import type { CarKind } from '../../src/minigames/ferrisWheel/carPlan';
import type { Actor, ActorParts } from '../../src/world/players';
import type { FerrisWheelRide } from '../../src/world/ferrisWheel/FerrisWheelRide';
import type { SpaceTransitionControls } from '../../src/world/SpaceManager';
import type { World } from '../../src/world/World';

/**
 * **The Space Ferris Wheel for either child, and both** (branch
 * `mp/s3-ferris`; Jim, 1 Jan 2027: *"Both players get the same car if they
 * choose the same type in the ferris wheel and we skip being first person
 * view again to show both of them"*).
 *
 * The real park, headless, with two real `Player`s, as `ridesForEach.test.ts`
 * builds it. **Seen red** (2 Jan 2027, park 5), each by breaking its clause;
 * the break is beside each test.
 */

let world: World;
let wheel: FerrisWheelRide;
let one: Player;
let two: Player;
let first: Actor;
let second: Actor;
let aboard: typeof import('../../src/world/rides/aboard').aboard;
let terrainHeight: (x: number, z: number) => number;
let talk: { readonly x: number; readonly z: number };
/** What each child's card of cars is waiting to be told. */
const pick: { one: ((kind: CarKind) => void) | null; two: ((kind: CarKind) => void) | null } = { one: null, two: null };

const DT = 1 / 30;
let elapsed = 0;
const idle = { setMouseCaptureActive: () => {}, isDown: () => false, anyPress: false, pointerPress: null, justPressed: () => false, moveX: 0, moveY: 0, peekX: 0, peekY: 0 };

function run(until: () => boolean, seconds: number): boolean {
  for (let t = 0; t < seconds && !until(); t += DT) {
    elapsed += DT;
    const frame = { dt: DT, elapsed, frame: 0, playerPosition: one.position, cameraForward: { x: 0, y: 0, z: -1 }, input: idle } as unknown as FrameContext;
    world.anchorPlots.update(frame);
    wheel.update(frame);
  }
  return until();
}

function stand(player: Player, x: number, z: number): void {
  const y = terrainHeight(x, z);
  // A child new to the park is held by the cat bus.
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
  const { FERRIS_TALK } = await import('../../src/minigames/ferrisWheel/exit');
  talk = { x: FERRIS_TALK.x, z: FERRIS_TALK.z };

  world = buildHeadlessPark().world;
  wheel = world.ferrisWheel;
  one = new PlayerClass(world.physics, new IsoCamera(), new Vector3(0, 0, 0));
  two = new PlayerClass(world.physics, new IsoCamera(), new Vector3(30, 0, 30), guestProfile(2).store);
  world.attachPlayer(one);
  const doors: SpaceTransitionControls = { cancelWalk: () => {}, snapCamera: () => {}, iris: (midpoint) => midpoint() };
  world.attachVisitor(two, doors);
  first = world.players.first;
  second = world.players.of(two)!;
  world.players.seat(second, { store: guestProfile(2).store, controls: idle, walkTo: () => false } as unknown as ActorParts);
  wheel.onChoose = (_last, chosen) => void (pick.one = chosen);
  wheel.onSecondCar = (car) => void (car.onChoose = (_last, chosen) => void (pick.two = chosen));
}, 120_000);

beforeEach(() => {
  wheel.endRide();
  wheel.secondCar?.endRide();
  // Two frames: the share is made on the first with two children in the park.
  for (let i = 0; i < 2; i += 1) run(() => false, DT);
  stand(one, talk.x, talk.z);
  stand(two, talk.x + 1.3, talk.z);
  pick.one = pick.two = null;
});

describe('the Space Ferris Wheel, for two children', () => {
  it('a second child rides in a car of her own, and the other keeps her park', () => {
    // Seen red with `WheelShare.settle` taking the highest sky instead of the lowest: "the other child's sky: expected 1 to be +0".
    expect(wheel.requestBoard(second)).toBe(true);
    expect(pick.one, 'player one is asked nothing').toBeNull();
    pick.two!('moon');
    const car = wheel.secondCar!;
    expect(run(() => car.isRiding, 60), 'she got in').toBe(true);
    expect(two.riding).toBe(true);
    expect(one.riding || wheel.isRiding).toBe(false);
    expect(aboard.of(second)?.vehicle).toBe(car);
    expect(aboard.of(first)).toBeNull();
    expect(run(() => car.sky.space === 1 && !car.sky.park, 90), 'she is up in space').toBe(true);
    expect(world.dayNight.spaceFactor, "the other child's sky").toBe(0);
    expect(world.parkAway, "the other child's park").toBe(false);
    // Each picture has its own, and the frame's is put back after the last.
    expect(wheel.enterPicture(1)).toMatchObject({ space: 1, park: false });
    expect([car.group.visible, wheel.pictureAway]).toEqual([true, true]);
    expect(wheel.enterPicture(0)).toMatchObject({ space: 0, park: true });
    expect([car.group.visible, wheel.pictureAway]).toEqual([false, false]);
    wheel.leavePicture();
    car.endRide();
    expect([two.riding, aboard.of(second)]).toEqual([false, null]);
  });

  it('the same kind is the same car: both in it, one vehicle with an outside view, put down side by side', () => {
    // Seen red with `joinTheirs` answering false at once: "both in one car: expected undefined to be 1".
    wheel.requestBoard();
    wheel.requestBoard(second);
    pick.two!('rocket');
    pick.one!('rocket');
    expect(run(() => wheel.isRiding, 60)).toBe(true);
    expect(wheel.sharedWith?.index, 'both in one car').toBe(1);
    expect(wheel.secondCar!.isRiding).toBe(false);
    expect([one.riding, two.riding]).toEqual([true, true]);
    run(() => false, 1);
    const [hers, theirs] = [aboard.of(first)!, aboard.of(second)!];
    expect(hers.vehicle).toBe(theirs.vehicle);
    expect(hers.outside, 'a view of both from outside').toBe(wheel.rideView!.camera);
    expect(wheel.onScreen && hers.showsHer && theirs.showsHer).toBe(true);
    expect(one.position.distanceTo(two.position), 'a seat each').toBeGreaterThan(0.5);
    // Either child's "let me off" is both's.
    theirs.end();
    expect([one.riding, two.riding]).toEqual([false, false]);
    expect(one.position.distanceTo(two.position), 'not put down on one another').toBeGreaterThan(0.6);
    expect(wheel.sharedWith).toBeNull();
    // …and she can ask for another ride.
    expect(wheel.requestBoard(second)).toBe(true);
  });

  it('different kinds are a car each, and neither child is seen sat in the sky of the other\'s picture', () => {
    // Seen red with `hideRidersApartFrom` not called: "player two in player one's picture: expected true to be false".
    wheel.requestBoard();
    wheel.requestBoard(second);
    pick.one!('planet');
    pick.two!('saucer');
    const car = wheel.secondCar!;
    expect(run(() => wheel.isRiding && car.isRiding, 90), 'both riding').toBe(true);
    expect(aboard.of(first)!.vehicle).not.toBe(aboard.of(second)!.vehicle);
    one.group.visible = two.group.visible = true;
    wheel.enterPicture(0);
    expect(two.group.visible, "player two in player one's picture").toBe(false);
    expect(one.group.visible).toBe(true);
    wheel.enterPicture(1);
    expect([one.group.visible, two.group.visible]).toEqual([false, true]);
    wheel.leavePicture();
    expect([one.group.visible, two.group.visible]).toEqual([true, true]);
  });

  it('player one walks off before their car is down: the other child still gets it', () => {
    // Seen red without the hand-over in `awaitCar`: "she has her ride: expected false to be true".
    wheel.requestBoard();
    wheel.requestBoard(second);
    pick.one!('moon');
    pick.two!('moon');
    expect(wheel.sharedWith?.index).toBe(1);
    stand(one, talk.x + 20, talk.z + 20);
    const car = wheel.secondCar!;
    expect(run(() => car.isRiding, 60), 'she has her ride').toBe(true);
    expect([one.riding, two.riding]).toEqual([false, true]);
  });
});
