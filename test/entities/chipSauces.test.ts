import '../../scripts/headless-dom.mjs';
import { Color, Vector3, type BufferGeometry } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SALT_COLOUR, SAUCE_COLOURS } from '../../src/art/models/chipStallStyles.ts';
import { CARTON, CHIPS } from '../../src/art/models/chipsPlan.ts';
import { GRAINS, LINES, SHAKES } from '../../src/art/models/saucePile.ts';
import { SAUCES, squeezesFrom, type Sauce, type Squeezes, type Topping } from '../../src/art/models/saucePlan.ts';
import { dripOf, SauceShape, sauceAt } from '../../src/art/models/sauceShape.ts';
import { InputSystem } from '../../src/core/input/InputSystem.ts';
import type { FrameContext } from '../../src/core/types.ts';
import type { Player } from '../../src/entities/Player.ts';
import { makerOf } from '../../src/entities/food.ts';
import type { Physics } from '../../src/physics/Physics.ts';
import { gameStore } from '../../src/state/index.ts';
import * as chipStallModel from '../../src/art/models/chipStall.ts';
import * as sauceBottles from '../../src/art/models/sauceBottles.ts';
import { CHIP_STALL_MODEL, SAUCE_BOTTLES } from '../../src/world/chipStall/model.ts';
import { ChipStall } from '../../src/world/chipStall/ChipStall.ts';
import { InteractRouter } from '../../src/world/InteractRouter.ts';
import type { Selection } from '../../src/world/Selection.ts';

/**
 * Jim, 28 Dec 2026: *"3 bottles to choose from … Can choose more than one sauce
 * and as many times as you like, adding more. Then you get the chips with the
 * sauce added on top to eat."* The stall itself, with nobody drawn at it.
 */
// The park as it ships, for where the stall stands: nothing here is about solving one.
await vi.hoisted(async () => {
  // Through a variable, so the typecheck does not follow it into Node-only code (`test/node-env.d.ts`).
  const BUILT_PARKS = '../../scripts/lib/builtParks.mts';
  const { builtParkFileOf } = (await import(/* @vite-ignore */ BUILT_PARKS)) as { builtParkFileOf: (root: string, seed: number, env: Readonly<Record<string, string | undefined>>) => unknown };
  (globalThis as { __LGP_RESOLVE_PARK_FILE__?: (seed: number) => unknown }).__LGP_RESOLVE_PARK_FILE__ = (seed) => builtParkFileOf(new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), seed, process.env);
});
CHIP_STALL_MODEL.provide(chipStallModel);
SAUCE_BOTTLES.provide(sauceBottles);
const FRAME = 1 / 60;
const pad = { index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };

let stall: ChipStall;
let given: Squeezes[];
let clock: number;
const run = async (seconds: number): Promise<void> => {
  for (let t = 0; t < seconds; t += FRAME) {
    clock += FRAME;
    stall.update({ dt: FRAME, elapsed: clock } as FrameContext);
    await Promise.resolve();
  }
};
const bottle = (sauce: Topping) => stall.view.zones().find(({ id }) => id === `stall-chips:${sauce}`)!;
const put = (sauce: Topping): void => bottle(sauce).actions!()[0]!.run();
const carton = () => stall.view.zones().find(({ id }) => id === 'stall-chips:take')!;
const done = (): void => carton().actions!()[0]!.run();

beforeEach(async () => {
  given = [];
  clock = 10;
  stall = new ChipStall({ ownedBy: () => undefined } as unknown as Physics);
  stall.serveWith((_, __, squeezes) => given.push(squeezes));
  stall.view.open();
  await run(0.1);
  stall.view.hurry();
  await run(1);
  expect(stall.view.zones().map(({ actions }) => actions!()[0]!.label), 'one thing to choose').toHaveLength(1);
  stall.view.zones()[0]!.actions!()[0]!.run();
  await run(1);
});
afterEach(() => stall.dispose());

it('three bottles, the salt and the chips, by name, each with the one thing it does, at one press', () => {
  const zones = stall.view.zones();
  expect(zones.map(({ actions }) => actions!().map(({ label }) => label)).sort()).toEqual([['Ketchup'], ['Mayo'], ['Salt'], ['Spicy Sauce'], ['Take the chips']]);
  expect(zones.every(({ atOnce }) => atOnce)).toBe(true);
});

it('every squeeze counts, in the order she made them, however quickly', async () => {
  const asked = squeezesFrom('kmamskaassmkkm');
  for (const sauce of asked) put(sauce);
  expect(stall.sauces.squeezes).toEqual(asked);
  await run(0.2);
  put('spicy');
  done();
  await run(3);
  expect(given).toEqual([[...asked, 'spicy']]);
});

it('the carton with nothing on gives her plain chips', async () => {
  done();
  await run(3);
  expect(given).toEqual([[]]);
  expect(makerOf('chips.plain')!.food('chips.plain', []).picks!.hot).toBe(false);
});

