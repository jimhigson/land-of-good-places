import { beforeAll, describe, expect, it } from 'vitest';
import type { Object3D } from 'three';
import type { FrameContext } from '../../src/core/types';
import type { Player } from '../../src/entities/Player';
import type { HotelRoom } from '../../src/world/hotel/layout';
import type { SpaceTransitionControls } from '../../src/world/SpaceManager';
import type { PortalBand } from '../../src/world/tapSpacing';
import type { World } from '../../src/world/World';

/**
 * **Two children and the hotel's doors** (`world/occupancy.ts`, `Hotel.ts`,
 * `hotel/interior.ts`): either child walks in at the tower's front door, out
 * at the lobby's, and between the top corridor and the suite on her own, and
 * the hotel stays drawn while anyone is in a room.
 *
 * The real park, headless (`scripts/park-harness.mts`, the hotel furnished up
 * front), with two real `Player`s, in the shape of `twoInARoom.test.ts`. A
 * child "walks through" a door by being stood in its band. The hotel's
 * `update` is called as the world calls it.
 *
 * **The window moment is the single-player control**: while player one looks
 * out of a window the hotel is hidden outright, with one child and with two,
 * and `playerIsInside` is false (the park is drawn, lit by its own sky).
 *
 * **Seen red** (1 Jan 2027, park 5), three ways. With `leaveToPark` hiding
 * the hotel whatever the other child is doing (`hotelRoot.visible = false`):
 * `3 failed | 6 passed`, among them "player two still inside, so the hotel is
 * still drawn: expected false to be true". With the window moment's midpoint
 * leaving the hotel drawn while anyone is in it (`= this.occupancy.any`, the
 * blanket change the plan's critic ruled out): `2 failed | 7 passed`, "one
 * child looking out of a window: the hotel is not drawn: expected true to be
 * false". With the disco lights lit for player one's room only:
 * `1 failed | 8 passed`, "the lobby's disco ball burns for her, with player
 * one in the park: expected [] to deeply equal [ 'hotel.lobby' ]".
 */

interface Hands extends SpaceTransitionControls {
  snapped: number;
}

/** What this asks of the hotel that is private to it. */
interface HotelInside {
  readonly interior: {
    lookOutside(room: HotelRoom): void;
    readonly discoLights: readonly { readonly room: HotelRoom; readonly lights: readonly Object3D[] }[];
  } | null;
}

let world: World;
let one: Player;
let two: Player;
let hands: Hands;
let layout: typeof import('../../src/world/hotel/layout');
let spaceAt: (x: number, z: number) => string;
let elapsed = 0;

function makeHands(): Hands {
  const made: Hands = {
    snapped: 0,
    cancelWalk: () => {},
    snapCamera: () => {
      made.snapped += 1;
    },
    // Runs its midpoint at once, as the harness's does. The hotel is furnished, so nothing is waited on.
    iris: (midpoint, ready, opened) => {
      if (ready !== undefined) throw new Error('twoInTheHotel: the hotel is furnished, so no door should wait');
      midpoint();
      opened?.();
    },
  };
  return made;
}

function frame(dt = 1 / 60): void {
  elapsed += dt;
  world.hotel.update({
    dt,
    elapsed,
    frame: Math.round(elapsed * 60),
    playerPosition: one.position,
    input: { manualMoveActive: false, moveAmount: 0, anyPress: false, pointerPress: false, justPressed: () => false, peekX: 0, peekY: 0 },
  } as unknown as FrameContext);
}

function standIn(player: Player, band: PortalBand): void {
  player.position.set(band.centreX, band.y, band.centreZ);
  player.previousPosition.copy(player.position);
}

/** Long enough for a door's cooldown to have run out. */
function wait(): void {
  for (let i = 0; i < 70; i += 1) frame();
}

function band(room: HotelRoom, kind: string): PortalBand {
  const found = layout.hotelDoorBands(room).find((candidate) => candidate.kind === kind);
  if (!found) throw new Error(`twoInTheHotel: ${room.space} has no ${kind} band`);
  return found;
}

/** Walks `player` through a door and runs the frame that notices. */
function through(player: Player, door: PortalBand): void {
  standIn(player, door);
  frame();
}

function roomOf(player: Player): string {
  return spaceAt(player.position.x, player.position.z);
}

/** The rooms whose disco lights burn now. */
function litRooms(): string[] {
  const rigs = (world.hotel as unknown as HotelInside).interior!.discoLights;
  return [...new Set(rigs.filter((rig) => rig.lights.some((light) => light.visible)).map((rig) => rig.room.space))].sort();
}

