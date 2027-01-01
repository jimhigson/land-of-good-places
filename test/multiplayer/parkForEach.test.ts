import { Vector3 } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { FrameContext, FramePlayer } from '../../src/core/types';
import type { NpcCharacter } from '../../src/entities/npc/NpcCharacter';
import type { WanderDriver } from '../../src/entities/npc/wanderDriver';
import type { Player } from '../../src/entities/Player';
import type { CharacterStore } from '../../src/state/store';
import type { InteractZone } from '../../src/world/interact';
import type { Actor, ActorParts } from '../../src/world/players';
import type { SpaceTransitionControls } from '../../src/world/SpaceManager';
import type { World } from '../../src/world/World';
import { shippedPlan } from '../shippedPlan';

/**
 * **The open park's reactions and small actions are for each child playing**
 * (`HANDOFF-mp-s2-park.md`): the real park in the snow, headless, with two
 * real `Player`s, player one by `World.attachPlayer` and a second by
 * `World.attachVisitor`, stepped in the game's order. Player one is the
 * control in every clause: what is done for the second child is not done to
 * her.
 *
 * **Seen red** (1 Jan 2027, the first park the game ships), each by taking
 * its clause out of the source: the messages are beside each test.
 */

const DT = 1 / 60;
const forward = new Vector3(0, 0, 1);

let world: World;
let one: Player;
let two: Player;
let second: Actor;
let hers: CharacterStore;
let mine: CharacterStore;
let inputOne: FrameContext['input'];
let inputTwo: FrameContext['input'];
let frame = 0;
let park: Awaited<ReturnType<typeof load>>;

async function load() {
  await shippedPlan();
  Object.assign(globalThis, { location: { pathname: '/', search: '?weather=snowy', hash: '' } });
  const harness = '../../scripts/park-harness.mts';
  const { buildHeadlessPark, quietly } = (await import(/* @vite-ignore */ harness)) as {
    buildHeadlessPark: () => { world: World };
    quietly: <T>(body: () => T) => T;
  };
  return {
    buildHeadlessPark,
    quietly,
    ...(await import('../../src/core/input/InputSystem')),
    ...(await import('../../src/entities/npc/namesPlaying')),
    ...(await import('../../src/core/IsoCamera')),
    ...(await import('../../src/entities/npc/wanderDriver')),
    ...(await import('../../src/entities/Player')),
    ...(await import('../../src/state/profile')),
    ...(await import('../../src/state/store')),
    ...(await import('../../src/state/secrets')),
    ...(await import('../../src/world/bareLawn')),
    ...(await import('../../src/world/interact')),
    ...(await import('../../src/world/interiors')),
    ...(await import('../../src/world/snowballs/Snowballs')),
    ...(await import('../../src/world/spaces')),
    ...(await import('../../src/world/terrain')),
    ...(await import('../../src/world/building/Building')),
    ...(await import('../../src/world/building/shops/axolotlPet')),
    ...(await import('../../src/art/models/pets')),
  };
}

beforeAll(async () => {
  park = await load();
  // The second child is called Eli, said before the park is made, as the game says it.
  park.alsoPlaying(['Eli']);
  inputOne = new park.InputSystem();
  inputTwo = new park.InputSystem();
  world = park.buildHeadlessPark().world;
  mine = park.gameStore;
  hers = park.guestProfile(2).store;
  one = park.quietly(() => new park.Player(world.physics, new park.IsoCamera(), new Vector3(0, 0, 0)));
  two = park.quietly(() => new park.Player(world.physics, new park.IsoCamera(), new Vector3(30, 0, 30), hers));
  world.attachPlayer(one);
  const doors: SpaceTransitionControls = { cancelWalk: () => {}, snapCamera: () => {}, iris: (midpoint) => midpoint() };
  world.attachVisitor(two, doors);
  second = world.players.of(two)!;
  // What a game puts round her: her own store and her own controls.
  world.players.seat(second, { store: hers, controls: inputTwo, walkTo: () => false } as unknown as ActorParts);
  for (const player of [one, two]) if (player.riding) player.letGo();
}, 180_000);