it('one carton and the visit is over: nothing more is offered, and the next press is not another', async () => {
  // Somebody to hold and let go of, and a camera that is there already.
  let holder: unknown = null;
  stall.view.close();
  stall.view.attachPlayer({
    position: new Vector3(),
    get riding() { return holder !== null; },
    get rideHolder() { return holder; },
    beginRide: (by: unknown) => (holder = by),
    endRide: () => (holder = null),
    setScriptedWalk: () => undefined, teleport: () => undefined, setRidePose: () => undefined,
  } as unknown as Player);
  if (stall.view.looks) vi.spyOn(stall.view.looks, 'arrived', 'get').mockReturnValue(true);
  stall.view.open();
  await run(0.1);
  stall.view.hurry();
  await run(1);
  stall.view.zones()[0]!.actions!()[0]!.run();
  await run(1);
  put('mayo');
  await run(1.5);
  done();
  await run(2);
  expect(given).toHaveLength(1);
  // As `Shopping` has it, for as long as she eats.
  stall.view.show(false, 4);
  for (let t = 0; t < 2.9; t += 0.1) {
    await run(0.1);
    expect(stall.view.zones(), 'on offer while she eats').toEqual([]);
    expect(stall.view.hurry(), 'a press then is spent on nothing').toBe(true);
  }
  await run(1);
  expect(stall.view.isOpen).toBe(false);
  expect(holder, 'she is let go of').toBeNull();
  expect(stall.view.claimedKeys).toBeNull();
  await run(2);
  expect(stall.view.resting).toBe(false);
  expect(given).toHaveLength(1);
});

it('leaving before she takes them takes nothing, and the next carton is bare', async () => {
  put('ketchup');
  await run(2);
  stall.view.close();
  await run(1);
  expect(given).toEqual([]);
  stall.view.open();
  await run(0.1);
  stall.view.hurry();
  await run(1);
  expect(stall.view.zones()).toHaveLength(1);
  stall.view.zones()[0]!.actions!()[0]!.run();
  await run(1);
  expect(stall.sauces.squeezes).toEqual([]);
  expect(stall.sauces.triangles).toBe(0);
});

it('fifty as fast as she can press: all on within seconds, no more drawn, and no frame that takes long', async () => {
  for (let i = 0; i < 8; i += 1) put(SAUCES[i % 3]!);
  await run(5);
  const few = stall.sauces.triangles;
  const [frames, began] = [[] as number[], clock];
  for (let i = 0; i < 50; i += 1) put(SAUCES[i % 3]!);
  const { sauces } = stall as unknown as { sauces: { done: number } };
  while (sauces.done < 58 && clock < began + 20) {
    const at = performance.now();
    stall.update({ dt: FRAME, elapsed: (clock += FRAME) } as FrameContext);
    frames.push(performance.now() - at);
  }
  frames.sort((a, b) => a - b);
  expect(clock - began, 'seconds till all are on').toBeLessThan(8);
  expect(stall.sauces.triangles, `triangles, after ${few} with eight`).toBeLessThan(few * 1.25);
  expect(stall.sauces.triangles).toBeLessThan(1700);
  // And as much salt again.
  const sauced = stall.sauces.triangles;
  for (let i = 0; i < 50; i += 1) put('salt');
  await run(12);
  expect(stall.sauces.triangles - sauced, 'the salt, triangles').toBeLessThanOrEqual(GRAINS * SHAKES * 3);
  expect(frames[Math.floor(frames.length / 2)], 'a middling frame, milliseconds').toBeLessThan(4);
});

/** The colours in a shape, as sauces. */
function saucesIn(shape: BufferGeometry): Set<Sauce> {
  const colour = shape.getAttribute('color');
  const tint = new Color();
  const found = new Set<Sauce>();
  for (const sauce of SAUCES) {
    tint.set(SAUCE_COLOURS[sauce]);
    for (let i = 0; i < colour.count; i += 1) if (Math.hypot(colour.getX(i) - tint.r, colour.getY(i) - tint.g, colour.getZ(i) - tint.b) < 1e-4) found.add(sauce);
  }
  return found;
}

it('what she put on is what is drawn, there and in her hand, to the last chip', () => {
  const shape = new SauceShape();
  shape.lay(['ketchup', 'mayo', 'spicy']);
  expect(saucesIn(shape.loose())).toEqual(new Set(SAUCES));
  const { stages, picks } = makerOf('chips.plain')!.food('chips.plain', ['mayo', 'spicy']);
  expect(picks!.hot).toBe(true);
  // Ketchup's is not among them, nor on the chip in her fingers.
  expect(saucesIn(stages[0]!)).toEqual(new Set(['mayo', 'spicy']));
  expect(saucesIn(picks!.whole)).toEqual(new Set(['mayo', 'spicy']));
  expect(saucesIn(stages[CHIPS.length - 1]!).size, 'on the last chip').toBeGreaterThan(0);
});

