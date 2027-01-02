import '../../scripts/headless-dom.mjs';
import { describe, expect, it } from 'vitest';
import type { Engine } from '../../src/core/Engine';
import type { PlayerControls } from '../../src/core/input/PlayerControls';
import { Screens } from '../../src/core/input/Screens';
import { IsoCamera } from '../../src/core/IsoCamera';
import { realPause } from '../../src/game/menus/realPause';
import { GameViews } from '../../src/game/views/GameViews';
import { guestProfile } from '../../src/state/profile';
import { selfiesToLookFor, selfieTaken } from '../../src/state/selfies';
import { gameStore } from '../../src/state/store';

/**
 * **The game's own menus, for each of two players** (`game/menus/`,
 * `HANDOFF-mp-s2-menus.md`): what is plain data in them. No park, no browser.
 *
 * **Seen red** (1 Jan 2027), each by taking its clause out: `selfieTaken`
 * writing to `gameStore` whatever store it is handed ("expected false to be
 * true" on her book, then "expected true to be false" on player one's);
 * `realPause.toggle` not keeping who ("expected -1 to be 1"); `setMaps`
 * ignored by `arrange` ("expected null to be truthy" on her map's part);
 * `InputScreen.lit` ignored in `Screens.drive` ("expected undefined to be
 * 'true'" on Save's outline).
 */

describe('a selfie goes in the book of the child it is of', () => {
  it("puts player two's photo in her own book, and leaves player one's alone", () => {
    const hers = guestProfile(2).store;
    const had = (id: string, store = gameStore): boolean => store.get().collection[id]?.discovered === true;
    expect(had('selfie.fountain', hers)).toBe(false);
    expect(selfiesToLookFor(hers).some(({ id }) => id === 'selfie.fountain')).toBe(true);
    selfieTaken({ on: null, being: [], seen: ['selfie.fountain'] }, hers);
    expect(had('selfie.fountain', hers)).toBe(true);
    // The control: player one has no such photo.
    expect(had('selfie.fountain')).toBe(false);
    // And it is not looked for in her next one, while it still is in player one's.
    expect(selfiesToLookFor(hers).some(({ id }) => id === 'selfie.fountain')).toBe(false);
    expect(selfiesToLookFor().some(({ id }) => id === 'selfie.fountain')).toBe(true);
  });
});

describe('the real pause', () => {
  it('stops the park for everybody, says whose button it was, and either child carries on', () => {
    expect(gameStore.get().paused).toBe(false);
    expect(realPause.holder).toBe(-1);
    realPause.toggle(1);
    expect(gameStore.get().paused).toBe(true);
    expect(realPause.holder).toBe(1);
    // Player one's button carries on.
    realPause.toggle(0);
    expect(gameStore.get().paused).toBe(false);
    expect(realPause.holder).toBe(-1);
  });

  it('names nobody for a park something else stopped, or one somebody else let go', () => {
    gameStore.setPaused(true);
    expect(realPause.holder).toBe(-1);
    gameStore.setPaused(false);
    realPause.toggle(0);
    expect(realPause.holder).toBe(0);
    gameStore.setPaused(false);
    expect(realPause.holder).toBe(-1);
    gameStore.setPaused(true);
    expect(realPause.holder).toBe(-1);
    gameStore.setPaused(false);
  });

  /**
   * Played, 2 Jan 2027: player one paused the park while player two was on
   * the Rail Race; player two's one Escape carried on, as the card told her
   * to, and the same Escape threw her off the ride (it is her way off one,
   * asked later in the frame, by when the park was running again).
   *
   * **Seen red** without the swallow in `carryOn`: "her press is for nothing
   * else this frame: expected true to be false".
   */
  it("a child's press that carries on is for nothing else: it does not end her ride as well", () => {
    /** Her controls for one frame, with `menu` and `cancel` both just down: Escape. */
    const controls = () => {
      let down = true;
      return { justPressed: (action: string) => down && (action === 'menu' || action === 'cancel'), swallow: () => void (down = false) };
    };
    // Running: her press is not a carrying on, and is left for whoever it is for (her ride, her own pause).
    const walking = controls();
    expect(realPause.carryOn(1, walking)).toBe(false);
    expect(walking.justPressed('menu')).toBe(true);
    expect(gameStore.get().paused).toBe(false);
    // Player one stops the park; player two carries on.
    realPause.toggle(0);
    const riding = controls();
    expect(realPause.carryOn(1, riding)).toBe(true);
    expect(gameStore.get().paused).toBe(false);
    expect(riding.justPressed('menu'), 'her press is for nothing else this frame').toBe(false);
    expect(riding.justPressed('cancel')).toBe(false);
    // A park something else stopped is not hers to start, and her press is left alone.
    gameStore.setPaused(true);
    const other = controls();
    expect(realPause.carryOn(1, other)).toBe(false);
    expect(gameStore.get().paused).toBe(true);
    expect(other.justPressed('menu')).toBe(true);
    gameStore.setPaused(false);
  });
});

