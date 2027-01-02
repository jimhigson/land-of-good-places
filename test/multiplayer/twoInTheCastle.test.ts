import { beforeAll, describe, expect, it } from 'vitest';
import type { Group } from 'three';
import type { FrameContext } from '../../src/core/types';
import type { Player } from '../../src/entities/Player';
import type { CastleFloor } from '../../src/world/building/floors';
import type { SpaceTransitionControls } from '../../src/world/SpaceManager';
import type { PortalBand } from '../../src/world/tapSpacing';
import type { World } from '../../src/world/World';

/**
 * **Two children and the castle's doors** (`world/occupancy.ts`,
 * `Building.ts`): either child walks in and out at the front door on her own,
 * the castle stays drawn while anyone is in it, and the lift that takes
 * player one to another floor never switches off the floor the other child
 * is standing on.
 *
 * The real park, headless (`scripts/park-harness.mts`, the castle furnished
 * up front), with two real `Player`s, in the shape of `twoInARoom.test.ts`. A
 * child "walks through" the front door by being stood in its band. The lift
 * is asked for its portal alone (`Building.travelTo`, with the lift said to
 * be holding her) for player one; player two rides her own, the whole ride
 * (`herLift`, since `mp/s2-castle` gave each child a lift and took away the
 * walk into the doors).
 *
 * **Seen red** (1 Jan 2027, park 5), two ways, the two bugs this is here for.
 * With `exitToGarden` hiding the interior whatever the other child is doing
 * (`interiorRoot.visible = false`): `5 failed | 5 passed`, among them "player
 * two still inside, so the castle is still drawn: expected false to be true".
 * With `travelTo` showing one floor only, as `showOnly` did:
 * `2 failed | 8 passed`, "the mall is still drawn under player two: expected
 * false to be true" and "the mall for player two, the roof for player one:
 * expected [ 'The roof garden' ] to deeply equal [ 'The mall', 'The roof garden' ]".
 */

interface Hands extends SpaceTransitionControls {
  snapped: number;
}

/** What this asks of the castle that is private to it. */
interface CastleInside {
  readonly shell: { readonly floorGroups: readonly Group[] };
  readonly interiorLighting: { readonly group: Group };
  readonly liftRide: { holds: (player: Player) => boolean };
  /** Every child's own lift, by visitor: player two's is the second. */
  readonly lifts: readonly { call(): void; go(floor: number): void }[];
  readonly ride: { readonly rider: { readonly player: Player } } | null;
  /** The band across the top of the giant slide, out in the park. */
  readonly slideTop: PortalBand & { readonly yaw: number };
  travelTo(floor: CastleFloor, arrived: () => void): void;
}

let world: World;
let one: Player;
let two: Player;
let hands: Hands;
let inside: CastleInside;
let entrance: PortalBand;
let exit: PortalBand;
let floors: typeof import('../../src/world/building/floors');
let constants: { PARK_FLY_CEILING: number; INDOOR_FLY_CEILING: number; BUILDING_BASE_Y: number };
let roofPlatform: { x: number; y: number; z: number };
/** The lift's doors, floor-local: the strip of floor against them, and a spot well out in front of them. */
let liftDoors: { x: number; z: number; outInFront: number };
let spaceAt: (x: number, z: number) => string;
let elapsed = 0;

function makeHands(): Hands {
  const made: Hands = {
    snapped: 0,
    cancelWalk: () => {},
    snapCamera: () => {
      made.snapped += 1;
    },
    // Runs its midpoint at once, as the harness's does. The castle is furnished, so nothing is waited on.
    iris: (midpoint, ready, opened) => {
      if (ready !== undefined) throw new Error('twoInTheCastle: the castle is furnished, so no door should wait');
      midpoint();
      opened?.();
    },
  };
  return made;
}