/** Both children out in the park, well away from the door, every cooldown run out. */
function reset(): void {
  if (one.riding) one.letGo();
  world.hotel.releasePlayer();
  world.releaseVisitor(two);
  for (const [player, x] of [[one, 0], [two, 1]] as const) {
    player.position.set(x, 0, 0);
    player.previousPosition.copy(player.position);
  }
  wait();
  expect(world.hotel.hotelRoot.visible, 'control: nobody inside, so nothing drawn').toBe(false);
  expect(world.hotel.playerIsInside, 'control: player one is out').toBe(false);
  expect(world.hotel.isInside(two), 'control: player two is out').toBe(false);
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
  const { saveFlags } = await import('../../src/state/flags');
  layout = await import('../../src/world/hotel/layout');
  spaceAt = (await import('../../src/world/spaces')).spaceAt;

  world = buildHeadlessPark().world;
  one = new playerModule.Player(world.physics, new IsoCamera(), new Vector3(0, 0, 0));
  two = new playerModule.Player(world.physics, new IsoCamera(), new Vector3(1, 0, 0));
  hands = makeHands();

  expect(world.hotel.furnished, 'control: the hotel is furnished, so its door opens at once').toBe(true);
  // The suite's door is open to a guest with a key.
  saveFlags.giveHotelKey();
  world.hotel.attachPlayer(one);
  // Not aboard the cat bus: what is asked here is the doors, of a child on her own feet.
  const { arrival } = world.entrance;
  if (arrival) arrival.attachSecond = () => {};
  world.attachVisitor(two, hands);
  expect(two.riding, 'control: player two is on her own feet, or no door would open for her').toBe(false);
}, 240_000);

