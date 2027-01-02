import { Vector3 } from 'three';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/core/types';
import type { NpcCharacter } from '../../src/entities/npc/NpcCharacter';
import type { WanderDriver } from '../../src/entities/npc/wanderDriver';
import type { Player } from '../../src/entities/Player';
import type { InteractZone } from '../../src/world/interact';
import type { Selection } from '../../src/world/Selection';
import type { SnowPrompt } from '../../src/world/SnowPrompt';
import type { World } from '../../src/world/World';
import { shippedPlan } from '../shippedPlan';

/**
 * **Snowballs**, in the real park in the snow, with the real crowd, physics,
 * `Player` and `Selection`, stepped in `Game`'s order.
 */

const DT = 1 / 60;
const forward = new Vector3(0, 0, 1);

let world: World;
let player: Player;
let prompt: SnowPrompt;
let selection: Selection;
let context: Omit<FrameContext, 'elapsed' | 'frame'>;
let things: InteractZone[] = [];
let frame = 0;
/** What is asked of the park, imported once its plan is in. */
let park: Awaited<ReturnType<typeof load>>;

async function load() {
  await shippedPlan();
  Object.assign(globalThis, { location: { pathname: '/', search: '?weather=snowy', hash: '' } });
  // Through a variable, so the test project's typecheck does not follow it (`node-env.d.ts`).
  const harness = '../../scripts/park-harness.mts';
  const { buildHeadlessPark, quietly } = (await import(/* @vite-ignore */ harness)) as {
    buildHeadlessPark: () => { world: World };
    quietly: <T>(body: () => T) => T;
  };
  return {
    buildHeadlessPark,
    quietly,
    ...(await import('../../src/core/constants')),
    ...(await import('../../src/core/input/InputSystem')),
    ...(await import('../../src/core/IsoCamera')),
    ...(await import('../../src/entities/npc/activities/snowballFight')),
    ...(await import('../../src/entities/npc/crowdBody')),
    ...(await import('../../src/entities/npc/wanderDriver')),
    ...(await import('../../src/entities/Player')),
    ...(await import('../../src/state')),
    ...(await import('../../src/state/secrets')),
    ...(await import('../../src/world/bareLawn')),
    ...(await import('../../src/world/interact')),
    ...(await import('../../src/world/lyingSnow')),
    ...(await import('../../src/world/Selection')),
    ...(await import('../../src/world/snowballs/Snowballs')),
    ...(await import('../../src/world/SnowPrompt')),
    ...(await import('../../src/world/spaces')),
  };
}

beforeAll(async () => {
  park = await load();
  const camera = new park.IsoCamera();
  context = { dt: DT, input: new park.InputSystem(), playerPosition: forward, cameraForward: forward };
  world = park.buildHeadlessPark().world;
  player = park.quietly(() => new park.Player(world.physics, camera, new Vector3(0, 0, 0)));
  world.attachPlayer(player);
  // Off the cat bus.
  if (player.riding) player.letGo();
  prompt = new park.SnowPrompt(player, world.snowballs);
  selection = new park.Selection(player, camera, { dataset: {} } as unknown as HTMLCanvasElement, {
    zones: () => [...things, ...prompt.zones()],
    blocked: () => false,
    walkTo: () => undefined,
    walking: () => false,
    flash: () => undefined,
  });
});

/** Runs the park until `each` says so, or for this many seconds: whether it did. */
function step(seconds: number, each?: () => boolean): boolean {
  for (let t = 0; t < seconds; t += DT) {
    frame += 1;
    const now: FrameContext = { ...context, playerPosition: player.position, elapsed: frame * DT, frame };
    park.quietly(() => {
      player.update(now);
      world.update(now);
      selection.update(now);
    });
    world.physics.step(DT);
    if (each?.()) return true;
  }
  return false;
}

const { sin, cos, PI, hypot } = Math;
const free = (child: NpcCharacter): boolean =>
  child.driver instanceof park.WanderDriver && child.onOwnFeet && !(child.driver as WanderDriver).occupied && park.spaceAt(child.position.x, child.position.z) === park.SPACE_GARDEN;
