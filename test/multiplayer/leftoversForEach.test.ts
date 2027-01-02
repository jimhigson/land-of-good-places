import { beforeAll, describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/core/types';
import type { Player } from '../../src/entities/Player';
import type { CharacterStore } from '../../src/state/store';
import type { InteractZone } from '../../src/world/interact';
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
  });

  it('a baby she finds has its close-up through her own camera, and her own press sends it home; a press anywhere gets her off the tortoise', async () => {
    const { IsoCamera } = await import('../../src/core/IsoCamera');
    const { holdForCloseups } = await import('../../src/game/session/closeups');
    const house = world.reptileHouse;
    const inner = house as unknown as { hall: { exhibits: { babies: unknown[] } }; onBabyFound(baby: unknown, words: string, by?: Actor): void };
    const lens = new IsoCamera();
    const bare = { store: hers, controls: herControls, walkTo: () => false } as unknown as ActorParts;
    world.players.seat(second, { ...bare, camera: lens } as unknown as ActorParts);
    try {
      expect(house.isInside(two), 'control: she is in the hall').toBe(true);
      inner.onBabyFound(inner.hall.exhibits.babies[0], '1 of 5 babies found!', second);
      // Seen red with the close-up player one's alone: "expected false to be true".
      expect(house.closeupOf(two), 'hers is up').toBe(true);
      expect(house.closeupOf(one) || house.babyCloseup.active, 'player one\'s is not').toBe(false);
      frames(30);
      expect(house.closeupOf(two), 'control: it holds').toBe(true);
      // Each child's controls, before anybody walks: hers are the close-up's, and her press sends it home.
      const heard = { swallowed: 0, cancelled: 0 };
      const session = (player: Player, anyPress: boolean) => ({ player, input: { anyPress, swallow: () => (heard.swallowed += 1) }, tapNavigator: { cancel: () => (heard.cancelled += 1) } });
      expect(holdForCloseups({ all: [session(one, true), session(two, false)] } as never, house, false), 'player one\'s is not up').toBe(false);
      expect(heard, 'her controls and her walk are held, and only hers').toEqual({ swallowed: 1, cancelled: 1 });
      frames(5);
      expect(house.closeupOf(two), 'player one\'s press is nothing to it').toBe(true);
      holdForCloseups({ all: [session(one, false), session(two, true)] } as never, house, false);
      frames(120);
      expect(house.closeupOf(two), 'home on her own press').toBe(false);

      // The tortoise: hers to get off by a press anywhere, and not player one's to end.
      const ride = zonesFor(world.interactZones(second), second, []).find((zone) => zone.id === 'reptile:tortoiseRide');
      expect(ride, 'control: the tortoise is offered to her').toBeDefined();
      ride!.actions!(second)[0]!.run(second);
      expect(two.riding && house.onTortoiseOf(two), 'she is on its shell').toBe(true);
      expect(house.onTortoiseOf(one) || house.playerOnTortoise).toBe(false);
      house.dismountTortoise(one);
      expect(two.riding, 'player one\'s press does not take her off').toBe(true);
      house.dismountTortoise(two);
      expect(two.riding, 'her own does').toBe(false);
    } finally {
      world.players.seat(second, bare);
      world.releaseVisitor(two);
    }
  }, 60_000);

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

    // A story cushion: hers to get up from by a press anywhere, and not player one's press.
    const cushion = zonesFor(world.interactZones(second), second, []).find((zone) => zone.id.startsWith('library-sit:'))!;
    expect(cushion, 'control: a cushion is offered to her').toBeDefined();
    cushion.actions!(second)[0]!.run(second);
    expect(two.riding && world.library.seatedOf(two), 'she is sat on it').toBe(true);
    expect(world.library.seatedOf(one) || world.library.playerIsSeated).toBe(false);
    world.library.standUpOf(one);
    expect(two.riding, 'player one\'s press does not get her up').toBe(true);
    world.library.standUpOf(two);
    expect(two.riding || world.library.seatedOf(two), 'her own does').toBe(false);
    world.releaseVisitor(two);
  });
});

