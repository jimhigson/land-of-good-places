import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { FrameContext, FramePlayer } from '../../src/core/types.ts';
import type { Player } from '../../src/entities/Player.ts';
import type { World } from '../../src/world/World.ts';

/**
 * **The crowd and the train live where any child is** (two players): the real
 * `World` and its real `NpcSystem`, headless, as `check:undrawn-still` builds
 * them. Player one stands in the hotel's lobby; with her alone the park's
 * crowd is held still and the train stands (today's rule, the control); with
 * a second child out in the park they go on, and a room nobody is in stays
 * as still as ever.
 */

const DT = 1 / 60;
let world: World;
let player: Player;
let spaceAt: (x: number, z: number) => string;
let lobby: Vector3;
let inPark: Vector3;
let frame = 0;
let input: FrameContext['input'];

/** One frame of the world, with player one where she is and `others` beside her. */
function step(others: readonly Vector3[] | null): FrameContext {
  const players: FramePlayer[] | null = others
    ? [player.position, ...others].map((position, index) => ({ index, position, controls: input, space: spaceAt(position.x, position.z) }))
    : null;
  const context: FrameContext = {
    dt: DT,
    elapsed: frame * DT,
    input,
    playerPosition: player.position,
    cameraForward: new Vector3(0, 0, 1),
    frame,
    ...(players ? { players } : {}),
  };
  frame += 1;
  world.update(context);
  return context;
}

const trainAt = (): number => world.train.trains.reduce((sum, one) => sum + one.distance, 0);
const gardenChildren = () => world.npcs.children.filter((child) => spaceAt(child.position.x, child.position.z) === 'garden');

beforeAll(async () => {
  // The checked-in park, offered before anything of the park loads: see `test/lazy/castleDoor.test.ts`.
  const BUILT_PARKS = '../../scripts/lib/builtParks.mts';
  const { builtParkFileOf } = (await import(/* @vite-ignore */ BUILT_PARKS)) as {
    builtParkFileOf: (root: string, seed: number, env: Readonly<Record<string, string | undefined>>) => unknown;
  };
  (globalThis as { __LGP_RESOLVE_PARK_FILE__?: (seed: number) => unknown }).__LGP_RESOLVE_PARK_FILE__ = (asked) =>
    builtParkFileOf(new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), asked, process.env);
  const HEADLESS_CANVAS = '../../scripts/headless-canvas.mjs';
  await import(/* @vite-ignore */ HEADLESS_CANVAS);
  await import('../../procgen/install.ts');
  const { buildHeadlessPark, quietly } = await import('../../scripts/park-harness.mts');
  const { saveFlags } = await import('../../src/state/flags.ts');
  const { InputSystem } = await import('../../src/core/input/InputSystem.ts');
  const { Player: PlayerClass } = await import('../../src/entities/Player.ts');
  const { groundNear } = await import('../../src/world/building/ground.ts');
  const { ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z } = await import('../../src/world/entrance/layout.ts');
  const { HOTEL_LOBBY_Z, HOTEL_ORIGIN_X } = await import('../../src/core/constants.ts');
  ({ spaceAt } = await import('../../src/world/spaces.ts'));
  saveFlags.markArrived();
  const park = quietly(() => buildHeadlessPark());
  world = park.world;
  input = new InputSystem();
  player = quietly(() => new PlayerClass(world.physics, park.camera, new Vector3(ENTRANCE_PLAYER_X, 0, ENTRANCE_PLAYER_Z)));
  park.scene.add(player.group);
  quietly(() => world.attachPlayer(player));
  inPark = new Vector3(ENTRANCE_PLAYER_X, groundNear(world.physics, ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z, 3), ENTRANCE_PLAYER_Z);
  lobby = new Vector3(HOTEL_ORIGIN_X, 0, HOTEL_LOBBY_Z);
  player.teleportTo(inPark.x, inPark.y, inPark.z, 0);
  // The park's own first frames, with her in it.
  for (let i = 0; i < 30; i += 1) step(null);
}, 180_000);

describe('the crowd with two players', () => {
  it('the park follows player one, the very object, with one player', () => {
    const garden = (world as unknown as { garden: { update(at: Vector3, scale: number): void } }).garden;
    const real = garden.update;
    const asked: Vector3[] = [];
    garden.update = function (at, scale) {
      asked.push(at);
      real.call(this, at, scale);
    };
    try {
      const context = step(null);
      expect(asked.length).toBe(1);
      expect(asked[0]).toBe(context.playerPosition);
      // Two in the park: still player one's.
      const both = step([inPark.clone().add(new Vector3(2, 0, 0))]);
      expect(asked[1]).toBe(both.playerPosition);
      // Player one in a room, another child in the park: hers.
      player.teleportTo(lobby.x, lobby.y, lobby.z, 0);
      const other = inPark.clone();
      step([other]);
      expect(asked.length).toBe(3);
      expect(asked[2]).toBe(other);
    } finally {
      garden.update = real;
      player.teleportTo(inPark.x, inPark.y, inPark.z, 0);
    }
  });

  it('player one alone in the hotel: the crowd is held still and the train stands (today, the control)', () => {
    player.teleportTo(lobby.x, lobby.y, lobby.z, 0);
    expect(spaceAt(player.position.x, player.position.z)).toBe('hotel.lobby');
    for (let i = 0; i < 5; i += 1) step(null);
    const children = gardenChildren();
    expect(children.length).toBeGreaterThan(10);
    const before = trainAt();
    for (let i = 0; i < 120; i += 1) step(null);
    const held = children.filter((child) => world.npcs.isHeldStill(child)).length;
    const onFeet = children.filter((child) => !child.isAirborne || child.scripted || child.flying).length;
    process.stderr.write(`crowdTwoPlayers control: ${held} of ${children.length} garden children held still (${onFeet} could be), train moved ${(trainAt() - before).toFixed(2)} m\n`);
    expect(held).toBeGreaterThanOrEqual(onFeet);
    expect(held).toBeGreaterThan(10);
    expect(trainAt()).toBe(before);
  });

  it('a second child in the park: the crowd lives and the train runs, and an empty room stays still', () => {
    player.teleportTo(lobby.x, lobby.y, lobby.z, 0);
    const other = inPark.clone();
    const before = trainAt();
    let moved = 0;
    const children = gardenChildren();
    const was = children.map((child) => child.position.clone());
    for (let i = 0; i < 600; i += 1) {
      step([other]);
      if (i === 0) expect(children.filter((child) => world.npcs.isHeldStill(child)).length).toBe(0);
    }
    moved = children.filter((child, i) => child.position.distanceTo(was[i]!) > 0.5).length;
    // Everybody the crowd holds still now is somewhere no child is.
    const heldSpaces = new Set(world.npcs.markedElsewhere.map((who) => spaceAt(who.position.x, who.position.z)));
    process.stderr.write(
      `crowdTwoPlayers: ${moved} of ${children.length} garden children walked over half a metre in 10 s, train moved ${(trainAt() - before).toFixed(2)} m, held still in: ${[...heldSpaces].join(', ') || 'nowhere (no resident is built headless: the empty-room clause asserts nothing)'}\n`,
    );
    expect(children.filter((child) => world.npcs.isHeldStill(child)).length).toBe(0);
    expect(moved).toBeGreaterThan(5);
    expect(trainAt()).toBeGreaterThan(before);
    expect(heldSpaces.has('garden')).toBe(false);
    expect(heldSpaces.has('hotel.lobby')).toBe(false);
  });
});