const fighters = (): NpcCharacter[] => world.npcs.children.filter((child) => world.snowballs.whose(child.position)?.fighting);
const offered = (): string[] => prompt.zones().flatMap((zone) => zone.actions?.().map((action) => action.label) ?? []);

/** Stands her on grass with nothing but grass for `room` metres round, or on a path. */
function stand(room: number, onPath = false): void {
  for (let r = 14; r < 80; r += 2) {
    for (let a = 0; a < PI * 2; a += 3 / r) {
      const x = sin(a) * r;
      const z = cos(a) * r;
      let good = park.grassAt(x, z) !== onPath;
      for (let i = 1; good && i <= 12; i += 1) good = park.grassAt(x + sin(i * 2.4) * room * (i / 12), z + cos(i * 2.4) * room * (i / 12)) !== onPath;
      // And nothing stands there for a ball to hit: no bush, lamp or wall.
      for (let i = 0; good && i < 60; i += 1) good = world.physics.groundClear(x + sin(i * 2.4) * room * Math.sqrt(i / 60), z + cos(i * 2.4) * room * Math.sqrt(i / 60), 0.3, 1);
      if (!good) continue;
      player.teleport(x, z, 0);
      if (hypot(player.position.x - x, player.position.z - z) < 0.05 && park.feetOnGround(player.position)) return;
    }
  }
  throw new Error('nowhere like that in this park');
}

/** Puts children who are doing nothing else round her: the first straight ahead. */
function gather(count: number, out = 5): NpcCharacter[] {
  // Who is on a bench or a ride just now is up to them: waited for, not counted on.
  step(180, () => world.npcs.children.filter(free).length >= count);
  const near = world.npcs.children.filter(free).slice(0, count);
  expect(near).toHaveLength(count);
  putRound(near, out);
  return near;
}
function putRound(near: readonly NpcCharacter[], out = 5): void {
  near.forEach((child, i) => {
    const round = player.facing + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * PI) / 6;
    child.setDown(player.position.x + sin(round) * out, player.position.y, player.position.z + cos(round) * out);
  });
}

/** Everybody near her but these, sent off behind her: nobody else is in the way of what she throws. */
function clearOthers(but: readonly NpcCharacter[] = []): void {
  for (const child of world.npcs.children) {
    if (but.includes(child) || !child.onOwnFeet || child.position.distanceTo(player.position) > 20) continue;
    child.setDown(player.position.x - sin(player.facing) * 14, player.position.y, player.position.z - cos(player.facing) * 14);
  }
}

/** Picks one up and throws it, `at` kept round her until it leaves her hand: left to themselves they wander out of its way. */
function throwOne(at: readonly NpcCharacter[] = []): void {
  world.snowballs.scoop();
  expect(step(2, () => world.snowballs.mayThrow)).toBe(true);
  if (at.length > 0) clearOthers(at);
  putRound(at, 3);
  world.snowballs.throwIt();
  expect(
    step(1, () => {
      if (player.snowArm.ball) putRound(at, 3);
      return !player.snowArm.ball;
    }),
  ).toBe(true);
}

/** Nobody left fighting, and nothing in her hand. */
beforeEach(() => {
  things = [];
  player.snowArm.letGo();
  step(park.DIES_DOWN + 6, () => fighters().length === 0 && !world.snowballs.on);
  stand(6);
  step(0.2);
});

