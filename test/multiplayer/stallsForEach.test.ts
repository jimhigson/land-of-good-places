import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { FrameContext } from '../../src/core/types';
import type { Player } from '../../src/entities/Player';
import type { Shopping } from '../../src/Shopping';
import type { CharacterStore } from '../../src/state/store';
import type { InteractZone } from '../../src/world/interact';
import type { Actor, ActorParts } from '../../src/world/players';
import type { SpaceTransitionControls } from '../../src/world/SpaceManager';
import type { World } from '../../src/world/World';

/**
 * **A stall is looked into by the child who opened it, and what she takes is
 * paid from her money into her things** (`HANDOFF-mp-s2-stalls.md`): the
 * chips stall, the key ring rack and the castle's counters, on the real park,
 * headless, with two real `Player`s as `actionsForEach.test.ts` has them, and
 * the real `Shopping`.
 *
 * **Seen red** (1 Jan 2027, park 5), each by taking its clause out:
 * `StallView.open` holding player one whoever opened it ("it is open for
 * her: expected false to be true"); `StallView.zones` handing its things to
 * any child ("the other child is offered none of its things: expected 5 to
 * be +0"); `KeychainShop.pickKeychain` buying into player one's store ("her
 * own store has the key ring: expected +0 to be 1"); `Shopping.takeFromStall`
 * buying into player one's ("hers has the toy: expected +0 to be 1"); a
 * counter opening for whoever presses while another child is at it ("she
 * still has the counter: expected false to be true"); player one's face paint
 * picker made on the page with two players ("her picker is up: expected
 * undefined to be true").
 */

let world: World;
let one: Player;
let two: Player;
let second: Actor;
let hers: CharacterStore;
let mine: CharacterStore;
let shopping: Shopping;
let stallViewOf: typeof import('../../src/world/stallViews').stallViewOf;
let terrainHeight: (x: number, z: number) => number;

const STEP = 1 / 30;
let elapsed = 0;
/** A frame of everything a stall is: the three kinds, and the shop that serves them. */
function frame(): void {
  elapsed += STEP;
  const context = { dt: STEP, elapsed } as unknown as FrameContext;
  world.chipStall.update(context);
  world.keychainShop.update(context);
  world.building.shops.update(STEP, elapsed, undefined as never);
  shopping.update(context);
}
function frames(seconds: number): void {
  for (let t = 0; t < seconds; t += STEP) frame();
}

function stand(player: Player, x: number, z: number): void {
  if (player.riding) player.endRide({ x, y: terrainHeight(x, z), z });
  player.teleportTo(x, terrainHeight(x, z), z, 0);
}

const has = (store: CharacterStore, id: string): number => store.get().inventory.filter((item) => item.id === id).length;
const entry = (zones: readonly InteractZone[], id: string): InteractZone => {
  const zone = zones.find((one) => one.id === id);
  if (!zone) throw new Error(`no zone '${id}' among ${zones.length}`);
  return zone;
};