function frame(dt = 1 / 60): void {
  elapsed += dt;
  world.building.update({
    dt,
    elapsed,
    frame: Math.round(elapsed * 60),
    playerPosition: one.position,
    input: { manualMoveActive: false, moveAmount: 0, justPressed: () => false, peekX: 0, peekY: 0 },
  } as unknown as FrameContext);
}

function standAt(player: Player, x: number, y: number, z: number): void {
  player.position.set(x, y, z);
  player.previousPosition.copy(player.position);
}

/** Long enough for a door's cooldown to have run out. */
function wait(): void {
  for (let i = 0; i < 70; i += 1) frame();
}

/** Walks `player` in at the front door, or out of it, and runs the frame that notices. */
function through(player: Player, way: 'in' | 'out'): void {
  if (way === 'in') standAt(player, entrance.centreX, entrance.y, entrance.centreZ);
  else standAt(player, exit.centreX, constants.BUILDING_BASE_Y, exit.centreZ);
  frame();
}

/** Walks `player` up the giant slide, out in the park, and through its top, and runs the frame that notices. */
function upThroughTheSlideTop(player: Player): void {
  const band = inside.slideTop;
  const upX = -Math.sin(band.yaw);
  const upZ = -Math.cos(band.yaw);
  player.position.set(band.centreX, band.y, band.centreZ);
  player.previousPosition.set(band.centreX - upX * 0.2, band.y, band.centreZ - upZ * 0.2);
  frame();
}

/**
 * Stands `player` against the lift's doors on `floor`, walking into them
 * (`walking`, m/s along x: the doors are in the west wall) or just stood
 * there, and runs the frame that notices.
 */
function atTheLiftDoors(player: Player, floor: CastleFloor, walking = -3): void {
  standAt(player, floors.floorX(floor, liftDoors.x), constants.BUILDING_BASE_Y, floors.floorZ(floor, liftDoors.z));
  const asked = (player as unknown as { desiredVelocity: { set(x: number, y: number, z: number): void } }).desiredVelocity;
  asked.set(walking, 0, 0);
  frame();
  asked.set(0, 0, 0);
}

/** The floors drawn now, by name. */
function drawn(): string[] {
  return floors.CASTLE_FLOORS.filter((floor) => inside.shell.floorGroups[floor.index]!.visible).map((floor) => floor.name);
}

function floorOf(player: Player): string | null {
  return floors.castleFloorAt(player.position.x, player.position.z)?.name ?? null;
}

/**
 * Player two's own lift, the whole ride (`mp/s2-castle`): stood in its
 * lobby on `from`, she calls it, is drawn in, presses for `to` and is let out.
 */
function herLift(from: CastleFloor, to: CastleFloor): void {
  standAt(two, floors.floorX(from, liftDoors.outInFront - 1), constants.BUILDING_BASE_Y, floors.floorZ(from, liftDoors.z));
  frame();
  inside.lifts[1]!.call();
  for (let i = 0; i < 300 && !two.riding; i += 1) frame();
  expect(two.riding, 'her lift came and drew her in').toBe(true);
  inside.lifts[1]!.go(to.index);
  for (let i = 0; i < 600 && two.riding; i += 1) frame();
  expect(two.riding, 'and let her out').toBe(false);
}

/** Player one's lift, its portal alone: she is on `floor` when this returns. */
function liftTo(floor: CastleFloor): void {
  inside.liftRide.holds = () => true;
  try {
    inside.travelTo(floor, () => {});
  } finally {
    delete (inside.liftRide as { holds?: unknown }).holds;
  }
  frame();
}