describe('picking up snow', () => {
  it('is offered on snowy grass', () => {
    expect(offered()).toEqual(['Pick up snow']);
  });

  it('is not offered on a path', () => {
    stand(0.5, true);
    expect(offered()).toEqual([]);
  });

  it('is not offered with no snow about, and is with it only falling', () => {
    park.lyingSnow.value = park.fallingSnow.value = 0.1;
    expect(offered()).toEqual([]);
    park.fallingSnow.value = 1;
    expect(offered()).toEqual(['Pick up snow']);
  });

  it('is not offered indoors', () => {
    const { x, z } = player.position;
    player.position.set(park.HOTEL_ORIGIN_X, player.position.y, park.HOTEL_ROOM_Z[0]![1]);
    expect(park.spaceAt(player.position.x, player.position.z)).not.toBe(park.SPACE_GARDEN);
    expect(offered()).toEqual([]);
    player.teleport(x, z, 0);
  });

  it('is not offered while she eats, or rides', () => {
    const { eating } = player;
    Object.defineProperty(eating, 'active', { value: true, configurable: true });
    expect(offered()).toEqual([]);
    Reflect.deleteProperty(eating, 'active');
    expect(offered()).toEqual(['Pick up snow']);
    player.beginRide({ letGo: () => undefined } as never);
    expect(offered()).toEqual([]);
    player.letGo();
  });

  it('gives way to anything else she can do, and comes when there is nothing', () => {
    const { x, y, z } = player.position;
    things = [{ id: 'other', label: 'Other', x, y, z, pickRadius: 1, standX: x + 0.8, standZ: z, actions: () => park.pressAction('Other', () => undefined) }];
    step(park.LOW_PRIORITY_WAIT + 1);
    expect(selection.selected?.id).toBe('other');
    things = [];
    step(park.LOW_PRIORITY_WAIT + 1);
    expect(selection.selected?.id).toBe('snow:pick-up');
  });

  it('puts one in her hand, which is then to throw, under anything else there is', () => {
    world.snowballs.scoop();
    expect(offered()).toEqual([]);
    step(1);
    expect(offered()).toEqual(['Throw']);
    expect(selection.selected?.id).toBe('snow:throw');
    const { x, y, z } = player.position;
    things = [{ id: 'other', label: 'Other', x, y, z, pickRadius: 1, standX: x + 0.8, standZ: z, actions: () => park.pressAction('Other', () => undefined) }];
    step(0.5);
    expect(selection.selected?.id).toBe('other');
    // Walking off with it, or a ride, or a flower.
    player.pickFlower();
    expect(player.snowArm.ball).toBe(false);
  });
});

describe('throwing it', () => {
  it('hits a child in front of her, who throws one back', () => {
    const [child] = gather(1);
    throwOne([child!]);
    const them = world.snowballs.whose(child!.position)!;
    expect(step(2, () => them.hitBy !== null)).toBe(true);
    expect(them.hitBy).toBe(world.snowballs.player);
    step(DT);
    expect(them.fighting).toBe(true);
    expect(step(8, () => them.arm.ball)).toBe(true);
    expect(step(4, () => !them.arm.ball)).toBe(true);
    expect(world.snowballs.inTheAir).toBeGreaterThan(0);
  });

  it('others join in, no more than may, and it ends when she stops', () => {
    const near = gather(park.MAX_IN_SNOWBALL_FIGHT + 3);
    throwOne(near);
    let most = 0;
    let air = 0;
    step(park.DIES_DOWN - 2, () => {
      most = Math.max(most, fighters().length);
      air = Math.max(air, world.snowballs.inTheAir);
      return false;
    });
    expect(near.length).toBeGreaterThan(park.MAX_IN_SNOWBALL_FIGHT);
    expect(most).toBe(park.MAX_IN_SNOWBALL_FIGHT);
    expect(air).toBeGreaterThan(0);
    expect(air).toBeLessThanOrEqual(park.MOST_IN_THE_AIR);
    expect(step(8, () => fighters().length === 0)).toBe(true);
    expect(near.every((child) => !world.snowballs.whose(child.position)?.arm.taken)).toBe(true);
  });

  it('stands children round her for `/snowballs`, who wait until she hits one', () => {
    expect(world.snowballs.requestStand([])).toBe(true);
    step(8);
    expect(fighters().length).toBeGreaterThanOrEqual(4);
    expect(world.snowballs.inTheAir).toBe(0);
    for (const child of fighters()) {
      expect(child.position.distanceTo(player.position)).toBeLessThan(8);
      expect(park.onSnowyGrass(child.position)).toBe(true);
    }
    const near = fighters();
    throwOne();
    expect(step(2, () => near.some((child) => world.snowballs.whose(child.position)?.hitBy === world.snowballs.player))).toBe(true);
    expect(step(8, () => world.snowballs.inTheAir > 0)).toBe(true);
  });

  it('has a child hit off the snow go to some and throw from there', () => {
    // Room for the child to walk on a little while the ball is on its way.
    stand(3.2, true);
    let [child] = gather(1);
    player.snowArm.scoop();
    step(1);
    // One who has set off for a ride in that second only laughs and walks on.
    if (!free(child!)) [child] = gather(1);
    // Just before the throw: a second is long enough to wander out of its way.
    child!.setDown(player.position.x + sin(player.facing) * 1.6, player.position.y, player.position.z + cos(player.facing) * 1.6);
    const them = world.snowballs.whose(child!.position)!;
    world.snowballs.throwIt();
    expect(step(2, () => them.hitBy !== null)).toBe(true);
    expect(park.onSnowyGrass(child!.position)).toBe(false);
    expect(step(15, () => them.arm.ball)).toBe(true);
    expect(park.onSnowyGrass(child!.position)).toBe(true);
  });

  it('hits her too, when the child she hit throws one back straight, and takes nothing away from her', () => {
    const hits = world.snowballs.hitsOnHer;
    // One who has set off for a ride by the time it lands only laughs and walks on: then another.
    let [child] = gather(1);
    for (let i = 0; i < 4; i += 1) {
      throwOne([child!]);
      if (step(1, () => fighters().includes(child!))) break;
      [child] = gather(1);
    }
    const facing = player.facing;
    const { x, z } = player.position;
    expect(world.snowballs.hitsOnHer).toBe(hits);
    const them = world.snowballs.whose(child!.position)!;
    expect(step(8, () => them.arm.ball)).toBe(true);
    // Left to herself she misses more often than not: thrown straight, and with nobody between them, it is not left to chance.
    clearOthers([child!]);
    putRound([child!], 3);
    expect(step(2, () => world.snowballs.throwAt(them, world.snowballs.player!, 0))).toBe(true);
    expect(step(2, () => world.snowballs.hitsOnHer > hits)).toBe(true);
    step(0.6);
    expect(player.riding).toBe(false);
    expect(hypot(player.position.x - x, player.position.z - z)).toBeLessThan(0.3);
    expect(player.facing).toBeCloseTo(facing);
    expect(offered()).toEqual(['Pick up snow']);
  });
});

