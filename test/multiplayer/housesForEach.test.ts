import { beforeAll, describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/core/types';
import type { Player } from '../../src/entities/Player';
import type { CharacterStore } from '../../src/state/store';
import type { InteractZone, ZoneAction } from '../../src/world/interact';
import type { Actor, ActorParts } from '../../src/world/players';
import type { SpaceTransitionControls } from '../../src/world/SpaceManager';
import type { World } from '../../src/world/World';

/**
 * **Inside the five houses, what is done is done for the child who asked**
 * (`HANDOFF-mp-s2-houses.md`): the Penguin House, the planetarium, the
 * arcade, the Reptile House and the library.
 *
 * The real park, headless (`scripts/park-harness.mts`), with two real
 * `Player`s, as `actionsForEach.test.ts` builds it. A second child is put
 * down in each room (its own `adopt` takes her for inside); player one is the
 * control, left outside or doing something else.
 *
 * **Seen red** (1 Jan 2027, park 5), each by taking its clause out: the
 * messages are beside each test.
 */

let world: World;
let one: Player;
let two: Player;
let first: Actor;
let second: Actor;
let hers: CharacterStore;
let mine: CharacterStore;
let zonesFor: typeof import('../../src/world/interact').zonesFor;
let elapsed = 0;
/** What her own controls say this frame: a test presses her buttons here. */
const herButtons = { jump: false, cancel: false, moveX: 0, moveY: 0 };

const herControls = {
  get moveX() {
    return herButtons.moveX;
  },
  get moveY() {
    return herButtons.moveY;
  },
  get moveAmount() {
    return Math.hypot(herButtons.moveX, herButtons.moveY);
  },
  manualMoveActive: false,
  peekX: 0,
  peekY: 0,
  anyPress: false,
  justPressed: (action: string) => (action === 'jump' && herButtons.jump) || (action === 'cancel' && herButtons.cancel),
};

function context(dt = 1 / 60): FrameContext {
  elapsed += dt;
  return {
    dt,
    elapsed,
    frame: Math.round(elapsed * 60),
    playerPosition: one.position,
    input: { manualMoveActive: false, moveAmount: 0, moveX: 0, moveY: 0, justPressed: () => false, peekX: 0, peekY: 0, anyPress: false },
  } as unknown as FrameContext;
}

/** The zone `id` as `by` is offered it (a second child only what is every child's), or undefined. */
function zoneOf(id: string, by: Actor): InteractZone | undefined {
  return zonesFor(world.interactZones(by), by, []).find((zone) => zone.id === id);
}

function actionsOf(id: string, by: Actor): readonly ZoneAction[] {
  return zoneOf(id, by)?.actions?.(by) ?? [];
}

/** Presses the first chip of zone `id` for `by`; false if she is offered none that can be pressed. */
function press(id: string, by: Actor): boolean {
  const [action] = actionsOf(id, by);
  if (!action || action.taken) return false;
  action.run(by);
  return true;
}

/** Puts `player` down at a room's own spot, as a put-down beside the other child does. */
function putIn(player: Player, x: number, y: number, z: number): void {
  if (player.riding) player.letGo();
  player.teleportTo(x, y, z, 0);
  player.previousPosition.copy(player.position);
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
  mine = (await import('../../src/state/store')).gameStore;
  zonesFor = (await import('../../src/world/interact')).zonesFor;
  const { terrainHeight } = await import('../../src/world/terrain');

  world = buildHeadlessPark().world;
  one = new PlayerClass(world.physics, new IsoCamera(), new Vector3(0, 0, 0));
  hers = guestProfile(2).store;
  two = new PlayerClass(world.physics, new IsoCamera(), new Vector3(30, 0, 30), hers);
  world.attachPlayer(one);
  const doors: SpaceTransitionControls = { cancelWalk: () => {}, snapCamera: () => {}, iris: (midpoint) => midpoint() };
  world.attachVisitor(two, doors);
  first = world.players.first;
  second = world.players.of(two)!;
  // What a game puts round her: here, her own store and her own controls.
  world.players.seat(second, { store: hers, controls: herControls, walkTo: () => false } as unknown as ActorParts);
  for (const [player, x, z] of [[one, 3, 4], [two, 30, 30]] as const) {
    if (player.riding) player.endRide({ x, y: terrainHeight(x, z), z });
    player.teleportTo(x, terrainHeight(x, z), z, 0);
  }
}, 120_000);

