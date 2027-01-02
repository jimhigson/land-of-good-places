import '../../scripts/headless-dom.mjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Controls } from '../../src/core/input/Controls';
import { InputSystem } from '../../src/core/input/InputSystem';
import type { FrameContext } from '../../src/core/types';
import { companionsInBackpack, gameStore } from '../../src/state';
import { PetMenu } from '../../src/ui/PetMenu';
import { ALL_CATALOGUE_ITEMS } from '../../src/world/building/shops/catalogue';
import { InteractRouter } from '../../src/world/InteractRouter';
import type { Selection } from '../../src/world/Selection';

/**
 * **The menu of pets in her backpack**, on the real store, `InputSystem`,
 * `InteractRouter` and `PetMenu`, with real key events and a pad of the shape
 * the browser reports. `Parade` is stood in for by the store call it makes.
 * What it looks like, and the hop out, are the browser's to show.
 */

const DT = 1 / 60;
type Stub = { children: Stub[]; style: { display: string }; dataset: Record<string, string>; textContent: string; click(): void };

const pad = { index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
let input: InputSystem;
let keys: EventTarget;
let menu: PetMenu;
let controls: Controls;
let router: InteractRouter;
let may: boolean;
const tick = async (frames = 1): Promise<void> => {
  for (let i = 0; i < frames; i += 1) {
    input.update();
    menu.update();
    controls.give(input, DT);
    router.update({ input } as unknown as FrameContext);
    await Promise.resolve();
  }
};
const key = async (code: string): Promise<void> => {
  for (const type of ['keydown', 'keyup']) {
    const event = new Event(type, { cancelable: true });
    Object.defineProperty(event, 'code', { value: code });
    keys.dispatchEvent(event);
  }
  await tick(2);
};
const button = async (index: number): Promise<void> => {
  pad.buttons[index] = { pressed: true, value: 1 };
  await tick(2);
  pad.buttons[index] = { pressed: false, value: 0 };
  await tick();
};
const parts = (): Stub[] => (menu.root as unknown as Stub).children;
const rows = (): Stub[] => parts()[2]!.children;
const lit = (): number => rows().findIndex((row) => row.dataset['padFocus'] === 'true');
const shown = (): boolean => (menu.root as unknown as Stub).style.display !== 'none';
const inBag = (): string[] => companionsInBackpack(gameStore.get()).map((item) => item.uid);

beforeEach(async () => {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [pad] } });
  gameStore.quietly(() => {
    for (const id of ['pet.bunny', 'pet.kitten', 'toy.biscuit']) gameStore.givePetOnce(ALL_CATALOGUE_ITEMS.find((item) => item.id === id)!);
  });
  gameStore.setCarried(null);
  for (const item of gameStore.get().inventory) gameStore.setFollowing(item.uid, false);
  await Promise.resolve();
  may = true;
  keys = new EventTarget();
  input = new InputSystem();
  input.attach(keys as unknown as Window);
  menu = new PetMenu({ bringOut: (uid) => gameStore.setFollowing(uid, true), mayOpen: () => may });
  controls = new Controls([menu]);
  router = new InteractRouter([{ name: 'petMenu', active: () => menu.isOpen, run: () => menu.pressChosen() }], {
    notePress: () => undefined,
    handleInteractPress: () => undefined,
    handleOtherChipPress: () => undefined,
  } as unknown as Selection);
});
afterEach(() => menu.dispose());

describe('the menu of pets in her backpack', () => {
  it('lists exactly who is in there, toys too, and is gone when nobody is', async () => {
    expect(inBag()).toHaveLength(3);
    expect(rows().map((row) => row.children[0]!.textContent).sort()).toEqual(['Biscuit', 'Little Bunny', 'Little Kitten']);
    expect(shown()).toBe(true);
    for (const uid of inBag()) gameStore.setFollowing(uid, true);
    await tick();
    expect(shown()).toBe(false);
    await key('KeyB');
    expect(menu.isOpen).toBe(false);
  });

  it.each([
    ['only a keyboard', () => key('KeyB'), () => key('ArrowDown'), () => key('KeyE'), () => key('Escape')],
    ['only a keyboard, with Space', () => key('KeyB'), () => key('KeyS'), () => key('Space'), () => key('KeyB')],
    ['only a controller', () => button(11), () => button(13), () => button(0), () => button(1)],
    ['only a controller, with Y', () => button(11), () => button(13), () => button(3), () => button(11)],
  ])('works with %s', async (_name, open, down, use, shut) => {
    await open();
    expect(menu.isOpen).toBe(true);
    expect(lit()).toBe(0);
    await down();
    expect(lit()).toBe(1);
    const [first, second, third] = inBag();
    await use();
    expect(inBag()).toEqual([first, third]);
    expect(menu.isOpen).toBe(true);
    await shut();
    expect(menu.isOpen).toBe(false);
    await open();
    await use();
    await use();
    expect(inBag()).toEqual([]);
    expect(menu.isOpen).toBe(false);
    expect(second).toBeDefined();
  });

  it('works by pressing alone, and a press elsewhere or on the button shuts it', async () => {
    const [elsewhere, face] = parts();
    face!.click();
    expect(menu.isOpen).toBe(true);
    const last = inBag()[2];
    rows()[2]!.click();
    await tick();
    expect(inBag()).not.toContain(last);
    expect(menu.isOpen).toBe(true);
    elsewhere!.click();
    expect(menu.isOpen).toBe(false);
    face!.click();
    face!.click();
    expect(menu.isOpen).toBe(false);
  });

  it('lets no press through to her while it is open', async () => {
    await key('KeyB');
    for (const code of ['Space', 'ArrowUp']) {
      const event = new Event('keydown', { cancelable: true });
      Object.defineProperty(event, 'code', { value: code });
      keys.dispatchEvent(event);
    }
    input.update();
    expect(input.moveAmount).toBeGreaterThan(0);
    expect(controls.give(input, DT)).toBe(false);
    expect([input.moveAmount, input.isDown('jump'), input.justPressed('jump')]).toEqual([0, false, false]);
  });

  it('shuts when anything else takes the screen, and does not open over it', async () => {
    await key('KeyB');
    may = false;
    await tick();
    expect(menu.isOpen).toBe(false);
    await button(11);
    expect(menu.isOpen).toBe(false);
  });
});

describe('the menu of a child with no pointer of her own', () => {
  it('has nothing over the page to catch a press: the other child\'s click is her own', () => {
    // Seen red with the catcher always there: "expected [ 'petmenu-elsewhere', …(2) ] to deeply equal [ 'pill pill--icon pill--pets', 'petmenu-list' ]".
    const names = (of: PetMenu): string[] => (of.root as unknown as { children: { className: string }[] }).children.map((part) => part.className);
    expect(names(menu)).toEqual(['petmenu-elsewhere', 'pill pill--icon pill--pets', 'petmenu-list']);
    const hers = new PetMenu({ bringOut: () => undefined, mayOpen: () => true, shutByPressElsewhere: false });
    expect(names(hers)).toEqual(['pill pill--icon pill--pets', 'petmenu-list']);
    hers.dispose();
  });
});