/** Runs the park, both children in it, until `each` says so or for this many seconds: whether it did. */
function step(seconds: number, each?: () => boolean): boolean {
  for (let t = 0; t < seconds; t += DT) {
    frame += 1;
    const players: FramePlayer[] = [
      { index: 0, position: one.position, controls: inputOne, space: park.spaceAt(one.position.x, one.position.z) },
      { index: 1, position: two.position, controls: inputTwo, space: park.spaceAt(two.position.x, two.position.z) },
    ];
    const now: FrameContext = { dt: DT, input: inputOne, playerPosition: one.position, cameraForward: forward, elapsed: frame * DT, frame, players };
    park.quietly(() => {
      one.update(now);
      two.update({ ...now, input: inputTwo, playerPosition: two.position });
      world.update(now);
    });
    world.physics.step(DT);
    if (each?.()) return true;
  }
  return false;
}

const { sin, cos, PI, hypot } = Math;

/** Somewhere on grass with nothing but grass for `room` metres round, at least `from` out and not within `apart` of `(ax, az)`. */
function lawn(room: number, from: number, ax = Infinity, az = Infinity, apart = 0): { x: number; z: number } {
  for (let r = from; r < 90; r += 2) {
    for (let a = 0; a < PI * 2; a += 3 / r) {
      const x = sin(a) * r;
      const z = cos(a) * r;
      if (hypot(x - ax, z - az) < apart) continue;
      let good = park.grassAt(x, z);
      for (let i = 1; good && i <= 12; i += 1) good = park.grassAt(x + sin(i * 2.4) * room * (i / 12), z + cos(i * 2.4) * room * (i / 12));
      if (good) return { x, z };
    }
  }
  throw new Error('no lawn like that in this park');
}

/** The two of them on open snowy grass, far apart: player one first. */
function apart(): void {
  const a = lawn(4, 14);
  one.teleport(a.x, a.z, 0);
  const b = lawn(4, 14, a.x, a.z, 45);
  two.teleport(b.x, b.z, 0);
  expect(one.position.distanceTo(two.position)).toBeGreaterThan(40);
}

const free = (child: NpcCharacter): boolean =>
  child.driver instanceof park.WanderDriver && child.onOwnFeet && !(child.driver as WanderDriver).occupied && park.spaceAt(child.position.x, child.position.z) === park.SPACE_GARDEN;

const owns = (store: CharacterStore, id: string): boolean => store.get().inventory.some((item) => item.id === id);

describe('the crowd, for each child playing', () => {
  it('the park\'s own Eli is not in a park where the second child is called Eli', () => {
    // Seen red with the crowd leaving out player one's name only: "expected [ 'Eli' ] to deeply equal []".
    const names = world.npcs.children.map((child) => child.name);
    expect(names.filter((name) => name === 'Eli')).toEqual([]);
    // The others with a name of their own are still there.
    expect(names).toContain('Ethan');
    expect(names).toContain('Rumi');
  });

  it('the crowd steps aside from the second child, as from player one', () => {
    // Seen red with `stepAside` asking player one alone: `expect(from).toEqual([one, two])` fails: player one alone was asked.
    // A child put down inside her personal space is put outside it again by her own body before the
    // crowd is next asked, so what is asked is who the crowd steps aside from, each frame.
    apart();
    const crowd = world.npcs as unknown as { asideFrom(player: Player): void };
    const real = crowd.asideFrom;
    const from: Player[] = [];
    crowd.asideFrom = function (player) {
      from.push(player);
      real.call(this, player);
    };
    try {
      step(DT);
    } finally {
      crowd.asideFrom = real;
    }
    expect(from).toEqual([one, two]);
    expect(world.npcs.children.filter(free).length, 'there is a crowd to step aside').toBeGreaterThan(2);
  });

  it('a child of the crowd notices whichever of them is nearest her', () => {
    // Seen red with `noticedBy` answering player one always: "expected Vector3{ x: 8.14… } to be Vector3{ x: -7.40… }" (player one's feet, not hers).
    const noticedBy = (at: Vector3): { position: Vector3; stationaryFor: number } =>
      (world.npcs as unknown as { noticedBy(at: Vector3): { position: Vector3; stationaryFor: number } }).noticedBy(at);
    step(1);
    expect(noticedBy(two.position.clone().add(new Vector3(1, 0, 0))).position).toBe(two.position);
    expect(noticedBy(one.position.clone().add(new Vector3(1, 0, 0))).position.equals(one.position), 'and player one, beside her').toBe(true);
    // And how long she has stood still is her own: she has stood a second, and then walks.
    expect(noticedBy(two.position).stationaryFor).toBeGreaterThan(0.5);
    two.teleport(two.position.x + 1, two.position.z, 0);
    step(DT);
    expect(noticedBy(two.position).stationaryFor).toBe(0);
    expect(noticedBy(one.position).stationaryFor).toBeGreaterThan(0.5);
  });
});