describe('the Penguin House, for either child', () => {
  let layout: typeof import('../../src/world/penguinHouse/layout');
  const frames = (count: number): void => {
    for (let i = 0; i < count; i += 1) world.penguinHouse.update(context());
  };

  beforeAll(async () => {
    layout = await import('../../src/world/penguinHouse/layout');
    await world.penguinHouse.furnish();
    const { PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, PENGUIN_FLOOR_Y, PENGUIN_ARRIVAL } = layout;
    putIn(two, PENGUIN_ORIGIN_X + PENGUIN_ARRIVAL.x, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z + PENGUIN_ARRIVAL.z);
    frames(2);
  }, 60_000);

  it('a second child alone in the hall is offered its chairs and its suit, and player one outside is not', () => {
    // Seen red with `interactZones` asking `playerIsInside`: "expected false to be true".
    expect(world.penguinHouse.isInside(two), 'control: she is in the hall').toBe(true);
    expect(world.penguinHouse.playerIsInside, 'control: player one is not').toBe(false);
    expect(zoneOf('penguins:chair-0', second) !== undefined).toBe(true);
    expect(zoneOf('penguins:suit', second) !== undefined).toBe(true);
    expect(world.interactZones().some((zone) => zone.id === 'penguins:chair-0'), 'player one, outside, is offered nothing of the hall').toBe(false);
  });

  it('the ice is slippery under her and not under player one in the park', () => {
    const { PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, PENGUIN_FLOOR_Y, KEEPER_SPOT } = layout;
    putIn(two, PENGUIN_ORIGIN_X + KEEPER_SPOT.x, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z + KEEPER_SPOT.z);
    one.grip = 1;
    frames(3);
    // Seen red with the hall's frame run for player one alone: "expected 1 to be less than 1".
    expect(two.grip).toBeLessThan(1);
    expect(one.grip).toBe(1);
  });

  it('she sits on an ice chair, which is then taken for player one, and her own hop button gets her up', () => {
    expect(press('penguins:chair-0', second)).toBe(true);
    expect(two.riding, 'she is sat down').toBe(true);
    expect(one.riding, 'player one is not').toBe(false);
    // Player one comes in and stands at the same chair.
    world.penguinHouse.requestEnter();
    frames(2);
    expect(world.penguinHouse.playerIsInside, 'control: player one is in the hall now').toBe(true);
    // Seen red without `chairTaken`: "expected undefined to be true".
    expect(actionsOf('penguins:chair-0', first)[0]?.taken, 'her chair is taken').toBe(true);
    expect(press('penguins:chair-1', first), 'the next one is free').toBe(true);
    expect(one.riding).toBe(true);
    // Her hop, not player one's: only she gets up.
    herButtons.jump = true;
    frames(1);
    herButtons.jump = false;
    // Seen red reading the frame's (player one's) input: "expected true to be false".
    expect(two.riding, 'she is up').toBe(false);
    expect(one.riding, 'player one still sits').toBe(true);
    expect(actionsOf('penguins:chair-1', first)[0]?.label).toBe('Get up');
    actionsOf('penguins:chair-1', first)[0]!.run(first);
    expect(one.riding).toBe(false);
  });

  it('the penguin suit goes into the things of the child who took it', () => {
    const has = (store: CharacterStore): boolean => store.get().inventory.some(({ id }) => id === 'penguin-suit' || id.includes('penguin'));
    const before = { mine: has(mine), hers: has(hers) };
    expect(before.hers, 'control: she has none yet').toBe(false);
    expect(press('penguins:suit', second)).toBe(true);
    // Seen red with `suitActions` on `gameStore`: "expected false to be true".
    expect(has(hers), 'hers').toBe(true);
    expect(has(mine), 'not player one\'s').toBe(before.mine);
    expect(hers.get().wornHatUid, 'and it is on her').not.toBeNull();
  });

  it('penguin face paint is every child\'s where the painting takes the child who asked, and player one\'s alone where it does not', async () => {
    const { PenguinStall } = await import('../../src/world/penguinHouse/stall');
    const paintZone = (stall: InstanceType<typeof PenguinStall>): InteractZone => stall.zones.find((zone) => zone.id === 'penguins:paint')!;
    // As `World` has it until face paint is each child's own: it paints player one, so it is offered to her alone.
    const firsts = paintZone(new PenguinStall(() => {}));
    expect(zonesFor([firsts], second, []), 'control: not offered to a second child').toEqual([]);
    const painted: (Actor | undefined)[] = [];
    const each = paintZone(new PenguinStall((by) => void painted.push(by)));
    // Seen red with the zone never `everyone`: "expected [] to deeply equal [ {...} ]".
    expect(zonesFor([each], second, [])).toEqual([each]);
    each.actions!(second)[0]!.run(second);
    expect(painted, 'painted for her').toEqual([second]);
  });

  it('feeding time is the child\'s who picked up the bucket, the other is told it is taken, and it is free again when she goes', () => {
    // The bell: twelve seconds after the first child came in.
    frames(60 * 13);
    expect(zoneOf('penguins:feed', second) !== undefined, 'the bucket is out').toBe(true);
    expect(press('penguins:feed', second)).toBe(true);
    expect(world.penguinHouse.feedingTime).toBe(true);
    expect(world.penguinHouse.isFeeding(two)).toBe(true);
    expect(world.penguinHouse.feeding, '`feeding` is player one\'s, for `Game`').toBe(false);
    // Seen red with `startFeeding` holding player one: "expected false to be true".
    expect(two.riding, 'she is at the bucket').toBe(true);
    expect(one.riding, 'player one is not').toBe(false);
    expect(actionsOf('penguins:feed', first)[0]?.taken, 'player one is told it is taken').toBe(true);
    expect(press('penguins:feed', first)).toBe(false);
    // The rest of the hall is still player one's to use.
    expect(zoneOf('penguins:chair-1', first) !== undefined).toBe(true);
    expect(zonesFor(world.interactZones(second), second, []).some((zone) => zone.id.startsWith('penguins:')), 'she is offered nothing else while she throws').toBe(false);
    // Her own way-out key stops it.
    herButtons.cancel = true;
    frames(1);
    herButtons.cancel = false;
    expect(world.penguinHouse.feedingTime, 'she has put the bucket down').toBe(false);
    expect(two.riding).toBe(false);
    // And it is player one's for the taking.
    expect(press('penguins:feed', first)).toBe(true);
    expect(one.riding).toBe(true);
    expect(world.penguinHouse.feeding).toBe(true);
    world.penguinHouse.releasePlayer();
    expect(world.penguinHouse.feeding, 'taken out of the hall, she has let go of it').toBe(false);
    expect(one.riding).toBe(false);
    world.releaseVisitor(two);
    expect(two.grip, 'out of the hall the ice is not under her').toBe(1);
  });
});