beforeAll(async () => {
  const BUILT_PARKS = '../../scripts/lib/builtParks.mts';
  const { builtParkFileOf } = (await import(/* @vite-ignore */ BUILT_PARKS)) as {
    builtParkFileOf: (root: string, seed: number, env: Readonly<Record<string, string | undefined>>) => unknown;
  };
  (globalThis as { __LGP_RESOLVE_PARK_FILE__?: (seed: number) => unknown }).__LGP_RESOLVE_PARK_FILE__ = (asked) =>
    builtParkFileOf(new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), asked, process.env);
  const HEADLESS_CANVAS = '../../scripts/headless-dom.mjs';
  await import(/* @vite-ignore */ HEADLESS_CANVAS);
  await import('../../procgen/install.ts');
  const HARNESS = '../../scripts/park-harness.mts';
  const { buildHeadlessPark } = (await import(/* @vite-ignore */ HARNESS)) as { buildHeadlessPark: () => { world: World } };
  const { Vector3 } = await import('three');
  const { IsoCamera } = await import('../../src/core/IsoCamera');
  const { Player: PlayerClass } = await import('../../src/entities/Player');
  const { guestProfile } = await import('../../src/state/profile');
  const { Shopping: ShoppingClass } = await import('../../src/Shopping');
  mine = (await import('../../src/state/store')).gameStore;
  stallViewOf = (await import('../../src/world/stallViews')).stallViewOf;
  terrainHeight = (await import('../../src/world/terrain')).terrainHeight;

  world = buildHeadlessPark().world;
  one = new PlayerClass(world.physics, new IsoCamera(), new Vector3(0, 0, 0));
  hers = guestProfile(2).store;
  two = new PlayerClass(world.physics, new IsoCamera(), new Vector3(30, 0, 30), hers);
  world.attachPlayer(one);
  const doors: SpaceTransitionControls = { cancelWalk: () => {}, snapCamera: () => {}, iris: (midpoint) => midpoint() };
  world.attachVisitor(two, doors);
  second = world.players.of(two)!;
  world.players.seat(second, { store: hers, walkTo: () => false } as unknown as ActorParts);
  stand(one, 3, 4);
  stand(two, 30, 30);
  shopping = new ShoppingClass(document.createElement('div'), one, world, () => false);
}, 120_000);

describe('the chips stall: whoever opened it is the child at it', () => {
  it('is offered to a second child, holds her and not player one, and is hers alone meanwhile', () => {
    const zone = entry(world.chipStall.interactZones(second), 'stall:chips');
    expect(zone.everyone).toBe(true);
    zone.actions!(second)[0]!.run(second);
    expect(world.chipStall.view.serves(second), 'it is open for her').toBe(true);
    expect(two.riding, 'she is held at the chips').toBe(true);
    expect(one.riding, 'player one is not').toBe(false);
    expect(stallViewOf(world, second)).toBe(world.chipStall.view);
    expect(world.stallView, 'player one is looking into nothing').toBeNull();
    // Its things are hers; the other child has its one chip, faint, that does nothing.
    frames(4);
    expect(world.chipStall.interactZones(second).length, 'she is offered its things').toBeGreaterThan(1);
    expect(world.chipStall.view.zones().length, 'the other child is offered none of its things').toBe(0);
    const forOne = entry(world.chipStall.interactZones(), 'stall:chips');
    expect(forOne.actions!()[0]?.taken).toBe(true);
    forOne.actions!()[0]!.run();
    expect(world.chipStall.view.serves(second), 'and a press on it changes nothing').toBe(true);
  });

  it('her chips are bought from her own store and eaten by her', () => {
    const chips = 'food.chips';
    const found = (store: CharacterStore): boolean => Object.keys(store.get().collection).some((id) => id.includes('chips'));
    expect(found(hers), 'the control: she has had none yet').toBe(false);
    const hadMine = found(mine);
    const take = world.chipStall.interactZones(second).find((zone) => zone.actions!(second)[0]?.label.startsWith('Take'));
    expect(take, `the carton is there to take (${chips})`).toBeDefined();
    take!.actions!(second)[0]!.run(second);
    frames(1.5);
    expect(found(hers), 'her own book has her chips').toBe(true);
    expect(found(mine), 'player one\'s has not').toBe(hadMine);
    expect(two.eating.active, 'she eats them').toBe(true);
    expect(one.eating.active).toBe(false);
    // She is let go of by herself once they are eaten, as one player is.
    world.chipStall.view.close();
    expect(two.riding).toBe(false);
    expect(world.chipStall.view.occupant).toBeNull();
  });

  it('called bare, as a check calls it, it is player one\'s', () => {
    frames(1);
    world.chipStall.requestOpen();
    expect(world.chipStall.view.serves()).toBe(true);
    expect(world.chipStall.view.serves(second)).toBe(false);
    expect(one.riding).toBe(true);
    expect(world.stallView).toBe(world.chipStall.view);
    world.chipStall.view.close();
    expect(one.riding).toBe(false);
  });
});