describe('somebody talking, in each child\'s own picture', () => {
  it('a bubble over a speaker beside player two, far from player one, is up in her picture at her size and not in player one\'s', async () => {
    const { Group, Vector3 } = await import('three');
    const { IsoCamera } = await import('../../src/core/IsoCamera');
    const { SpeechBubble } = await import('../../src/ui/SpeechBubble');
    const { LabelManager } = await import('../../src/ui/LabelManager');
    const { ViewLabels } = await import('../../src/game/hud/viewLabels');
    const places = [new Vector3(0, 0, 0), new Vector3(300, 0, 0)];
    const cameras = places.map((place, index) => {
      const camera = new IsoCamera();
      camera.resize(640, 720);
      camera.snapTo(place);
      // Player two is zoomed further out than player one.
      if (index === 1) camera.snapZoomTarget(0.6);
      camera.update({ dt: 1 / 60, elapsed: 0, frame: 0 } as never, camera.focusPoint, new Vector3(), undefined, 1.2, 0);
      camera.camera.updateMatrixWorld(true);
      return camera;
    });
    const manager = new LabelManager();
    const bubble = manager.add(new SpeechBubble({ id: 'desk-speech', item: 'desk', kind: 'speech' }));
    const speaker = new Group();
    speaker.position.set(301, 0, -1);
    speaker.add(bubble.sprite);
    speaker.updateMatrixWorld(true);
    bubble.setText('Welcome to the hotel!');
    bubble.anchorAt(0, 2, 0);
    const { NameLabel } = await import('../../src/ui/NameLabel');
    const names = places.map((place, index) => {
      const label = new NameLabel({ id: 'player', item: index === 0 ? 'player' : `player:${index}`, kind: 'playerName' }, index === 0 ? 'Eleri' : 'Wren');
      const body = new Group();
      body.position.copy(place);
      label.sprite.position.y = 2.2;
      body.add(label.sprite);
      body.updateMatrixWorld(true);
      return manager.add(label);
    });
    const all = places.map((position, index) => ({ index, player: { label: names[index]!, position, keepNameInView: () => undefined }, camera: cameras[index]! }));
    const sessions = { all, first: all[0]!, at: (index: number) => all[index] ?? null };
    const rects = [{ x: 0, y: 0, width: 640, height: 720 }, { x: 640, y: 0, width: 640, height: 720 }];
    const views = { count: 2, at: (index: number) => ({ index, follow: cameras[index]!, camera: cameras[index]!.camera, ownCamera: null, rect: rects[index]! }) };
    // A building's name over its door, a few steps from player two; its owner holds it back, player one being indoors.
    const place = manager.add(new NameLabel({ id: 'arcade-name', item: 'arcade-entrance', kind: 'name' }, 'Arcade'));
    place.place = true;
    const door = new Group();
    door.position.set(293, 0, 6);
    place.sprite.position.y = 4;
    door.add(place.sprite);
    door.updateMatrixWorld(true);
    place.withhold();
    const labels = new ViewLabels(manager, sessions as never, views as never);
    // As its owner does, every frame: for player one's camera, which is 300 m away.
    bubble.updateScreenSize(cameras[0]!);
    labels.resolve(1 / 60);
    // Seen red with a place's name left to its owner: "expected 'unwanted' to be 'shown'".
    expect(manager.verdictOf(place, 1), 'the building\'s name is up in the picture of the child at its door').toBe('shown');
    expect(manager.verdictOf(place, 0), 'and not in player one\'s').toBe('unwanted');
    expect(manager.verdictOf(bubble, 0), 'not in player one\'s picture').toBe('unwanted');
    // Seen red with bubbles scaled from player one's camera as other labels are: "expected 'unwanted' to be 'shown'".
    expect(manager.verdictOf(bubble, 1), 'up in player two\'s').toBe('shown');
    labels.enter(1, views.at(1) as never);
    expect(bubble.sprite.visible, 'drawn in her picture').toBe(true);
    // Its words are as tall in her picture as the rule says, whatever either zoom is.
    const perPixel = cameras[1]!.worldUnitsPerPixel;
    const state = manager.statesOf(1).find((one) => one.label === bubble)!;
    expect((state.rect.bottom - state.rect.top) * perPixel).toBeCloseTo(bubble.sprite.scale.y * (bubble.contentBox.y1 - bubble.contentBox.y0), 1);
    labels.leave();
    expect(bubble.sprite.visible, 'and put away again after the last picture').toBe(false);
    // A picture through a stall's or a ride's camera has it as its owner left it.
    bubble.fitView(cameras[1]!);
    bubble.fitView(null);
    expect(bubble.sprite.visible).toBe(false);
  });

  it('words that are one child\'s answer put her chip away and not the other child\'s, which is told where they are', async () => {
    const { LabelManager } = await import('../../src/ui/LabelManager');
    const { ScriptedLabel, VIEW } = await import('./labelScenario');
    const log: string[] = [];
    const manager = new LabelManager();
    const owned = (label: InstanceType<typeof ScriptedLabel>, owner: number): InstanceType<typeof ScriptedLabel> => {
      (label.identity as { owner?: number }).owner = owner;
      return label;
    };
    // Both at the desk: player one's chip, player two's for the same thing, and the receptionist answering player two.
    const mine = manager.add(owned(new ScriptedLabel('chips-0', 'desk', 'callToAction', log).at(100, 100), 0));
    const herChip = manager.add(owned(new ScriptedLabel('chips-1', 'desk#hers', 'callToAction', log).at(100, 40), 1));
    const words = manager.add(owned(new ScriptedLabel('desk-say', 'desk', 'actionFeedback', log).at(300, 100), 1));
    manager.resolve(VIEW, 1 / 60);
    // Seen red without the owner's rule: "expected 'item' to be 'shown'" (player one's chip put away for sixteen seconds).
    expect(manager.verdictOf(mine), 'player one has not been answered: her chip stays').toBe('shown');
    // Seen red without `answeredHer`: "expected 'shown' to be 'item'".
    expect(manager.verdictOf(herChip), 'player two has: hers is put away').toBe('item');
    expect(manager.verdictOf(words)).toBe('shown');
    expect(manager.answerOver(mine), 'and player one\'s row is told where the words are').toEqual({ left: 300, top: 100, right: 380, bottom: 130 });
    expect(manager.answerOver(herChip), 'her own answer is nothing to keep clear of').toBeNull();
    // With no owner on the words (one player, or nobody named), they put away every chip for the thing, as ever.
    delete (words.identity as { owner?: number }).owner;
    manager.resolve(VIEW, 1 / 60);
    expect(manager.verdictOf(mine)).toBe('item');
  });
});