describe('the planetarium, for either child', () => {
  let layout: typeof import('../../src/world/planetarium/layout');
  const frames = (count: number): void => {
    for (let i = 0; i < count; i += 1) world.planetarium.update(context());
  };
  const placeOf = (player: Player): string => `${player.position.x.toFixed(2)},${player.position.z.toFixed(2)}`;

  beforeAll(async () => {
    layout = await import('../../src/world/planetarium/layout');
    await world.planetarium.furnish();
    const { PLANETARIUM_ORIGIN_X, PLANETARIUM_ORIGIN_Z, PLANETARIUM_FLOOR_Y, PLANETARIUM_ARRIVAL } = layout;
    putIn(two, PLANETARIUM_ORIGIN_X + PLANETARIUM_ARRIVAL.x, PLANETARIUM_FLOOR_Y, PLANETARIUM_ORIGIN_Z + PLANETARIUM_ARRIVAL.z);
    frames(2);
  }, 60_000);

  it('a second child alone in the room presses the projector and is sat in a place of her own', () => {
    expect(world.planetarium.isInside(two), 'control: she is in the room').toBe(true);
    expect(world.planetarium.playerIsInside, 'control: player one is not').toBe(false);
    // Seen red with `interactZones` asking `playerIsInside`: "expected false to be true".
    expect(press('planetarium-projector', second)).toBe(true);
    frames(2);
    // Seen red with `goAndWatch` sitting player one: "expected false to be true".
    expect(two.riding, 'she is in her place').toBe(true);
    expect(world.planetarium.isWatching(two)).toBe(true);
    expect(one.riding, 'player one is not').toBe(false);
    expect(world.planetarium.watching, '`watching` is player one\'s, for `Game`').toBe(false);
    expect(world.planetarium.show?.root.visible, 'the show is on').toBe(true);
  });

  it('the lights are down, and the night is on the dome, only in the picture of a child who is watching', () => {
    // The house lights take a second and a half to go down.
    frames(120);
    const show = world.planetarium.show!;
    expect(show.root.visible, 'control: the show is up, as the frame left it').toBe(true);
    world.planetarium.lightsInPicture(0);
    // Seen red with `lightsInPicture` doing nothing: "expected true to be false".
    expect(show.root.visible, 'player one\'s picture: she is not watching, so no show in it').toBe(false);
    world.planetarium.lightsInPicture(1);
    expect(show.root.visible, 'her picture: she is watching').toBe(true);
    world.planetarium.lightsInPicture(0);
    world.planetarium.lightsInPicture(null);
    expect(show.root.visible, 'after the last picture it is as the frame left it').toBe(true);
  });

  it('player one comes in and joins the same show from another place, and each leaves on her own', () => {
    world.planetarium.requestEnter();
    frames(2);
    expect(world.planetarium.playerIsInside, 'control: player one is in').toBe(true);
    // Stood right behind her chair, which would be the nearest to player one too.
    putIn(one, two.position.x, two.position.y, two.position.z + 0.5);
    expect(press('planetarium-projector', first)).toBe(true);
    frames(2);
    expect(one.riding).toBe(true);
    expect(world.planetarium.watching).toBe(true);
    // Seen red with `placeFor` not minding the other child's place: "expected '…' not to be '…'".
    expect(placeOf(one), 'not in her place').not.toBe(placeOf(two));
    // Her own way-out key: she gets up, player one watches on.
    herButtons.cancel = true;
    frames(1);
    herButtons.cancel = false;
    expect(two.riding, 'she is up').toBe(false);
    expect(one.riding, 'player one still watches').toBe(true);
    expect(world.planetarium.show?.root.visible, 'and the show goes on for her').toBe(true);
    world.planetarium.leaveShow();
    expect(one.riding).toBe(false);
    world.planetarium.releasePlayer();
    world.releaseVisitor(two);
  });
});