describe('the fountain, for each child playing', () => {
  it('the second child wades, at the fountain\'s pace and beaming, while player one on the lawn does not', () => {
    // Seen red with `wade` for player one alone: "she wades: expected 1 to be less than 1".
    apart();
    const { centre } = world.fountain;
    two.teleportTo(centre.x + 1.2, world.fountain.waterLevel, centre.z, 0);
    step(0.2);
    expect(hypot(two.position.x - centre.x, two.position.z - centre.z), 'she is in the water').toBeLessThan(3);
    expect(two.speedMultiplier, 'she wades').toBeLessThan(1);
    expect(two.waterHappy).toBe(true);
    expect(one.speedMultiplier).toBe(1);
    expect(one.waterHappy).toBe(false);
    // And out again, she walks as she did.
    apart();
    step(0.2);
    expect(two.speedMultiplier).toBe(1);
    expect(two.waterHappy).toBe(false);
  });
});

describe('snowballs, for each child playing', () => {
  const offeredTo = (by: Actor | undefined): string[] =>
    (by ? park.zonesFor(world.interactZones(by), by, []) : world.interactZones()).filter((zone) => zone.id.startsWith('snow:')).map((zone) => zone.id);

  it('the second child is offered the snow at her feet, picks it up into her own hand and throws it', () => {
    // Seen red with `Snowballs.interactZones` gone from `parkZones`: "expected [] to deeply equal [ 'snow:pick-up' ]".
    apart();
    step(0.5);
    expect(park.onSnowyGrass(two.position), 'she is on snowy grass').toBe(true);
    expect(offeredTo(second)).toEqual(['snow:pick-up']);
    // Player one's own is the game's (`SnowPrompt`): the park's list has none for her, so she is never offered two.
    expect(offeredTo(undefined)).toEqual([]);
    const zone = park.zonesFor(world.interactZones(second), second, []).find((each) => each.id === 'snow:pick-up')!;
    expect(zone.everyone).toBe(true);
    zone.actions!(second)[0]!.run(second);
    expect(two.snowArm.taken, 'her arm has it').toBe(true);
    expect(one.snowArm.taken, 'player one\'s has not').toBe(false);
    expect(step(2, () => world.snowballs.mayThrowFor(second))).toBe(true);
    expect(world.snowballs.mayThrow, 'player one has nothing to throw').toBe(false);
    expect(offeredTo(second)).toEqual(['snow:throw']);
    park.zonesFor(world.interactZones(second), second, []).find((each) => each.id === 'snow:throw')!.actions!(second)[0]!.run(second);
    expect(step(1.5, () => world.snowballs.inTheAir > 0), 'one is in the air').toBe(true);
    expect(two.snowArm.ball).toBe(false);
  });

  it('the secret is hers who hit a child with one', () => {
    // Seen red with `discoverSecret(SNOWBALL_SECRET)` into player one's store: "hers: expected undefined to be true".
    const child = world.npcs.children.filter(free)[0]!;
    const snow = world.snowballs as unknown as { landOn(hit: unknown, at: Vector3, way: Vector3, by: unknown): void; hers: unknown[]; whose(feet: unknown): unknown };
    snow.landOn(snow.whose(child.position), child.position.clone(), new Vector3(1, 0, 0), snow.hers[1]);
    expect(hers.get().collection[park.SNOWBALL_SECRET]?.discovered, 'hers').toBe(true);
    expect(mine.get().collection[park.SNOWBALL_SECRET]?.discovered ?? false, 'not player one\'s').toBe(false);
  });
});