/** Both children out in the park, well away from the door, every cooldown run out. */
function reset(): void {
  world.building.releasePlayer();
  world.releaseVisitor(two);
  standAt(one, 0, 0, 0);
  standAt(two, 1, 0, 0);
  wait();
  expect(world.building.interiorRoot.visible, 'control: nobody inside, so nothing drawn').toBe(false);
  expect(world.building.playerIsInside, 'control: player one is out').toBe(false);
  expect(world.building.isInside(two), 'control: player two is out').toBe(false);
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
  const playerModule = await import('../../src/entities/Player');
  const castle = await import('../../src/world/building/Building');
  const steps = await import('../../src/world/slide/steps');
  const coreConstants = await import('../../src/core/constants');
  const layout = await import('../../src/world/building/layout');
  floors = await import('../../src/world/building/floors');
  spaceAt = (await import('../../src/world/spaces')).spaceAt;

  world = buildHeadlessPark().world;
  one = new playerModule.Player(world.physics, new IsoCamera(), new Vector3(0, 0, 0));
  two = new playerModule.Player(world.physics, new IsoCamera(), new Vector3(1, 0, 0));
  hands = makeHands();
  inside = world.building as unknown as CastleInside;
  entrance = castle.castleEntranceBand();
  exit = castle.castleExitBand();
  constants = {
    PARK_FLY_CEILING: coreConstants.PARK_FLY_CEILING,
    INDOOR_FLY_CEILING: playerModule.INDOOR_FLY_CEILING,
    BUILDING_BASE_Y: layout.BUILDING_BASE_Y,
  };
  expect(Number.isFinite(constants.BUILDING_BASE_Y), 'control: the castle has a floor height').toBe(true);
  const top = steps.stepsWalk(steps.ROOF_SLIDE_STEPS).at(-1)!;
  roofPlatform = {
    x: floors.floorX(floors.CASTLE_ROOF, top.x),
    y: layout.BUILDING_BASE_Y + top.y,
    z: floors.floorZ(floors.CASTLE_ROOF, top.z),
  };

  // Against the doors: a body's half-width from the wall, and a little slack.
  liftDoors = { x: layout.LIFT_WALL_X + coreConstants.PLAYER_RADIUS + 0.05, z: layout.LIFT_DOOR_Z, outInFront: layout.LIFT_STAND_X + 1 };
  expect(Number.isFinite(liftDoors.x) && Number.isFinite(inside.slideTop.yaw), 'control: the lift has doors and the slide a top').toBe(true);

  expect(world.building.furnished, 'control: the castle is furnished, so its door opens at once').toBe(true);
  world.building.attachPlayer(one);
  // Not aboard the cat bus: what is asked here is the doors, of a child on her own feet.
  const { arrival } = world.entrance;
  if (arrival) arrival.attachSecond = () => {};
  world.attachVisitor(two, hands);
  expect(two.riding, 'control: player two is on her own feet, or no door would open for her').toBe(false);
}, 240_000);

