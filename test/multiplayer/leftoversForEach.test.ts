import { beforeAll, describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/core/types';
import type { Player } from '../../src/entities/Player';
import type { CharacterStore } from '../../src/state/store';
import type { InteractZone, ZoneAction } from '../../src/world/interact';
import type { Actor, ActorParts } from '../../src/world/players';
import type { SpaceTransitionControls } from '../../src/world/SpaceManager';
import type { World } from '../../src/world/World';

/**
 * **The leftovers, for either child** (`HANDOFF-mp-s3-leftovers.md`): her
 * map's pick on a ride or from inside a building, her own save's flags, and
 * the rest of that list, one `describe` each.
 *
 * The real park, headless (`scripts/park-harness.mts`), with two real
 * `Player`s, as `housesForEach.test.ts` builds it. Player one is the control.
 *
 * **Seen red** (2 Jan 2027, park 5), each by taking its clause out: the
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
let spaceAt: typeof import('../../src/world/spaces').spaceAt;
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
  spaceAt = (await import('../../src/world/spaces')).spaceAt;
  const { terrainHeight } = await import('../../src/world/terrain');

  world = buildHeadlessPark().world;
  one = new PlayerClass(world.physics, new IsoCamera(), new Vector3(0, 0, 0));
  hers = guestProfile(2).store;
  two = new PlayerClass(world.physics, new IsoCamera(), new Vector3(30, 0, 30), hers);
  world.attachPlayer(one);
  const doors: SpaceTransitionControls = { cancelWalk: () => {}, snapCamera: () => {}, iris: (midpoint, _ready, opened) => {
    midpoint();
    opened?.();
  } };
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


describe('her map', () => {
  let childMap: typeof import('../../src/game/menus/childMap');
  let layout: typeof import('../../src/world/penguinHouse/layout');
  const committed: string[] = [];
  const walked: number[][] = [];
  const child = () => ({
    player: two,
    get space() {
      return spaceAt(two.position.x, two.position.z);
    },
    tapNavigator: { navigateTo: (x: number, y: number, z: number) => (walked.push([x, y, z]), true) },
    actions: {
      zones: () => zonesFor(world.interactZones(second), second, []),
      selection: { commitZone: (zone: InteractZone) => void committed.push(zone.id) },
    },
  });

  beforeAll(async () => {
    childMap = await import('../../src/game/menus/childMap');
    layout = await import('../../src/world/penguinHouse/layout');
    await world.penguinHouse.furnish();
  }, 60_000);

  it('a pick of hers on a thing is used with her own selection, and open ground is only a walk', () => {
    const flower = zonesFor(world.interactZones(second), second, []).find((zone) => zone.id.startsWith('flower'));
    expect(flower, 'control: she is offered a flower').toBeDefined();
    const use = childMap.useOnArrival(child() as never, world, flower!.x, flower!.y, flower!.z);
    // Seen red with `attractionAt: () => null`: "expected null not to be null".
    expect(use).not.toBeNull();
    use!();
    expect(committed).toEqual([flower!.id]);
    expect(childMap.useOnArrival({ ...child(), actions: null } as never, world, flower!.x, flower!.y, flower!.z), 'before she has her actions').toBeNull();
  });

  it('a pick from inside a building lets her out of its door first, and player one stays where she is', () => {
    const { PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, PENGUIN_FLOOR_Y, PENGUIN_ARRIVAL } = layout;
    putIn(two, PENGUIN_ORIGIN_X + PENGUIN_ARRIVAL.x, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z + PENGUIN_ARRIVAL.z);
    for (let i = 0; i < 2; i += 1) world.penguinHouse.update(context());
    expect(world.penguinHouse.isInside(two), 'control: she is in the hall').toBe(true);
    const before = one.position.clone();
    let out = 0;
    // Seen red asking the door for nobody (player one, who is outside): "expected false to be true".
    expect(childMap.letOut(child() as never, world, () => (out += 1))).toBe(true);
    expect(out, 'the walk starts once she is out').toBe(1);
    expect(spaceAt(two.position.x, two.position.z)).toBe('garden');
    const door = world.penguinHouse.wayOut()!;
    expect(Math.hypot(two.position.x - door.x, two.position.z - door.z), 'on its doormat').toBeLessThan(0.5);
    expect(one.position.distanceTo(before), 'player one did not move').toBe(0);
    expect(childMap.letOut(child() as never, world, () => (out += 1)), 'out in the park there is no door to leave by').toBe(false);
  });
});

describe('each child\'s own save', () => {
  let flagsOf: typeof import('../../src/state/profile').flagsOf;
  let secretProgressLabel: typeof import('../../src/state/secrets').secretProgressLabel;
  const frames = (count: number): void => {
    for (let i = 0; i < count; i += 1) world.reptileHouse.update(context());
  };

  beforeAll(async () => {
    flagsOf = (await import('../../src/state/profile')).flagsOf;
    secretProgressLabel = (await import('../../src/state/secrets')).secretProgressLabel;
    const layout = await import('../../src/world/reptileHouse/layout');
    await (world.reptileHouse as unknown as { furnish(): Promise<void> }).furnish();
    const { REPTILE_HOUSE_ORIGIN_X, REPTILE_HOUSE_ORIGIN_Z, REPTILE_HOUSE_FLOOR_Y, TORTOISE_RIDE_STAND } = layout;
    putIn(two, REPTILE_HOUSE_ORIGIN_X + TORTOISE_RIDE_STAND.x, REPTILE_HOUSE_FLOOR_Y, REPTILE_HOUSE_ORIGIN_Z + TORTOISE_RIDE_STAND.z);
    frames(2);
  }, 60_000);

  it('a hidden baby she finds is in her save and her book, and is still to find for player one', () => {
    expect(world.reptileHouse.isInside(two), 'control: she is in the hall').toBe(true);
    const babies = zonesFor(world.interactZones(second), second, []).filter((zone) => zone.id.startsWith('reptile:baby:'));
    expect(babies.length, 'control: the babies that stay put are offered to her').toBeGreaterThanOrEqual(3);
    const baby = babies[0]!;
    const index = Number(baby.id.split(':')[2]);
    expect(baby.actions?.(second).length, 'control: hers to find').toBe(1);
    baby.actions!(second)[0]!.run(second);
    // Seen red with the find in `saveFlags`: "expected false to be true".
    expect(flagsOf(hers).reptileBabiesFound.has(index), 'in her save').toBe(true);
    expect(flagsOf(mine).reptileBabiesFound.has(index), 'not in player one\'s').toBe(false);
    expect(baby.actions!(second).length, 'found, for her').toBe(0);
    // Seen red with one find for both: "expected 0 to be 1".
    expect(baby.actions!(first).length, 'player one has it still to find').toBe(1);
    // Her book says how far she is; player one's says nothing yet.
    expect(secretProgressLabel('secret.snakeSpotter', hers, flagsOf(hers))).toBe('1/5');
    expect(secretProgressLabel('secret.snakeSpotter')).toBeNull();
  });

  it('all five in her own save earn her the secret, and not player one', () => {
    const found = (store: CharacterStore): boolean => store.get().collection['secret.snakeSpotter']?.discovered === true;
    const exhibits = (world.reptileHouse as unknown as { hall: { exhibits: { babies: { index: number }[]; found(baby: unknown, by?: Actor): void } } }).hall.exhibits;
    for (const baby of exhibits.babies) exhibits.found(baby, second);
    expect(flagsOf(hers).reptileBabiesFound.size).toBe(5);
    expect(found(hers), 'hers').toBe(true);
    expect(found(mine), 'not player one\'s').toBe(false);
    expect(flagsOf(mine).reptileBabiesFound.size, 'and none of the finds').toBe(0);
    world.releaseVisitor(two);
  });

  it('the books she has read are grey in her own picture, and bright in player one\'s', async () => {
    const layout = await import('../../src/world/library/layout');
    const { markBookRead } = await import('../../src/world/library/readBooks');
    const { BOOKS } = await import('../../src/world/library/books');
    await world.library.furnish();
    const { LIBRARY_ORIGIN_X, LIBRARY_ORIGIN_Z, LIBRARY_FLOOR_Y, LIBRARY_DESK_STAND } = layout;
    putIn(two, LIBRARY_ORIGIN_X + LIBRARY_DESK_STAND.x, LIBRARY_FLOOR_Y, LIBRARY_ORIGIN_Z + LIBRARY_DESK_STAND.z);
    world.library.requestEnter();
    for (let i = 0; i < 3; i += 1) world.library.update(context());
    expect(world.library.isInside(two) && world.library.playerIsInside, 'control: both are in the library').toBe(true);
    const room = (world.library as unknown as { room: { shelfBooks: { book: { id: string }; setRead(read: boolean): void }[] } }).room;
    const placed = room.shelfBooks[0]!;
    const book = BOOKS.find((each) => each.id === placed.book.id)!;
    markBookRead(book, hers);
    // Seen red filing it in `gameStore`: "expected false to be true".
    expect(hers.get().collection[`book.${book.id}`]?.discovered === true, 'filed in her save').toBe(true);
    expect(Object.keys(mine.get().collection).some((id) => id.includes(book.id)), 'not in player one\'s').toBe(false);
    let shown: boolean | null = null;
    const own = placed.setRead;
    placed.setRead = (read) => {
      shown = read;
      own(read);
    };
    world.library.update(context());
    expect(shown, 'the frame\'s shelves are player one\'s: bright').toBe(false);
    world.library.booksInPicture(0);
    expect(shown, 'her picture: bright').toBe(false);
    world.library.booksInPicture(1);
    // Seen red without `booksInPicture`: "expected false to be true".
    expect(shown, 'the other child\'s picture: grey').toBe(true);
    world.library.booksInPicture(null);
    expect(shown, 'and put back after the last picture').toBe(false);
    world.releaseVisitor(two);
  });
});