describe('its secret', () => {
  const found = (): boolean => park.gameStore.get().collection[park.SNOWBALL_SECRET]?.discovered === true;
  const forget = (): void => {
    step(2.5);
    Reflect.deleteProperty(park.gameStore.get().collection, park.SNOWBALL_SECRET);
    expect(found()).toBe(false);
  };

  it('is not hers for a miss', () => {
    forget();
    clearOthers();
    throwOne();
    expect(step(4, () => world.snowballs.inTheAir === 0)).toBe(true);
    expect(fighters()).toEqual([]);
    step(2.5);
    expect(found()).toBe(false);
  });

  it('is not hers for hitting a pet', () => {
    forget();
    // Nobody else ahead, whom she would throw at instead.
    clearOthers();
    // A pet's own kind of body, stood where she throws.
    const pet = new park.CrowdBody(world.physics, { radius: 0.35, height: 2 }, 'pet');
    pet.hold(player.position.x + sin(player.facing) * 1.2, player.position.y, player.position.z + cos(player.facing) * 1.2);
    world.physics.step(DT);
    throwOne();
    step(0.3);
    expect(world.snowballs.inTheAir).toBe(0);
    step(2.5);
    expect(found()).toBe(false);
    pet.dispose();
  });

  it('is not hers when one child hits another', () => {
    forget();
    const near = gather(2);
    const [one, two] = near.map((child) => world.snowballs.whose(child.position)!);
    one!.arm.scoop();
    step(1);
    // Where they were, before the throw: a second is long enough to wander.
    putRound(near);
    expect(world.snowballs.throwAt(one!, two!, 0)).toBe(true);
    expect(step(3, () => two!.hitBy === one)).toBe(true);
    step(2.5);
    expect(found()).toBe(false);
  });

  it('is hers when she hits a child, at once, with the fight still on', () => {
    forget();
    const [child] = gather(1);
    throwOne([child!]);
    expect(step(2, () => world.snowballs.whose(child!.position)!.hitBy !== null)).toBe(true);
    step(0.1);
    expect(found()).toBe(true);
    expect(world.snowballs.on).toBe(true);
  });
});