describe("a child's map divides her own half again", () => {
  const rig = (width: number, height: number): GameViews => {
    const views = new GameViews({ width, height } as Engine, new IsoCamera(), () => null, false);
    views.addPlayer(new IsoCamera());
    return views;
  };

  it('gives player two the lower half of her side on a wide screen, and leaves player one her whole half', () => {
    const views = rig(1280, 720);
    views.arrange(false);
    expect(views.layout.maps).toEqual([null, null]);
    expect(views.mapOpen).toBe(false);
    views.setMaps(false, true);
    views.arrange(false);
    expect(views.mapOpen).toBe(true);
    expect(views.layout.views[0]).toEqual({ x: 0, y: 0, width: 640, height: 720 });
    expect(views.layout.views[1]).toEqual({ x: 640, y: 0, width: 640, height: 360 });
    expect(views.layout.maps[0]).toBeNull();
    expect(views.layout.maps[1]).toBeTruthy();
    expect(views.layout.maps[1]).toEqual({ x: 640, y: 360, width: 640, height: 360 });
    // Her follow camera is fitted to the picture she has left.
    expect(views.at(1).rect.height).toBe(360);
  });

  it('divides an upright screen the other way, both maps at once, and puts everything back when they shut', () => {
    const views = rig(720, 1280);
    views.setMaps(true, true);
    views.arrange(false);
    expect(views.layout.views).toEqual([
      { x: 0, y: 0, width: 360, height: 640 },
      { x: 0, y: 640, width: 360, height: 640 },
    ]);
    expect(views.layout.maps).toEqual([
      { x: 360, y: 0, width: 360, height: 640 },
      { x: 360, y: 640, width: 360, height: 640 },
    ]);
    views.setMaps(false, false);
    views.arrange(false);
    expect(views.layout.maps).toEqual([null, null]);
    expect(views.layout.views[1]).toEqual({ x: 0, y: 640, width: 720, height: 640 });
  });

  it('shows no map while something has the whole screen, or while two share one picture', () => {
    const views = rig(1280, 720);
    views.setMaps(true, false);
    views.arrange(true);
    expect(views.layout.maps).toEqual([null]);
    views.arrange(false, true);
    expect(views.layout.maps).toEqual([null]);
  });
});

describe("a second child's photo: Save is lit from the start, and one press keeps it", () => {
  // The stand-in page has no element classes, and `Screens` asks whether what has the focus is one.
  (globalThis as { HTMLElement?: unknown }).HTMLElement ??= class {};
  /** Two buttons in a panel, as little of an element as `Screens` asks of one. */
  const panel = () => {
    const clicks: string[] = [];
    const button = (name: string) => ({
      name,
      dataset: {} as Record<string, string>,
      tabIndex: 0,
      disabled: false,
      isConnected: true,
      matches: () => true,
      checkVisibility: () => true,
      scrollIntoView: () => {},
      click: () => void clicks.push(name),
    });
    const save = button('Save');
    const skip = button('Skip');
    const all = [save, skip];
    const root = { querySelectorAll: () => all, contains: (each: unknown) => all.includes(each as typeof save) } as unknown as HTMLElement;
    return { clicks, save, skip, root };
  };
  /** Her keyboard, with `pressed` just gone down. */
  const keys = (pressed: string | null): PlayerControls =>
    ({ lastDevice: 'keyboard', moveX: 0, moveY: 0, justPressed: (action: string) => action === pressed, isDown: () => false, keyJustPressed: () => false }) as unknown as PlayerControls;

  const rig = (lit: boolean) => {
    const made = panel();
    // Hers: the outline is only drawn, the page's one focus stays the game's.
    const hers = new Screens({ focus: false });
    let open = true;
    hers.add({ name: 'selfie', root: made.root, isOpen: () => open, start: () => made.save as unknown as HTMLElement, ...(lit ? { lit: true as const } : {}) });
    const owner = hers.owner(false);
    return { ...made, hers, frame: (pressed: string | null = null) => owner.control(keys(pressed), 1 / 60), shut: () => (open = false) };
  };

  it('lights Save the frame her screens come to it, on a keyboard, and her first press saves', () => {
    const r = rig(true);
    r.frame();
    expect(r.save.dataset.padFocus).toBe('true');
    expect(r.clicks).toEqual([]);
    // Her use button (`session.screen.takeControls`), once.
    r.hers.press();
    expect(r.clicks).toEqual(['Save']);
  });

  it('control: a screen that does not ask for it only shows her where she is on the first press', () => {
    const r = rig(false);
    r.frame();
    expect(r.save.dataset.padFocus).toBeUndefined();
    r.hers.press();
    expect(r.clicks).toEqual([]);
    expect(r.save.dataset.padFocus).toBe('true');
  });
});