describe('the trees, for either child', () => {
  it('a second child climbs a tree of her own, waves, and her own hop brings her down; player one is not taken up it', async () => {
    const { TreeClimbing } = await import('../../src/world/TreeClimbing');
    const { terrainHeight } = await import('../../src/world/terrain');
    const prompts: (string | null)[] = [];
    const trees = new TreeClimbing(one, world.npcs, { setPrompt: () => undefined } as never, world.scenery.climbableTrees, world.players, () => ({ setPrompt: (text) => void prompts.push(text) }));
    const zones = trees.interactZones();
    expect(zones.length, 'control: there are trees to climb').toBeGreaterThan(0);
    expect(trees.interactZones(), 'made once').toBe(zones);
    const zone = zonesFor(zones, second, [])[0];
    // Seen red without `everyone` on a tree's zone: "expected undefined to be defined".
    expect(zone, 'a tree is offered to her').toBeDefined();
    putIn(two, zone!.standX, terrainHeight(zone!.standX, zone!.standZ), zone!.standZ);
    putIn(one, 3, terrainHeight(3, 4), 4);
    zone!.actions!(second)[0]!.run(second);
    // Seen red with the climb always player one's: "expected false to be true".
    expect(two.riding, 'she is going up').toBe(true);
    expect(one.riding, 'player one is not').toBe(false);
    expect(trees.climbingOf(two)).toBe(true);
    expect(trees.playerClimbing, 'and `playerClimbing` is player one\'s').toBe(false);
    const foot = two.position.y;
    for (let i = 0; i < 90; i += 1) trees.update(context());
    expect(trees.peekingOf(two), 'she is up and looking about').toBe(true);
    expect(two.position.y - foot, 'up in the leaves').toBeGreaterThan(1);
    expect(prompts.at(-1), 'her own prompt line says how to come down').toMatch(/Climb down/);
    // Player one's hop does nothing to her; her own brings her down.
    herButtons.jump = true;
    trees.update(context());
    herButtons.jump = false;
    for (let i = 0; i < 60; i += 1) trees.update(context());
    // Seen red reading the frame's (player one's) input: "expected true to be false".
    expect(two.riding, 'she is down, and on her feet').toBe(false);
    expect(trees.climbingOf(two)).toBe(false);
    // And a press anywhere, or her use button, while she is up: `descend`.
    zone!.actions!(second)[0]!.run(second);
    for (let i = 0; i < 90; i += 1) trees.update(context());
    trees.descend(two);
    for (let i = 0; i < 60; i += 1) trees.update(context());
    expect(two.riding).toBe(false);
    // Player one, as ever.
    putIn(one, zone!.standX, terrainHeight(zone!.standX, zone!.standZ), zone!.standZ);
    zone!.actions!()[0]!.run();
    expect(one.riding && trees.playerClimbing).toBe(true);
    for (let i = 0; i < 90; i += 1) trees.update(context());
    trees.requestDescend();
    for (let i = 0; i < 60; i += 1) trees.update(context());
    expect(one.riding).toBe(false);
  });
});