it('the sauce lies on the chips: none in the air, and with chips gone, none where they were', () => {
  const at = new Vector3();
  for (let i = 0; i < LINES * 4; i += 1) {
    for (let t = 0; t <= 1; t += 0.02) {
      const { x, y, z } = sauceAt(i, t, at);
      // The ends of the chips, highest and lowest.
      expect(y, `squeeze ${i} at ${t.toFixed(2)}, metres up`).toBeGreaterThan(CARTON.high);
      expect(y, `squeeze ${i} at ${t.toFixed(2)}, metres up`).toBeLessThan(0.41);
      expect(Math.hypot(x / 0.13, z / 0.075), 'over the chips').toBeLessThan(1);
    }
  }
  const squeezes = squeezesFrom('kmskmskmsk');
  const shape = new SauceShape();
  CHIPS.forEach((_, taken) => {
    shape.lay(squeezes, { taken });
    const { position } = shape.loose().attributes;
    for (let i = 0; i < position!.count; i += 1) {
      at.fromBufferAttribute(position!, i);
      if (at.y < CARTON.high + 0.03) continue;
      const near = Math.min(...CHIPS.slice(taken).map(({ at: top, to }) => distance(at, new Vector3(...top), new Vector3(...to))));
      expect(near, `${taken} gone: metres from a chip that is left`).toBeLessThan(0.085);
    }
  });
  shape.lay(squeezes, { taken: CHIPS.length });
  expect(Math.max(...Array.from(shape.loose().getAttribute('position').array).filter((_, i) => i % 3 === 1)), 'all gone: only what ran down the carton').toBeLessThan(CARTON.high + 0.03);
});
function distance(from: Vector3, a: Vector3, b: Vector3): number {
  const way = b.clone().sub(a);
  const t = Math.min(1, Math.max(0, from.clone().sub(a).dot(way) / way.lengthSq()));
  return from.distanceTo(a.clone().addScaledVector(way, t));
}

it('from the fifth on it runs down the carton', () => {
  const lowest = (n: number): number => {
    const shape = new SauceShape();
    shape.lay(new Array<Sauce>(n).fill('mayo'));
    return Math.min(...Array.from(shape.loose().getAttribute('position').array).filter((_, i) => i % 3 === 1));
  };
  expect(dripOf(3)).toBe(-1);
  expect(lowest(4)).toBeGreaterThan(CARTON.high - 0.02);
  expect(lowest(5)).toBeLessThan(CARTON.high - 0.05);
});

it('each shake is more salt, with sauce or none, and it goes with the chips', () => {
  const shape = new SauceShape();
  const corners = (squeezes: Squeezes, taken = 0): number => {
    shape.lay(squeezes, { taken });
    return shape.loose().getAttribute('position')?.count ?? 0;
  };
  const bare = corners([]);
  const once = corners(['salt']);
  expect(once).toBeGreaterThan(bare);
  expect(corners(['salt', 'salt'])).toBeGreaterThan(once);
  expect(corners(['mayo', 'salt'])).toBeGreaterThan(corners(['mayo']));
  const left = CHIPS.map((_, taken) => corners(['salt', 'salt', 'salt'], taken));
  for (let i = 1; i < left.length; i += 1) expect(left[i], `corners after each chip: ${left.join()}`).toBeLessThanOrEqual(left[i - 1]!);
  expect(left.at(-1)).toBeLessThan(left[0]! / 2);
  expect(corners(['salt'], CHIPS.length)).toBe(0);
});

it.each([['KeyK', 'ketchup'], ['KeyM', 'mayo'], ['KeyS', 'spicy'], ['KeyA', 'salt'], ['Enter', 'take']])('%s is %s, and nothing else has the key', (code, what) => {
  expect(stall.view.claimedKeys!.has(code)).toBe(true);
  expect(stall.view.zoneOfKey(code)?.id).toBe(`stall-chips:${what}`);
  stall.view.close();
  expect(stall.view.claimedKeys, 'nor has the stall it, once she has left').toBeNull();
});