describe('the arcade\'s claw machine: first come, first served', () => {
  const frames = (count: number): void => {
    for (let i = 0; i < count; i += 1) world.arcade.update(context());
  };

  beforeAll(async () => {
    const layout = await import('../../src/world/arcade/layout');
    await world.arcade.furnish();
    const { ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z, ARCADE_FLOOR_Y, ARCADE_CLAW_STAND } = layout;
    putIn(two, ARCADE_ORIGIN_X + ARCADE_CLAW_STAND.x, ARCADE_FLOOR_Y, ARCADE_ORIGIN_Z + ARCADE_CLAW_STAND.z);
    frames(2);
  }, 60_000);

  it('a second child alone in the arcade plays it with her own controls, and player one is told it is taken', () => {
    expect(world.arcade.isInside(two), 'control: she is in the arcade').toBe(true);
    expect(world.arcade.playerIsInside, 'control: player one is not').toBe(false);
    // Seen red with `interactZones` asking `playerIsInside`: "expected false to be true".
    expect(press('arcade:claw-machine', second)).toBe(true);
    const claw = world.arcade.clawMachine!;
    expect(claw.isPlaying).toBe(true);
    // Seen red with `start` holding player one: "expected false to be true".
    expect(two.riding, 'she is at the controls').toBe(true);
    expect(one.riding, 'player one is not').toBe(false);
    // Player one walks in and up to it.
    world.arcade.requestEnter();
    frames(2);
    expect(world.arcade.playerIsInside, 'control: player one is in').toBe(true);
    // Seen red without the taken chip: "expected undefined to be true".
    expect(actionsOf('arcade:claw-machine-drop', first)[0]?.taken, 'it is taken').toBe(true);
    expect(press('arcade:claw-machine-drop', first)).toBe(false);
    expect(actionsOf('arcade:claw-machine-drop', second)[0]?.label, 'she has the Drop chip').toBe('Drop!');
    // Her stick moves the claw, and not player one's (the frame's input is at rest).
    const before = { x: claw.game.clawX, z: claw.game.clawZ };
    herButtons.moveX = 1;
    frames(30);
    herButtons.moveX = 0;
    // Seen red with `steer` reading the frame's input: "expected 0 to be greater than 0.01".
    expect(Math.hypot(claw.game.clawX - before.x, claw.game.clawZ - before.z), 'the claw has moved').toBeGreaterThan(0.01);
    // Her way-out key stops it, and then it is player one's.
    herButtons.cancel = true;
    frames(1);
    herButtons.cancel = false;
    frames(2);
    expect(claw.isPlaying).toBe(false);
    expect(two.riding).toBe(false);
    expect(press('arcade:claw-machine', first), 'player one can play now').toBe(true);
    expect(one.riding).toBe(true);
    expect(actionsOf('arcade:claw-machine-drop', second)[0]?.taken, 'and now it is taken for her').toBe(true);
    claw.stop();
    expect(one.riding).toBe(false);
    world.arcade.releasePlayer();
    world.releaseVisitor(two);
  });
});