describe('the key ring rack: hers go on her, from her own things', () => {
  it('a key ring she picks is in her store and worn by her', () => {
    const zone = entry(world.keychainShop.interactZones(second), 'stall:keychain');
    expect(zone.everyone).toBe(true);
    zone.actions!(second)[0]!.run(second);
    expect(world.keychainShop.stallView.serves(second)).toBe(true);
    const before = { mine: mine.get().inventory.length, hers: hers.get().inventory.length };
    const rings = world.keychainShop.interactZones(second);
    expect(rings.length).toBeGreaterThan(1);
    expect(world.keychainShop.interactZones().map((one) => one.id), 'player one has only the rack').toEqual(['stall:keychain']);
    rings[0]!.actions!(second)[0]!.run(second);
    expect(hers.get().inventory.length - before.hers, 'her own store has the key ring').toBe(1);
    expect(mine.get().inventory.length, 'player one\'s has not').toBe(before.mine);
    expect(hers.get().wornKeychainUid, 'and she wears it').not.toBeNull();
    world.keychainShop.closeView();
    expect(two.riding).toBe(false);
  });
});

describe('the castle\'s counters: two children at two, one at each', () => {
  it('each takes her own thing from her own counter, paid by her', () => {
    const { shops } = world.building;
    shopping.openShopById('toy', second);
    expect(shops.openStallOf(second)?.unit.id).toBe('toy');
    // The same counter is first come, first served: player one's press on it opens nothing.
    shopping.openShopById('toy');
    expect(shops.stall('toy')!.view.serves(second), 'she still has the counter').toBe(true);
    expect(one.riding, 'and player one is not held at it').toBe(false);
    shopping.openShopById('hat');
    expect(shops.openStallOf()?.unit.id).toBe('hat');

    frames(4);
    const toys = shops.interactZones(second);
    expect(toys.length, 'her counter\'s things are offered to her').toBeGreaterThan(0);
    expect(toys.every((zone) => zone.id.startsWith('shop-toy:'))).toBe(true);
    expect(shops.interactZones().every((zone) => zone.id.startsWith('shop-hat:')), 'and player one\'s to her').toBe(true);

    // A thing handed over the counter, not a pet (which is asked to come along).
    const toy = toys.find((zone) => !zone.actions!(second)[0]?.label.startsWith('Invite'));
    expect(toy, 'the counter has a toy that is not a pet').toBeDefined();
    const toyId = toy!.id.slice('shop-toy:'.length);
    const before = { mine: has(mine, toyId), hers: has(hers, toyId), spent: mine.purchases };
    const press = toy!.actions!(second)[0]!;
    process.stderr.write(`stallsForEach: her press at the toy counter is '${press.label}' for ${toyId}\n`);
    press.run(second);
    frames(3);
    expect(has(hers, toyId) - before.hers, 'hers has the toy').toBe(1);
    expect(has(mine, toyId), 'player one\'s has not').toBe(before.mine);
    expect(mine.purchases, 'nor paid for it').toBe(before.spent);
    shops.stall('toy')!.view.close();
    shops.stall('hat')!.view.close();
    expect(one.riding || two.riding).toBe(false);
  });
});