describe("two children and the hotel's doors", () => {
  it('lets player two in on her own: she is in the lobby, player one is not, and the hotel is drawn', () => {
    reset();
    const snapped = hands.snapped;
    through(two, world.hotel.towerDoorBand());
    expect(world.hotel.isInside(two), 'player two is inside').toBe(true);
    expect(roomOf(two), 'in the lobby').toBe(layout.LOBBY.space);
    expect(world.hotel.playerIsInside, 'player one is not').toBe(false);
    expect(world.hotel.hotelRoot.visible, 'the hotel is drawn').toBe(true);
    expect(hands.snapped, 'her own camera was put on her').toBe(snapped + 1);
    expect(world.visitorServedIn(roomOf(two)), 'she may be left in the hotel alone').toBe(true);
    frame();
    expect(litRooms(), "the lobby's disco ball burns for her, with player one in the park").toEqual([layout.LOBBY.space]);
    // And not for a room she is not in.
    two.teleportTo(layout.SUITE.originX, 0, layout.SUITE.originZ, 0);
    frame();
    expect(litRooms(), 'nobody in the lobby, so its ball is dark').toEqual([]);
  });

  it('player one walks in and out: the hotel is still drawn for player two, whose door is untouched', () => {
    reset();
    through(two, world.hotel.towerDoorBand());
    wait();
    const at = two.position.clone();
    through(one, world.hotel.towerDoorBand());
    expect(world.hotel.playerIsInside, 'player one is inside').toBe(true);
    expect(world.hotel.isInside(two), 'player two still is').toBe(true);
    wait();
    through(one, band(layout.LOBBY, 'exit'));
    expect(world.hotel.playerIsInside, 'player one is out').toBe(false);
    expect(roomOf(one), 'in the park').toBe(spaceAt(0, 0));
    expect(world.hotel.isInside(two), 'player two still inside').toBe(true);
    expect(world.hotel.hotelRoot.visible, 'player two still inside, so the hotel is still drawn').toBe(true);
    expect(two.position.distanceTo(at), 'player two was not moved').toBe(0);
    // Player one's door has only just fired: its cooldown is hers alone.
    through(two, band(layout.LOBBY, 'exit'));
    expect(world.hotel.isInside(two), "player two's door opens at once, whatever player one's cooldown").toBe(false);
    expect(world.hotel.hotelRoot.visible, 'both out, nothing drawn').toBe(false);
  });

  it('player two walks out while player one stays: the hotel is still drawn', () => {
    reset();
    through(one, world.hotel.towerDoorBand());
    through(two, world.hotel.towerDoorBand());
    wait();
    through(two, band(layout.LOBBY, 'exit'));
    expect(world.hotel.isInside(two), 'player two is out').toBe(false);
    expect(world.hotel.playerIsInside, 'player one still inside').toBe(true);
    expect(world.hotel.hotelRoot.visible, 'still drawn for player one').toBe(true);
  });

  it('takes player two through an inner door on her own: suite to corridor and back, player one where she was', () => {
    reset();
    through(one, world.hotel.towerDoorBand());
    const oneAt = one.position.clone();
    // Put beside player one, then in the suite: found standing in a room, she is inside.
    two.teleportTo(layout.SUITE.originX, 0, layout.SUITE.originZ, 0);
    frame();
    expect(world.hotel.isInside(two), 'found standing in the suite, she is inside').toBe(true);
    wait();
    through(two, band(layout.SUITE, 'corridor-door'));
    expect(roomOf(two), 'through the suite\'s door into the corridor').toBe(layout.CORRIDOR.space);
    expect(one.position.distanceTo(oneAt), 'player one was not moved').toBe(0);
    expect(roomOf(one), 'and is still in the lobby').toBe(layout.LOBBY.space);
    frame();
    expect(litRooms(), "the lobby's ball burns for player one").toEqual([layout.LOBBY.space]);
    wait();
    through(two, band(layout.CORRIDOR, 'suite-portal'));
    expect(roomOf(two), 'and back into the suite').toBe(layout.SUITE.space);
    expect(world.hotel.isInside(two)).toBe(true);
    expect(world.hotel.playerIsInside, 'player one still inside').toBe(true);
  });

  it('holds a child off her own door for its cooldown, and not the other child', () => {
    reset();
    through(two, world.hotel.towerDoorBand());
    through(two, band(layout.LOBBY, 'exit'));
    expect(world.hotel.isInside(two), 'control: player two was held in by the cooldown of the door she had just come through').toBe(true);
    through(one, world.hotel.towerDoorBand());
    expect(world.hotel.playerIsInside, "player one's door opens while player two's is cooling").toBe(true);
  });

  it('a second child taken away by something that is not a door is no longer inside', () => {
    reset();
    through(two, world.hotel.towerDoorBand());
    world.releaseVisitor(two);
    expect(world.hotel.isInside(two), 'released').toBe(false);
    expect(world.hotel.hotelRoot.visible, 'nobody inside, nothing drawn').toBe(false);
  });

  it('asks each child to leave by name', () => {
    reset();
    through(two, world.hotel.towerDoorBand());
    wait();
    let opened = 0;
    expect(world.hotel.leaveNow(() => (opened += 1)), 'player one is not inside: nothing to leave').toBe(false);
    expect(world.hotel.leaveNow(() => (opened += 1), two), 'player two is asked to leave').toBe(true);
    expect(opened, 'and told when she is out').toBe(1);
    expect(world.hotel.isInside(two)).toBe(false);
    expect(roomOf(two), 'in the park').toBe(spaceAt(0, 0));
    expect(world.hotel.hotelRoot.visible).toBe(false);
  });

  it("player one's look out of a window, alone: the hotel is hidden outright and playerIsInside is false", () => {
    reset();
    through(one, world.hotel.towerDoorBand());
    wait();
    const interior = (world.hotel as unknown as HotelInside).interior!;
    interior.lookOutside(layout.LOBBY);
    expect(one.riding, 'control: the window has her').toBe(true);
    expect(world.hotel.playerIsInside, 'the park is lit by its own sky for the view').toBe(false);
    expect(world.hotel.hotelRoot.visible, 'one child looking out of a window: the hotel is not drawn').toBe(false);
    one.letGo();
    expect(one.riding, 'control: the look is over').toBe(false);
    expect(world.hotel.playerIsInside, 'back in the room').toBe(true);
    expect(world.hotel.hotelRoot.visible, 'and the hotel is drawn again').toBe(true);
  });

  it("player one's look out of a window with player two in a room: hidden for the shot, drawn again after, and after player one has gone", () => {
    reset();
    through(one, world.hotel.towerDoorBand());
    through(two, world.hotel.towerDoorBand());
    wait();
    const interior = (world.hotel as unknown as HotelInside).interior!;
    interior.lookOutside(layout.LOBBY);
    expect(world.hotel.playerIsInside).toBe(false);
    expect(world.hotel.hotelRoot.visible, 'the shot is the whole screen\'s: hidden with two as with one').toBe(false);
    expect(world.hotel.isInside(two), 'player two is still in her room').toBe(true);
    one.letGo();
    expect(world.hotel.hotelRoot.visible, 'drawn again').toBe(true);
    wait();
    through(one, band(layout.LOBBY, 'exit'));
    expect(world.hotel.playerIsInside).toBe(false);
    expect(world.hotel.hotelRoot.visible, 'still drawn for player two').toBe(true);
  });
});