describe('the Reptile House, for either child', () => {
  let layout: typeof import('../../src/world/reptileHouse/layout');
  const frames = (count: number): void => {
    for (let i = 0; i < count; i += 1) world.reptileHouse.update(context());
  };
  const hasSecret = (store: CharacterStore, id: string): boolean => store.get().collection[id]?.discovered === true;

  beforeAll(async () => {
    layout = await import('../../src/world/reptileHouse/layout');
    await (world.reptileHouse as unknown as { furnish(): Promise<void> }).furnish();
    const { REPTILE_HOUSE_ORIGIN_X, REPTILE_HOUSE_ORIGIN_Z, REPTILE_HOUSE_FLOOR_Y, TORTOISE_RIDE_STAND } = layout;
    putIn(two, REPTILE_HOUSE_ORIGIN_X + TORTOISE_RIDE_STAND.x, REPTILE_HOUSE_FLOOR_Y, REPTILE_HOUSE_ORIGIN_Z + TORTOISE_RIDE_STAND.z);
    frames(2);
  }, 60_000);

  it('a second child alone in the hall is offered the exhibits, the meter and the tortoise, and not the shop', () => {
    expect(world.reptileHouse.isInside(two), 'control: she is in the hall').toBe(true);
    expect(world.reptileHouse.playerIsInside, 'control: player one is not').toBe(false);
    const hers = zonesFor(world.interactZones(second), second, []).map((zone) => zone.id);
    // Seen red with `interactZones` asking `playerIsInside`: "expected false to be true".
    expect(hers.includes('reptile:tortoiseRide')).toBe(true);
    expect(hers.includes('reptile:meter')).toBe(true);
    expect(hers.filter((id) => id.startsWith('reptile:baby:')).length + hers.filter((id) => id.startsWith('reptile:')).length).toBeGreaterThan(10);
    expect(hers.includes('reptile:stall'), 'the shop is a panel of player one\'s where it cannot be opened for her').toBe(false);
  });

  it('the shop and the nursery\'s adopt chip are a second child\'s where the panel is opened for the child who asked, and only there', () => {
    const controls = (world.reptileHouse as unknown as { controls: { openShop: (unitId: string, by?: Actor) => void } }).controls;
    const was = controls.openShop;
    const adopt = (by: Actor): ZoneAction | undefined => actionsOf('reptile:nursery', by).find((action) => action.id === 'adopt');
    try {
      // What opens the panel takes the shop alone: it is player one's panel (the control).
      controls.openShop = (unitId: string) => void unitId;
      expect(zoneOf('reptile:stall', second), 'not offered to her').toBeUndefined();
      expect(adopt(second), 'nor the adopt chip').toBeUndefined();
      // It takes the child who asked: hers too, and it is opened for her.
      const opened: [string, Actor | undefined][] = [];
      controls.openShop = (unitId: string, by?: Actor) => void opened.push([unitId, by]);
      // Seen red with the stall's zone never `everyone`: "expected undefined to be defined".
      expect(zoneOf('reptile:stall', second), 'offered to her').toBeDefined();
      expect(press('reptile:stall', second)).toBe(true);
      // Seen red with the press dropping `by`: "expected undefined to be <her>".
      expect(opened[0]?.[1], 'opened for her, not for player one').toBe(second);
      // Seen red with the second chip kept from her: "expected undefined to be defined".
      expect(adopt(second), 'the adopt chip is offered to her').toBeDefined();
      adopt(second)!.run(second);
      expect(opened[1], 'the nursery\'s, for her').toEqual(['reptileNursery', second]);
    } finally {
      controls.openShop = was;
    }
  });

  it('she rides the tortoise, nobody else can hop on meanwhile, and her own hop gets her off', () => {
    expect(press('reptile:tortoiseRide', second)).toBe(true);
    // Seen red with `requestBoard` seating player one: "expected false to be true".
    expect(two.riding, 'she is on its shell').toBe(true);
    expect(one.riding).toBe(false);
    expect(world.reptileHouse.playerOnTortoise, '`playerOnTortoise` is player one\'s, for `Game`').toBe(false);
    world.reptileHouse.requestEnter();
    frames(2);
    expect(world.reptileHouse.playerIsInside, 'control: player one is in').toBe(true);
    expect(zoneOf('reptile:tortoiseRide', first), 'it is out on its lap: nobody is offered it').toBeUndefined();
    const from = two.position.clone();
    frames(60);
    expect(two.position.distanceTo(from), 'it carries her').toBeGreaterThan(0.2);
    herButtons.jump = true;
    frames(1);
    herButtons.jump = false;
    // Seen red reading the frame's (player one's) input: "expected true to be false".
    expect(two.riding, 'she has hopped off').toBe(false);
  });

  it('a hello from her is hers: the fifteenth earns her the secret, not player one', () => {
    const ids = zonesFor(world.interactZones(second), second, [])
      .map((zone) => zone.id)
      .filter((id) => id.startsWith('reptile:') && !id.startsWith('reptile:baby:') && id !== 'reptile:meter' && id !== 'reptile:tortoiseRide');
    expect(ids.length, 'control: there are fifteen exhibits to greet').toBeGreaterThanOrEqual(15);
    const had = hasSecret(mine, 'secret.metTheReptiles');
    for (const id of ids) {
      const greet = actionsOf(id, second).find((action) => action.label !== 'Found you!');
      // A baby hiding in an exhibit is found first, and then the exhibit greeted.
      if (!greet) actionsOf(id, second)[0]?.run(second);
      (greet ?? actionsOf(id, second)[0])?.run(second);
      frames(1);
    }
    // Seen red with the secret kept in `gameStore`: "expected false to be true".
    expect(hasSecret(hers, 'secret.metTheReptiles'), 'hers').toBe(true);
    expect(hasSecret(mine, 'secret.metTheReptiles'), 'not player one\'s').toBe(had);
    world.reptileHouse.releasePlayer();
    world.releaseVisitor(two);
  });
});