describe('pets asked to join, for each child playing', () => {
  it('a wild pet asked by the second child joins her own things, and is gone from the roof for both', () => {
    // Seen red with `WildPets.ask` inviting into player one's store: "hers: expected +0 to be 1".
    const wild = world.building.wildPets;
    const at = wild.bringOut('bunny', 0, 0);
    expect(at, 'a bunny is out on the roof').not.toBeNull();
    const zones = wild.interactZones(second);
    const zone = zones.find((each) => each.label.toLowerCase().includes('bunny')) ?? zones[0]!;
    expect(zone.everyone).toBe(true);
    const before = { hers: hers.get().inventory.length, mine: mine.get().inventory.length };
    zone.actions!(second)[0]!.run(second);
    expect(hers.get().inventory.length, 'hers').toBe(before.hers + 1);
    expect(mine.get().inventory.length, 'not player one\'s').toBe(before.mine);
    expect(hers.arriving, 'and it has arrived: nothing is left waiting for a scene').toBeNull();
    expect(wild.interactZones(second).some((each) => each.id === zone.id)).toBe(false);
    expect(wild.interactZones().some((each) => each.id === zone.id)).toBe(false);
  });

  it('the arcade\'s wild pet is offered to the child who is in the arcade herself, wherever player one is', () => {
    // Seen red with the park's list asking whether player one is in the arcade: "she is in it: expected false to be true".
    const marker = { id: 'wildPet:marker', everyone: true } as unknown as InteractZone;
    const theirs = vi.spyOn(world.arcadeWildlife, 'interactZones').mockReturnValue([marker]);
    const inside = vi.spyOn(world.arcade, 'isInside');
    try {
      expect(world.arcade.playerIsInside, 'player one is not in the arcade').toBe(false);
      inside.mockImplementation((player) => player === two);
      expect(world.interactZones(second).includes(marker), 'she is in it').toBe(true);
      expect(world.interactZones().includes(marker), 'player one is not').toBe(false);
      inside.mockReturnValue(false);
      expect(world.interactZones(second).includes(marker), 'nor is she now').toBe(false);
    } finally {
      theirs.mockRestore();
      inside.mockRestore();
    }
  });

  it('the axolotl is asked by the second child into her own things, and is still there for player one', async () => {
    // Seen red with `FountainAxolotlHome.ask` asking for player one whoever pressed: "hers: expected false to be true".
    await Promise.all([park.FOUNTAIN_AXOLOTL.load(), park.AXOLOTL_PET_BODY.load()]);
    const { centre } = world.fountain;
    apart();
    two.teleport(centre.x + 7, centre.z, 0);
    const home = world.fountainAxolotl;
    expect(step(3, () => home.out !== null), 'it is in the water for whichever child is near').toBe(true);
    const zone = home.interactZones(second)[0]!;
    expect(zone.everyone).toBe(true);
    zone.actions!(second)[0]!.run(second);
    expect(owns(hers, park.AXOLOTL_PET.id), 'hers').toBe(true);
    expect(owns(mine, park.AXOLOTL_PET.id), 'not player one\'s').toBe(false);
    // She is not offered another; player one, who has none, is, once it is back in the water.
    step(1);
    expect(home.interactZones(second)).toEqual([]);
    one.teleport(centre.x - 7, centre.z, 0);
    expect(step(6, () => home.out?.free === true && home.interactZones(world.players.first).length === 1), 'another is there for player one').toBe(true);
  });

  it('player one, who has hers, is not offered the one that is in the water for the second child', () => {
    // Seen red with the guard for a named child only (`by && ownsAxolotl(by.store.get())`): "player one's own list: expected [ {…} ] to deeply equal []".
    const home = world.fountainAxolotl;
    const { centre } = world.fountain;
    // The other way round from the test before: player one has hers, the second child none.
    const mineNow = mine.get();
    const hersNow = hers.get();
    const axolotl = hersNow.inventory.find((item) => item.id === park.AXOLOTL_PET.id)!;
    const spies = [
      vi.spyOn(mine, 'get').mockReturnValue({ ...mineNow, inventory: [...mineNow.inventory, axolotl] }),
      vi.spyOn(hers, 'get').mockReturnValue({ ...hersNow, inventory: hersNow.inventory.filter((item) => item !== axolotl) }),
    ];
    try {
      one.teleport(centre.x - 7, centre.z, 0);
      two.teleport(centre.x + 7, centre.z, 0);
      expect(step(6, () => home.out?.free === true), 'one is in the water').toBe(true);
      expect(home.interactZones(second), 'the second child is offered it').toHaveLength(1);
      // Player one's zones are asked for with nobody named (`World.interactZones()`), and as the first of the list.
      expect(home.interactZones(), 'player one\'s own list').toEqual([]);
      expect(home.interactZones(world.players.first), 'player one, named').toEqual([]);
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});

describe('the rest of the park, for each child playing', () => {
  it('the second child holds an umbrella in the rain, after the crowd, and player one\'s is still the first', () => {
    // Seen red with `WeatherShow.attachPlayers` gone: "expected -1 to be greater than 0".
    const holders = (world.weatherShow as unknown as { holders: { body: unknown }[] }).holders;
    expect(holders[0]!.body).toBe(one);
    expect(holders.findIndex((holder) => holder.body === two)).toBeGreaterThan(0);
  });

  it('while the fireworks\' audience has the umbrellas, the second child out in the rain still has hers', () => {
    // Seen red with `shelter` handing the umbrellas the audience and player one alone: "she is among those with one: expected false to be true".
    apart();
    step(0.2);
    const show = world.weatherShow as unknown as {
      holders: { body: unknown; up: number }[];
      out: boolean;
      seated: unknown[];
      shelter(watching: readonly unknown[], dt: number): void;
      umbrellas: { update(holders: readonly { body: unknown }[]): void };
    };
    const hers = show.holders.find((holder) => holder.body === two)!;
    let given: readonly { body: unknown }[] = [];
    const update = vi.spyOn(show.umbrellas, 'update').mockImplementation((holders) => void (given = holders));
    const was = show.out;
    try {
      show.out = true;
      hers.up = 0;
      for (let i = 0; i < 30; i += 1) show.shelter([], DT);
      expect(given[0]!.body, 'player one is still the first: hers is the rainbow one').toBe(one);
      expect(given.some((holder) => holder.body === two), 'she is among those with one').toBe(true);
      expect(hers.up, 'and it is going up').toBeGreaterThan(0);
    } finally {
      show.out = was;
      show.seated.length = 0;
      update.mockRestore();
    }
  });

  it('the ball pit\'s secret is hers who kicked the last ball out', () => {
    // Seen red with `onEmptied` keeping it for player one: "hers: expected undefined to be true".
    const pit = (world.building as unknown as { ballPit: { onEmptied: ((by: Actor | null) => void) | null } }).ballPit;
    pit.onEmptied!(second);
    expect(hers.get().collection[park.BALL_PIT_SECRET]?.discovered, 'hers').toBe(true);
    expect(mine.get().collection[park.BALL_PIT_SECRET]?.discovered ?? false, 'not player one\'s').toBe(false);
    // Nobody named: player one's, as a check calls it.
    pit.onEmptied!(null);
    expect(mine.get().collection[park.BALL_PIT_SECRET]?.discovered).toBe(true);
  });
});