describe('face painting: her own picker, her own face, her own save', () => {
  it('a second child is painted and player one is not; one child at a time', async () => {
    const { Screens } = await import('../../src/core/input/Screens');
    // The picker draws a little picture of her face and lays itself out on a real page: neither is what is asked here, only that it is up.
    const { FacePaintPanel } = await import('../../src/ui/FacePaintPanel');
    vi.spyOn(FacePaintPanel.prototype, 'openWith').mockImplementation(function (this: unknown) {
      (this as { open: boolean }).open = true;
    });
    const inside = world.facePaintStall as unknown as { panel: { isOpen: boolean }; others: Map<Actor, { panel: { isOpen: boolean } | null }> };
    const page = document.createElement('div');
    const pane = document.createElement('div');
    let taken = 0;
    // Her part of the screen, as a game gives it her: here a bare pane, and her own buttons.
    const screen = { overlay: () => pane, buttons: new Screens({ focus: false }), takeControls: () => ((taken += 1), () => void (taken -= 1)) };
    world.players.seat(second, { store: hers, screen, walkTo: () => false } as unknown as ActorParts);
    const stall = world.facePaintStall;
    stall.mountUi(page);
    const tick = (seconds: number): void => {
      for (let t = 0; t < seconds; t += STEP) {
        elapsed += STEP;
        stall.update({ dt: STEP, elapsed, playerPosition: one.position } as unknown as FrameContext);
      }
    };
    tick(0.1);
    const zone = (): InteractZone => entry(stall.interactZones(), 'stall:facePaint');
    expect(zone().everyone).toBe(true);
    zone().actions!(second)[0]!.run(second);
    expect(inside.others.get(second)?.panel?.isOpen, 'her own picker is up').toBe(true);
    expect(inside.panel.isOpen, 'and player one\'s is not').toBe(false);
    expect(taken, 'her buttons are the picker\'s').toBe(1);
    expect(stall.uiOpen, 'player one\'s screen is not taken').toBe(false);
    expect(mine.get().paused, 'and the park is not stopped for it').toBe(false);
    // Player one at the same stall meanwhile: told whose turn it is.
    expect(zone().actions!()[0]?.taken).toBe(true);
    zone().actions!()[0]!.run();
    expect(inside.panel.isOpen).toBe(false);

    const before = mine.get().player.facePaint;
    (stall as unknown as { pickDesign(design: string, by?: Actor): void; finishPainting(design: string, by?: Actor): void }).finishPainting('tiger', second);
    expect(hers.get().player.facePaint, 'her own save has it').toBe('tiger');
    expect(mine.get().player.facePaint, 'player one\'s has not').toBe(before);
    (stall as unknown as { closePanel(by?: Actor): void }).closePanel(second);
    expect(taken, 'her buttons are the park\'s again').toBe(0);
    tick(0.1);
    expect(zone().actions!()[0]?.taken, 'and the stall is free for player one').toBeUndefined();
  });

  it('with two players, player one\'s picker is in her own half, not over the whole page', async () => {
    const { screens } = await import('../../src/core/input/Screens');
    const inside = world.facePaintStall as unknown as { panel: { isOpen: boolean }; halfPanel: { isOpen: boolean } | null; closePanel(): void };
    const half = document.createElement('div');
    const first = world.players.first;
    world.players.seat(first, { store: mine, screen: { overlay: () => half, buttons: screens, takeControls: () => () => undefined }, walkTo: () => false } as unknown as ActorParts);
    const stall = world.facePaintStall;
    entry(stall.interactZones(), 'stall:facePaint').actions!(first)[0]!.run(first);
    expect(inside.halfPanel?.isOpen, 'her picker is up').toBe(true);
    expect(half.querySelector('.facepaint-panel'), 'in her own half').not.toBeNull();
    expect(inside.panel.isOpen, 'and the page\'s, which covers both halves, is not').toBe(false);
    expect(stall.uiOpen, 'her screen is the picker\'s').toBe(true);
    // The other child at the stall meanwhile: told whose turn it is.
    expect(entry(stall.interactZones(), 'stall:facePaint').actions!(second)[0]?.taken).toBe(true);
    stall.update({ dt: STEP, elapsed: (elapsed += STEP), playerPosition: one.position } as unknown as FrameContext);
    expect(mine.get().paused, 'and the park is not stopped for it').toBe(false);
    inside.closePanel();
    expect(stall.uiOpen).toBe(false);
  });
});