describe('the library, for either child', () => {
  const frames = (count: number): void => {
    for (let i = 0; i < count; i += 1) world.library.update(context());
  };
  const hasCard = (store: CharacterStore): boolean => store.get().inventory.some(({ id }) => id.toLowerCase().includes('librarycard') || id.toLowerCase().includes('library-card') || id.toLowerCase().includes('library'));

  beforeAll(async () => {
    const layout = await import('../../src/world/library/layout');
    await world.library.furnish();
    const { LIBRARY_ORIGIN_X, LIBRARY_ORIGIN_Z, LIBRARY_FLOOR_Y, LIBRARY_DESK_STAND } = layout;
    putIn(two, LIBRARY_ORIGIN_X + LIBRARY_DESK_STAND.x, LIBRARY_FLOOR_Y, LIBRARY_ORIGIN_Z + LIBRARY_DESK_STAND.z);
    frames(3);
  }, 60_000);

  it('the owl gives a second child a library card of her own, and player one has none for it', () => {
    expect(world.library.isInside(two), 'control: she is in the library').toBe(true);
    expect(world.library.playerIsInside, 'control: player one is not').toBe(false);
    expect(hasCard(hers), 'control: she has no card yet').toBe(false);
    const before = hasCard(mine);
    const owl = zonesFor(world.interactZones(second), second, []).find((zone) => zone.verb === 'Talk');
    // Seen red with `interactZones` asking `playerIsInside`: "expected undefined not to be undefined".
    expect(owl).not.toBeUndefined();
    expect(owl!.actions!(second)[0]!.label, 'she is offered the card').toMatch(/card/i);
    owl!.actions!(second)[0]!.run(second);
    // Seen red with the card given to `gameStore`: "expected false to be true".
    expect(hasCard(hers), 'hers').toBe(true);
    expect(hasCard(mine), 'not player one\'s').toBe(before);
  });

  it('each child has a story cushion of her own: hers is taken for player one, and her own hop gets her up', () => {
    const seats = zonesFor(world.interactZones(second), second, []).filter((zone) => zone.id.startsWith('library-sit:'));
    expect(seats.length, 'control: there are two story cushions').toBe(2);
    const [mineId, otherId] = [seats[0]!.id, seats[1]!.id];
    expect(press(mineId, second)).toBe(true);
    // Seen red with `sit` seating player one: "expected false to be true".
    expect(two.riding, 'she is sat down').toBe(true);
    expect(one.riding).toBe(false);
    expect(world.library.playerIsSeated, '`playerIsSeated` is player one\'s, for `Game`').toBe(false);
    world.library.requestEnter();
    frames(3);
    expect(world.library.playerIsInside, 'control: player one is in').toBe(true);
    // Seen red without `cushionTaken`: "expected undefined to be true".
    expect(actionsOf(mineId, first)[0]?.taken, 'her cushion is taken').toBe(true);
    expect(press(otherId, first), 'the other is free').toBe(true);
    expect(one.riding).toBe(true);
    expect(actionsOf(otherId, second), 'sitting, she is offered nothing on the other').toEqual([]);
    herButtons.jump = true;
    frames(1);
    herButtons.jump = false;
    expect(two.riding, 'she is up').toBe(false);
    expect(one.riding, 'player one still sits').toBe(true);
    world.library.standUp();
    expect(one.riding).toBe(false);
    world.library.releasePlayer();
    world.releaseVisitor(two);
  });
});