describe("two children and the castle's doors", () => {
  it('lets player two in on her own: she is on the mall, player one is not, and the castle is drawn', () => {
    reset();
    const snapped = hands.snapped;
    through(two, 'in');
    expect(world.building.isInside(two), 'player two is inside').toBe(true);
    expect(floorOf(two), 'on the mall, the floor with the door').toBe(floors.CASTLE_MALL.name);
    expect(world.building.playerIsInside, 'player one is not').toBe(false);
    expect(world.building.playerInRoofedInterior, 'nor under its roof').toBe(false);
    expect(world.building.interiorRoot.visible, 'the castle is drawn').toBe(true);
    expect(drawn(), 'and her floor of it').toEqual([floors.CASTLE_MALL.name]);
    expect(hands.snapped, 'her own camera was put on her').toBe(snapped + 1);
    expect(world.visitorServedIn(spaceAt(two.position.x, two.position.z)), 'she may be left in the castle alone').toBe(true);
  });

  it('player one goes in, up in the lift and out: the mall stays drawn under player two, whose door is untouched', () => {
    reset();
    through(two, 'in');
    wait();
    const at = two.position.clone();
    through(one, 'in');
    expect(world.building.playerIsInside, 'player one is inside').toBe(true);
    expect(drawn(), 'both on the mall').toEqual([floors.CASTLE_MALL.name]);

    liftTo(floors.CASTLE_HALL);
    expect(floorOf(one), 'player one is in the great hall').toBe(floors.CASTLE_HALL.name);
    expect(inside.shell.floorGroups[floors.CASTLE_MALL.index]!.visible, 'the mall is still drawn under player two').toBe(true);
    expect(drawn(), 'and the hall for player one').toEqual([floors.CASTLE_MALL.name, floors.CASTLE_HALL.name]);
    expect(world.building.isInside(two), 'player two is still inside').toBe(true);

    wait();
    expect(world.building.leaveNow(() => {}), 'player one leaves from the hall').toBe(true);
    frame();
    expect(world.building.playerIsInside, 'player one is out').toBe(false);
    expect(world.building.isInside(two), 'player two still inside').toBe(true);
    expect(world.building.interiorRoot.visible, 'player two still inside, so the castle is still drawn').toBe(true);
    expect(drawn(), 'and only her floor of it').toEqual([floors.CASTLE_MALL.name]);
    expect(two.position.distanceTo(at), 'player two was not moved').toBe(0);

    // Player one's door has only just fired: its cooldown is hers alone.
    through(two, 'out');
    expect(world.building.isInside(two), "player two's door opens at once, whatever player one's cooldown").toBe(false);
    expect(world.building.interiorRoot.visible, 'both out, nothing drawn').toBe(false);
  });

  it('player two walks out while player one stays on another floor: only player one\'s floor is drawn', () => {
    reset();
    through(one, 'in');
    through(two, 'in');
    liftTo(floors.CASTLE_ROOF);
    expect(drawn(), 'the mall for player two, the roof for player one').toEqual([floors.CASTLE_MALL.name, floors.CASTLE_ROOF.name]);
    wait();
    through(two, 'out');
    expect(world.building.isInside(two), 'player two is out').toBe(false);
    expect(spaceAt(two.position.x, two.position.z), 'in the park').toBe(spaceAt(0, 0));
    expect(world.building.playerIsInside, 'player one still inside').toBe(true);
    expect(world.building.interiorRoot.visible, 'still drawn for player one').toBe(true);
    expect(drawn(), 'and only the roof').toEqual([floors.CASTLE_ROOF.name]);
  });

  it('with one child, exactly one floor is ever drawn (what the castle did before)', () => {
    reset();
    through(one, 'in');
    expect(drawn()).toEqual([floors.CASTLE_MALL.name]);
    liftTo(floors.CASTLE_HALL);
    expect(drawn()).toEqual([floors.CASTLE_HALL.name]);
    liftTo(floors.CASTLE_ROOF);
    expect(drawn()).toEqual([floors.CASTLE_ROOF.name]);
    expect(world.building.playerInRoofedInterior, 'the roof garden is outdoors').toBe(false);
    liftTo(floors.CASTLE_MALL);
    expect(drawn()).toEqual([floors.CASTLE_MALL.name]);
    expect(world.building.playerInRoofedInterior, 'the mall is under a roof').toBe(true);
    wait();
    through(one, 'out');
    expect(world.building.playerIsInside).toBe(false);
    expect(world.building.interiorRoot.visible, 'out, nothing drawn').toBe(false);
  });

  it('holds a child off her own door for its cooldown, and not the other child', () => {
    reset();
    through(two, 'in');
    through(two, 'out');
    expect(world.building.isInside(two), 'control: player two was held in by the cooldown of the door she had just come through').toBe(true);
    through(one, 'in');
    expect(world.building.playerIsInside, "player one's door opens while player two's is cooling").toBe(true);
  });

  it('a second child taken away by something that is not a door is no longer inside', () => {
    reset();
    through(two, 'in');
    world.releaseVisitor(two);
    expect(world.building.isInside(two), 'released').toBe(false);
    expect(world.building.interiorRoot.visible, 'nobody inside, nothing drawn').toBe(false);

    // And with player one still in: hers stays.
    standAt(two, 1, 0, 0);
    wait();
    through(one, 'in');
    through(two, 'in');
    world.releaseVisitor(two);
    expect(world.building.playerIsInside, 'player one still inside').toBe(true);
    expect(world.building.interiorRoot.visible, 'still drawn for her').toBe(true);
  });

  it('a second child found standing on a floor (put beside player one) is inside from the next frame', () => {
    reset();
    through(one, 'in');
    liftTo(floors.CASTLE_HALL);
    two.teleportTo(one.position.x + 1, one.position.y, one.position.z, 0);
    frame();
    expect(world.building.isInside(two), 'taken for inside').toBe(true);
    expect(drawn(), 'on the hall, with player one').toEqual([floors.CASTLE_HALL.name]);
    // And left there when player one goes: the castle serves her.
    wait();
    expect(world.building.leaveNow(() => {})).toBe(true);
    frame();
    expect(world.building.interiorRoot.visible, 'still drawn for player two').toBe(true);
    expect(drawn()).toEqual([floors.CASTLE_HALL.name]);
    // Not trapped up there: her own lift takes her down to the floor with the door.
    herLift(floors.CASTLE_HALL, floors.CASTLE_MALL);
    expect(floorOf(two), 'the lift took her down to the mall').toBe(floors.CASTLE_MALL.name);
    expect(drawn(), 'and the mall is what is drawn').toEqual([floors.CASTLE_MALL.name]);
    wait();
    through(two, 'out');
    expect(world.building.isInside(two), 'and she walks out of the front door').toBe(false);
    expect(spaceAt(two.position.x, two.position.z), 'into the park').toBe(spaceAt(0, 0));
  });

  it('a second child who climbs in at the top of the slide can get down again: her lift takes her to the mall, and the door to the park', () => {
    reset();
    const snapped = hands.snapped;
    upThroughTheSlideTop(two);
    expect(world.building.isInside(two), 'control: the top of the slide took her in').toBe(true);
    expect(floorOf(two), 'control: onto the roof garden').toBe(floors.CASTLE_ROOF.name);
    expect(world.building.playerIsInside, 'control: player one is out in the park').toBe(false);
    wait();

    // Out in front of the doors is only the lift's lobby: she is not taken for walking past.
    standAt(two, floors.floorX(floors.CASTLE_ROOF, liftDoors.outInFront), constants.BUILDING_BASE_Y, floors.floorZ(floors.CASTLE_ROOF, liftDoors.z));
    frame();
    expect(floorOf(two), 'in front of the lift, not against its doors: still on the roof').toBe(floors.CASTLE_ROOF.name);

    // Stood against the doors, or walking away from them: put down there, she is not carried off.
    atTheLiftDoors(two, floors.CASTLE_ROOF, 0);
    expect(floorOf(two), 'stood at the doors and not walking: still on the roof').toBe(floors.CASTLE_ROOF.name);
    atTheLiftDoors(two, floors.CASTLE_ROOF, 3);
    expect(floorOf(two), 'walking away from the doors: still on the roof').toBe(floors.CASTLE_ROOF.name);

    // Walking into the doors carries nobody off any more (that was the stopgap before she had a lift of her own).
    atTheLiftDoors(two, floors.CASTLE_ROOF);
    expect(floorOf(two), 'walking into the doors: still on the roof').toBe(floors.CASTLE_ROOF.name);

    herLift(floors.CASTLE_ROOF, floors.CASTLE_MALL);
    expect(floorOf(two), 'her lift takes her down to the mall').toBe(floors.CASTLE_MALL.name);
    expect(world.building.isInside(two), 'still in the castle').toBe(true);
    expect(drawn(), 'the mall drawn, and the roof nobody is on is not').toEqual([floors.CASTLE_MALL.name]);
    expect(hands.snapped, 'her camera was put on her both times').toBe(snapped + 2);
    const local = two.position.x - floors.CASTLE_MALL.originX;
    expect(local, "set down in the mall's lift lobby, clear of its doors").toBeGreaterThan(liftDoors.x + 0.4);
    wait();

    through(two, 'out');
    expect(world.building.isInside(two), 'out of the front door').toBe(false);
    expect(spaceAt(two.position.x, two.position.z), 'in the park').toBe(spaceAt(0, 0));
    expect(world.building.interiorRoot.visible, 'nobody inside, nothing drawn').toBe(false);
  });

  it("player one at the lift's doors is not carried by them: her lift is its panel", () => {
    reset();
    through(one, 'in');
    liftTo(floors.CASTLE_ROOF);
    wait();
    atTheLiftDoors(one, floors.CASTLE_ROOF);
    frame();
    expect(floorOf(one), 'still on the roof').toBe(floors.CASTLE_ROOF.name);
    expect(drawn()).toEqual([floors.CASTLE_ROOF.name]);
  });

  it('gives each child her own flying ceiling, and lights the castle for whoever is under its roof', () => {
    reset();
    frame();
    expect(inside.interiorLighting.group.visible, 'control: nobody in, the lights are off').toBe(false);
    through(two, 'in');
    frame();
    expect(two.flyCeiling, 'player two hovers under the mall\'s ceiling').toBe(constants.INDOOR_FLY_CEILING);
    expect(one.flyCeiling, 'player one flies as high as the park lets her').toBe(constants.PARK_FLY_CEILING);
    expect(inside.interiorLighting.group.visible, 'the castle\'s lights are on for player two').toBe(true);
    wait();
    through(two, 'out');
    frame();
    expect(two.flyCeiling).toBe(constants.PARK_FLY_CEILING);
    expect(inside.interiorLighting.group.visible, 'and off when she has gone').toBe(false);
  });

  it("the slide is either child's, one at a time: a second child on its platform rides, and the roof stays drawn for whoever is left on it", () => {
    reset();
    through(one, 'in');
    liftTo(floors.CASTLE_ROOF);
    two.teleportTo(one.position.x + 1, one.position.y, one.position.z, 0);
    frame();
    expect(world.building.isInside(two), 'control: player two is on the roof').toBe(true);
    wait();
    standAt(two, roofPlatform.x, roofPlatform.y, roofPlatform.z);
    frame();
    frame();
    expect(inside.ride !== null && inside.ride.rider.player === two, 'the platform starts the slide for player two').toBe(true);
    expect(world.building.isInside(two), 'she has left by it').toBe(false);
    expect(world.building.interiorRoot.visible, 'the roof is still drawn for player one').toBe(true);
    // Let off at the bottom, and put back on the roof beside player one.
    two.rideHolder!.letGo();
    expect(inside.ride === null, 'she is off, and the slide is free').toBe(true);
    two.teleportTo(one.position.x + 1, one.position.y, one.position.z, 0);
    frame();
    expect(world.building.isInside(two), 'control: player two is on the roof again').toBe(true);
    // The same spot starts player one's ride.
    standAt(one, roofPlatform.x, roofPlatform.y, roofPlatform.z);
    frame();
    expect(inside.ride !== null && inside.ride.rider.player === one, 'the platform starts the slide for player one').toBe(true);
    expect(world.building.playerIsInside, 'player one has left by the slide').toBe(false);
    expect(world.building.interiorRoot.visible, 'the roof is still drawn for player two').toBe(true);
    expect(drawn()).toEqual([floors.CASTLE_ROOF.name]);
  });

  it('asks each child to leave by name', () => {
    // Player one may be on the slide from the case before: hers is not asked here.
    world.releaseVisitor(two);
    standAt(two, 1, 0, 0);
    wait();
    through(two, 'in');
    wait();
    let opened = 0;
    expect(world.building.leaveNow(() => (opened += 1), two), 'player two is asked to leave').toBe(true);
    expect(opened, 'and told when she is out').toBe(1);
    expect(world.building.isInside(two)).toBe(false);
    expect(world.building.leaveNow(() => {}, two), 'a child who is not inside has nowhere to leave').toBe(false);
  });
});