describe('what is in the way, in each child\'s own picture', () => {
  it('a tree between player two\'s camera and her fades in her picture and stands solid in player one\'s; in one picture of both it fades', async () => {
    const { PerspectiveCamera, Vector3 } = await import('three');
    const { FoliageFade } = await import('../../src/world/FoliageFade');
    const occluders = world.scenery.foliageOccluders;
    const index = occluders.findIndex((each) => each !== undefined && Math.hypot(each.x, each.z) > 30);
    const tree = occluders[index]!;
    // Player one stands far from the tree; player two behind it, her camera on the other side and above.
    const hers = new Vector3(tree.x + 3, tree.centreY - 1, tree.z);
    const mine = new Vector3(tree.x + 200, tree.centreY - 1, tree.z);
    const lensOne = new PerspectiveCamera();
    lensOne.position.set(mine.x - 12, mine.y + 9, mine.z);
    const lensTwo = new PerspectiveCamera();
    lensTwo.position.copy(hers).add(new Vector3().subVectors(new Vector3(tree.x, tree.centreY, tree.z), hers).multiplyScalar(3));
    for (const lens of [lensOne, lensTwo]) lens.updateMatrixWorld(true);
    const fade = new FoliageFade(world.scenery, () => lensOne);
    let shared = false;
    let indoors = false;
    fade.watch([{ position: () => (indoors ? null : hers), lens: () => (shared ? lensOne : lensTwo), shares: () => shared }]);
    // A building, too: it says it hides whoever stands at `hers`.
    const written: number[] = [];
    fade.addOccluder({ x: tree.x, z: tree.z, centreY: tree.centreY, halfHeight: 4, radius: 2, setFade: (alpha) => void written.push(alpha), hides: (_camera, player) => player.distanceTo(hers) < 0.01 });
    written.length = 0;
    const frames = (count: number): void => {
      for (let i = 0; i < count; i += 1) fade.update({ dt: 1 / 60, playerPosition: mine } as never);
    };
    const slots = (fade as unknown as { slots: { occluderIndex: number; alpha: number; others: number[]; materials: { opacity: number }[] }[] }).slots;
    frames(60);
    const slot = slots.find((each) => each.occluderIndex === index);
    // Seen red with the stand-in put away the frame after she began it: "for player two: expected 1 to be less than 0.4".
    expect(slot, 'the tree is faded for somebody').toBeDefined();
    expect(slot!.alpha, 'not for player one').toBe(1);
    expect(slot!.others[0], 'for player two').toBeLessThan(0.4);
    expect(slot!.materials[0]!.opacity, 'between pictures it is player one\'s: solid').toBe(1);
    expect(written, 'the building has not been written to: player one\'s is solid still').toEqual([]);
    fade.scope.enter(1);
    expect(slot!.materials[0]!.opacity, 'in player two\'s picture it is out of her way').toBeLessThan(0.4);
    expect(written.at(-1), 'and so is the building').toBeLessThan(0.4);
    fade.scope.enter(0);
    expect(slot!.materials[0]!.opacity, 'in player one\'s it is solid').toBe(1);
    expect(written.at(-1)).toBe(1);
    fade.scope.leave();
    expect(slot!.materials[0]!.opacity).toBe(1);
    // One picture of both, through player one's camera, player two behind the tree from it.
    lensOne.position.copy(lensTwo.position);
    lensOne.updateMatrixWorld(true);
    shared = true;
    frames(2);
    expect(slot!.materials[0]!.opacity, 'one picture of both: what hides either fades').toBeLessThan(0.4);
    // She goes indoors: it comes back, and the tree is the park's own again.
    shared = false;
    indoors = true;
    frames(240);
    expect(slots.some((each) => each.occluderIndex === index), 'the stand-in is put away').toBe(false);
    expect(written.at(-1), 'the building is solid again').toBe(1);
    fade.watch([]);
    fade.dispose();
  });
});