it.each(['F', "the pad's X"])('%s takes the chips, though the stall has every press', (device) => {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [pad] } });
  const keys = new EventTarget();
  const input = new InputSystem();
  input.attach(keys as unknown as Window);
  const pressed = vi.fn(() => (done(), true));
  const stray = vi.fn();
  const router = new InteractRouter([{ name: 'screen', active: () => true, run: () => undefined, second: () => stall.view.zoneOfPadX()?.id === 'stall-chips:take' && pressed() }], { notePress: stray, handleInteractPress: stray, handleOtherChipPress: stray } as unknown as Selection);
  const frame = (): void => {
    input.update();
    router.update({ input } as unknown as FrameContext);
  };
  frame();
  if (device === 'F') {
    const event = new Event('keydown', { cancelable: true });
    Object.defineProperty(event, 'code', { value: 'KeyF' });
    keys.dispatchEvent(event);
  } else pad.buttons[2] = { pressed: true, value: 1 };
  frame();
  pad.buttons[2] = { pressed: false, value: 0 };
  frame();
  expect(pressed).toHaveBeenCalledTimes(1);
  expect(stray).not.toHaveBeenCalled();
  expect(stall.busy, 'and the carton is on its way to her').toBe(true);
});

it('an old save with "Chips with Ketchup" in the book has Chips there, and no other', () => {
  const entry = (id: string, name: string, count: number) => ({ id, name, category: 'food', count, placement: 'eaten', discovered: true });
  const load = (collection: Record<string, unknown>) => {
    gameStore.hydrate({ v: 2, at: 0, purchases: 0, game: { collection }, flags: {} } as unknown as Parameters<typeof gameStore.hydrate>[0]);
    const book = gameStore.get().collection;
    return [Object.keys(book).filter((id) => id.startsWith('chips.')), book['chips.plain']?.name, book['chips.plain']?.count];
  };
  const old = entry('chips.ketchup', 'Chips with Ketchup', 2);
  expect(load({ 'chips.ketchup': old })).toEqual([['chips.plain'], 'Chips', 2]);
  expect(load({ 'chips.ketchup': old, 'chips.plain': entry('chips.plain', 'Chips', 3) })).toEqual([['chips.plain'], 'Chips', 5]);
});

/** Square millimetres of each colour seen from the front, what is behind something else left out. */
function seenFromTheFront(shape: BufferGeometry): Map<string, number> {
  const CELL = 0.002;
  const { position, color } = shape.attributes;
  const nearest = new Map<number, [z: number, colour: string]>();
  const corner = (i: number): Vector3 => new Vector3().fromBufferAttribute(position!, i);
  const at = (i: number): number => (shape.index ? shape.index.getX(i) : i);
  for (let i = 0; i < (shape.index ?? position!).count; i += 3) {
    const [a, b, c] = [corner(at(i)), corner(at(i + 1)), corner(at(i + 2))];
    const twice = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y); // flat-ok: the carton's own shape
    if (twice <= 1e-12) continue;
    const name = new Color().fromBufferAttribute(color!, at(i)).getHexString();
    for (let x = Math.ceil(Math.min(a.x, b.x, c.x) / CELL); x * CELL <= Math.max(a.x, b.x, c.x); x += 1) {
      for (let y = Math.ceil(Math.min(a.y, b.y, c.y) / CELL); y * CELL <= Math.max(a.y, b.y, c.y); y += 1) {
        const [px, py] = [x * CELL, y * CELL];
        const v = ((px - a.x) * (c.y - a.y) - (c.x - a.x) * (py - a.y)) / twice;
        const w = ((b.x - a.x) * (py - a.y) - (px - a.x) * (b.y - a.y)) / twice;
        if (v < 0 || w < 0 || v + w > 1) continue;
        const z = a.z + v * (b.z - a.z) + w * (c.z - a.z);
        const cell = x * 10000 + y;
        if (z > (nearest.get(cell)?.[0] ?? -Infinity)) nearest.set(cell, [z, name]);
      }
    }
  }
  const seen = new Map<string, number>();
  for (const [, name] of nearest.values()) seen.set(name, (seen.get(name) ?? 0) + (CELL * 1000) ** 2);
  return seen;
}

it('in her hands each thing she put on is seen from the front, on the carton to its last chip and on the one at her mouth', () => {
  const { stages, picks } = makerOf('chips.plain')!.food('chips.plain', squeezesFrom('kmsa'));
  const colours = { ...SAUCE_COLOURS, salt: SALT_COLOUR };
  const each = (shape: BufferGeometry): Record<string, number> => {
    const seen = seenFromTheFront(shape);
    return Object.fromEntries(Object.entries(colours).map(([name, colour]) => [name, seen.get(new Color(colour).getHexString()) ?? 0]));
  };
  const all = [...stages.slice(0, CHIPS.length).map((stage) => each(stage!)), each(picks!.whole)];
  const told = all.map((one) => JSON.stringify(one)).join('\n');
  // 235 points of a phone to a metre there, as measured: 5 of them, and 2 of salt.
  for (const one of all) for (const [name, area] of Object.entries(one)) expect(area, `${name}, mm2:\n${told}`).toBeGreaterThan(name === 'salt' ? 36 : 90);
  expect(all.map(({ spicy }) => spicy!).slice(0, -1).every((area, i, areas) => i === 0 || area < areas[i - 1]!), `less with each chip:\n${told}`).toBe(true);
});