describe('the crowd and a child in a booth', () => {
  it('nobody notices, or steps round, the spot a child left when she went behind a curtain', async () => {
    const { terrainHeight } = await import('../../src/world/terrain');
    const crowd = world.npcs as unknown as {
      noticeEverybody(context: FrameContext): void;
      noticedBy(at: Readonly<Player['position']>): { position: Readonly<Player['position']>; away: boolean };
      asideFrom(player: Player): void;
      playerInGarden(near?: Readonly<Player['position']>): Readonly<Player['position']> | null;
      /** Its own copy of where player one is, written by its frame. */
      playerPosition: Player['position'];
    };
    putIn(one, 3, terrainHeight(3, 4), 4);
    putIn(two, 30, terrainHeight(30, 30), 30);
    const child = world.npcs.children.find((each) => !each.fixed && !each.climbing && spaceAt(each.position.x, each.position.z) === 'garden')!;
    expect(child, 'control: a child of the crowd is out walking').toBeDefined();
    const was = child.position.clone();
    child.position.set(two.position.x + 0.3, two.position.y, two.position.z);
    try {
      crowd.playerPosition.copy(one.position);
      crowd.noticeEverybody(context());
      expect(crowd.noticedBy(child.position).position, 'control: she is noticed, standing there').toBe(two.position);
      child.aside.set(0, 0, 0);
      crowd.asideFrom(two);
      expect(child.aside.length(), 'control: and stepped round').toBeGreaterThan(0);
      two.setAway(true);
      crowd.noticeEverybody(context());
      // Seen red with a child in a booth still noticed: "expected 37.6… to be less than 0.01".
      expect(crowd.noticedBy(child.position).position.distanceTo(one.position), 'in a booth: the other child is who there is to notice').toBeLessThan(0.01);
      expect(crowd.playerInGarden(child.position)!.distanceTo(one.position), 'and who a walk is planned towards').toBeLessThan(0.01);
      child.aside.set(0, 0, 0);
      crowd.asideFrom(two);
      // Seen red with `asideFrom` not asking `away`: "expected 2.1 to be +0".
      expect(child.aside.length(), 'nobody steps round where she stood').toBe(0);
      // Both in booths: nobody at all.
      one.setAway(true);
      crowd.noticeEverybody(context());
      expect(crowd.noticedBy(child.position).away).toBe(true);
      expect(crowd.noticedBy(child.position).position.distanceTo(child.position)).toBeGreaterThan(1e4);
      expect(crowd.playerInGarden()).toBeNull();
    } finally {
      one.setAway(false);
      two.setAway(false);
      child.position.copy(was);
      crowd.noticeEverybody(context());
    }
  });
});

describe('the fireworks, watched by both', () => {
  it('each child\'s pets sit in front of her own end of the bench, hop for the big ones, and go back into her own line', async () => {
    const { FIREWORKS_SHOW } = await import('../../src/world/interiors');
    await FIREWORKS_SHOW.load();
    const show = world.fireworks!;
    const inner = show as unknown as { dayNight: object; pets: unknown; area: { petPlaces: readonly unknown[]; site: { x: number; z: number } } };
    const line = () => {
      const heard = { places: [] as { x: number; z: number }[], back: 0, cheers: 0 };
      return { heard, sendPetsToTable: (places: readonly { x: number; z: number }[]) => ((heard.places = [...places]), places.length), callPetsBackFromTable: () => void (heard.back += 1), cheerPetsAtPlaces: () => (heard.cheers += 1) };
    };
    const [hersFirst, hersSecond] = [line(), line()];
    const was = inner.pets;
    inner.pets = hersFirst;
    world.players.seat(second, { store: hers, controls: herControls, walkTo: () => false, parade: hersSecond } as unknown as ActorParts);
    Object.defineProperty(inner.dayNight, 'isNight', { get: () => true, configurable: true });
    try {
      putIn(one, inner.area.site.x, 0, inner.area.site.z);
      putIn(two, inner.area.site.x + 1, 0, inner.area.site.z);
      expect(show.requestWatch(), 'control: the show is on').toBe(true);
      expect(one.riding && two.riding, 'control: both are watching').toBe(true);
      // Seen red with player one's line alone sent: "expected 0 to be greater than 0".
      expect(hersSecond.heard.places.length, 'player two\'s pets have places').toBeGreaterThan(0);
      expect(hersFirst.heard.places.length, 'and so have player one\'s').toBeGreaterThan(0);
      for (const place of hersFirst.heard.places) for (const other of hersSecond.heard.places) expect(Math.hypot(place.x - other.x, place.z - other.z), 'none in another\'s place').toBeGreaterThan(0.5);
      show.endRide();
      expect(hersSecond.heard.back, 'back to her').toBe(1);
      expect(hersFirst.heard.back).toBe(1);
      expect(one.riding || two.riding).toBe(false);
    } finally {
      delete (inner.dayNight as { isNight?: boolean }).isNight;
      inner.pets = was;
      world.players.seat(second, { store: hers, controls: herControls, walkTo: () => false } as unknown as ActorParts);
    }
  }, 60_000);
});
