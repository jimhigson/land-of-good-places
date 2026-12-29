import '../../scripts/headless-dom.mjs';
import { Color, Matrix4, Mesh, Quaternion, Raycaster, Vector3, type BufferGeometry } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SALT_COLOUR, SAUCE_COLOURS } from '../../src/art/models/chipStallStyles.ts';
import { CARTON, CHIP, CHIPS } from '../../src/art/models/chipsPlan.ts';
import { GRAINS, LINES, ON_THE_CARTON, SHAKES } from '../../src/art/models/saucePile.ts';
import { BOTTLE_ROUND, SAUCES, squeezesFrom, TOPPINGS, type Sauce, type Squeezes, type Topping } from '../../src/art/models/saucePlan.ts';
import { dripOf, SauceShape, sauceAt } from '../../src/art/models/sauceShape.ts';
import { InputSystem } from '../../src/core/input/InputSystem.ts';
import type { FrameContext } from '../../src/core/types.ts';
import type { Player } from '../../src/entities/Player.ts';
import { chipsAt, newChipMeal, newChipPlaces, poseChips } from '../../src/entities/chipsPose.ts';
import { makerOf } from '../../src/entities/food.ts';
import type { Physics } from '../../src/physics/Physics.ts';
import { gameStore } from '../../src/state/index.ts';
import { CharacterModel } from '../../src/entities/CharacterModel.ts';
import * as chipStallModel from '../../src/art/models/chipStall.ts';
import * as realBottles from '../../src/art/models/sauceBottles.ts';
import { CHIP_STALL_MODEL, SAUCE_BOTTLES } from '../../src/world/chipStall/model.ts';
import { ChipStall } from '../../src/world/chipStall/ChipStall.ts';
import { InteractRouter } from '../../src/world/InteractRouter.ts';
import type { Selection } from '../../src/world/Selection.ts';
import { CHIP_AWNING, CHIP_COUNTER, CHIP_WINDOW } from '../../src/world/chipStall/dimensions.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';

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
/** One of each, so that it is known when seen. */
const LABELLED = Object.fromEntries(TOPPINGS.map((which) => [which, realBottles.sauceBottle(which)])) as unknown as Record<Topping, BufferGeometry>;
const sauceBottles: typeof realBottles = { sauceBottle: (which) => LABELLED[which] };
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

/** She comes to it, and a press cuts the hello short. */
const come = async (): Promise<void> => {
  stall.view.open();
  await run(0.1);
  stall.view.hurry();
  await run(0.3);
};
/** All five there at once, and nothing on the chips. */
const bareWithSauces = (when: string): void => {
  expect(stall.view.zones().map(({ id }) => id).sort(), when).toEqual(['ketchup', 'mayo', 'salt', 'spicy', 'take'].map((one) => `stall-chips:${one}`));
  expect(stall.sauces.squeezes, when).toEqual([]);
  expect(stall.sauces.triangles, when).toBe(0);
};
const build = (): void => {
  stall = new ChipStall({ ownedBy: () => undefined } as unknown as Physics);
  stall.serveWith((_, __, squeezes) => given.push(squeezes));
};

beforeEach(async () => {
  given = [];
  clock = 10;
  build();
  await come();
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

it('one carton and the visit is over, and every visit after is the same: a bare carton, and the sauces by it', async () => {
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
  for (let visit = 1; visit <= 4; visit += 1) {
    await come();
    bareWithSauces(`visit ${visit}`);
    put('mayo');
    put('salt');
    await run(3);
    expect(stall.sauces.triangles, `visit ${visit}: on the chips`).toBeGreaterThan(100);
    done();
    await run(2);
    expect(given).toHaveLength(visit);
    expect(given.at(-1)).toEqual(['mayo', 'salt']);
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
    expect(given).toHaveLength(visit);
  }
});

it('leaving before she takes them takes nothing, and the next carton is bare', async () => {
  put('ketchup');
  await run(2);
  stall.view.close();
  await run(1);
  expect(given).toEqual([]);
  await come();
  bareWithSauces('back again');
  put('ketchup');
  await run(2);
  expect(stall.sauces.triangles).toBeGreaterThan(100);
});

it('saved and loaded, the same', async () => {
  put('ketchup');
  done();
  await run(2);
  expect(given).toHaveLength(1);
  gameStore.hydrate(JSON.parse(JSON.stringify({ v: 2, at: 0, purchases: 0, game: { collection: gameStore.get().collection }, flags: {} })) as Parameters<typeof gameStore.hydrate>[0]);
  stall.dispose();
  build();
  await come();
  bareWithSauces('after loading');
});

it('presses too many as she comes do not take it bare, and a sauce asked for then is put on', async () => {
  stall.view.close();
  await run(1);
  await come();
  expect(carton().actions!()).toEqual([]);
  put('spicy');
  expect(stall.sauces.squeezes).toEqual(['spicy']);
  await run(3);
  done();
  await run(2);
  expect(given).toEqual([['spicy']]);
});

it('before their labels are here the bottles stand there all the same, and do all they do', async () => {
  stall.dispose();
  let here = (_: typeof sauceBottles): void => undefined;
  const load = vi.spyOn(SAUCE_BOTTLES, 'load').mockReturnValue(new Promise((done) => (here = done)));
  build();
  await come();
  await run(1);
  bareWithSauces('no labels yet');
  put('mayo');
  await run(0.4);
  onceEach('no labels yet');
  here(sauceBottles);
  await run(1);
  load.mockRestore();
  onceEach('labels');
  done();
  await run(2);
  expect(given).toEqual([['mayo']]);
});

const HOME = { ketchup: -0.605, mayo: -0.875, spicy: -1.115, salt: -0.385 } as const satisfies Record<Topping, number>;
const TOP = CHIP_WINDOW.sill + 0.02;
const BACK = CHIP_COUNTER.front - 0.3;
const cornersOf = (shape: BufferGeometry, to: Matrix4): string[] => {
  const { position } = shape.attributes;
  return Array.from({ length: position!.count }, (_, i) => new Vector3().fromBufferAttribute(position!, i).applyMatrix4(to).toArray().map((v) => Math.round(v * 1000 + 0.137)).join());
};
/** All that is drawn at the stall: where each sauce and the salt is, once for each time it is there. */
function drawnAt(): Record<Topping, Vector3[]> {
  stall.group.updateWorldMatrix(true, true);
  const into = stall.group.matrixWorld.clone().invert();
  const found: Record<Topping, Vector3[]> = { ketchup: [], mayo: [], spicy: [], salt: [] };
  stall.group.traverseVisible((node) => {
    if (!(node instanceof Mesh)) return;
    const own = into.clone().multiply(node.matrixWorld);
    let felt: Set<string> | null = null;
    for (const which of TOPPINGS) {
      for (const shape of [chipStallModel.simpleBottle(which), LABELLED[which]]) {
        if (node.geometry === shape) found[which].push(new Vector3().setFromMatrixPosition(own));
        else if (node.name === 'chips-counter') {
          const home = new Vector3(HOME[which], TOP, BACK);
          felt ??= new Set(cornersOf(node.geometry as BufferGeometry, own));
          if (cornersOf(shape, new Matrix4().setPosition(home)).every((corner) => felt!.has(corner))) found[which].push(home);
        }
      }
    }
  });
  return found;
}
function onceEach(when: string): Record<Topping, Vector3> {
  const all = drawnAt();
  expect(TOPPINGS.map((which) => `${all[which].length} ${which}`), when).toEqual(TOPPINGS.map((which) => `1 ${which}`));
  return Object.fromEntries(TOPPINGS.map((which) => [which, all[which][0]!])) as Record<Topping, Vector3>;
}
const awayFromHome = (at: Record<Topping, Vector3>): Topping[] => TOPPINGS.filter((which) => at[which].distanceTo(new Vector3(HOME[which], TOP, BACK)) > 0.002);

it('the sauces and the salt stand on the counter all the time, each once: before she comes, all through her visit, and after', async () => {
  stall.dispose();
  build();
  expect(awayFromHome(onceEach('nobody has ever come'))).toEqual([]);
  let last = onceEach('nobody has ever come');
  const seen = new Set<Topping>();
  /** Frame by frame: each there once, and none gone further than a hand carries it. */
  const watch = async (seconds: number, when: string): Promise<void> => {
    for (let t = 0; t < seconds; t += FRAME) {
      await run(FRAME / 2);
      const now = onceEach(`${when}, ${t.toFixed(2)} s`);
      for (const which of TOPPINGS) expect(now[which].distanceTo(last[which]), `${which} jumped: ${when}, ${t.toFixed(2)} s`).toBeLessThan(0.2);
      for (const which of awayFromHome(now)) seen.add(which);
      last = now;
    }
  };
  await watch(0.2, 'nobody there');
  stall.view.open();
  await watch(0.5, 'the hello');
  stall.view.hurry();
  await watch(0.8, 'choosing');
  expect([...seen], 'moved before any was asked for').toEqual([]);
  for (const which of TOPPINGS) {
    put(which);
    await watch(1.6, `using the ${which}`);
  }
  expect([...seen].sort(), 'picked up').toEqual([...TOPPINGS].sort());
  expect(awayFromHome(last), 'not put back').toEqual([]);
  done();
  await watch(1.5, 'the chips handed over');
  stall.view.close();
  await watch(1.5, 'she has gone');
  expect(awayFromHome(last)).toEqual([]);
  // Left with one in the air.
  await come();
  last = onceEach('back again');
  put('spicy');
  await watch(0.4, 'the second visit');
  expect(awayFromHome(last)).toEqual(['spicy']);
  stall.view.close();
  await watch(1.5, 'left in the middle');
  expect(awayFromHome(last)).toEqual([]);
  // At rest it is all one draw.
  const draws: string[] = [];
  stall.group.getObjectByName('chips-counter')!.parent!.traverseVisible((node) => node instanceof Mesh && draws.push(node.name));
  expect(draws).toEqual(['chips-counter']);
});

it('they stand on the counter itself, clear of each other and of its edges, where she cannot reach', () => {
  const counter = stall.group.getObjectByName('chip-stall:box')!;
  stall.group.updateWorldMatrix(true, true);
  const ray = new Raycaster();
  for (const which of TOPPINGS) {
    const r = BOTTLE_ROUND[which];
    for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]] as const) {
      const from = stall.group.localToWorld(new Vector3(HOME[which] + dx, TOP + 0.5, BACK + dz));
      ray.set(from, stall.group.localToWorld(new Vector3(HOME[which] + dx, TOP, BACK + dz)).sub(from).normalize());
      expect(ray.intersectObject(counter)[0]?.distance, `under the ${which} at ${dx}, ${dz}`).toBeCloseTo(0.5, 3);
    }
  }
  const row = [...TOPPINGS].sort((a, b) => HOME[a] - HOME[b]);
  row.slice(1).forEach((which, i) => expect(HOME[which] - BOTTLE_ROUND[which] - HOME[row[i]!] - BOTTLE_ROUND[row[i]!], `${row[i]} to ${which}`).toBeGreaterThan(0.02));
  // No room for her on the counter, under the awning; and the solid counter's front is further out than any of them.
  expect(CHIP_AWNING.top - CHIP_AWNING.drop - TOP).toBeLessThan(KID_HEIGHT);
  expect(BACK + Math.max(...TOPPINGS.map((which) => BOTTLE_ROUND[which]))).toBeLessThan(CHIP_COUNTER.front - 0.1);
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

type Triangle = readonly number[];
/** Its triangles, each its corners' places and colour, in the frame `to` gives. */
function trianglesOf(shape: BufferGeometry, to = new Matrix4()): Triangle[] {
  const { position, color } = shape.attributes;
  const all: number[][] = [];
  const at = new Vector3();
  const drawn = shape.index ? Math.min(shape.index.count, shape.drawRange.count) : position!.count;
  for (let i = 0; i < drawn; i += 1) {
    const corner = shape.index ? shape.index.getX(i) : i;
    if (i % 3 === 0) all.push([color!.getX(corner), color!.getY(corner), color!.getZ(corner)]);
    all.at(-1)!.push(...at.fromBufferAttribute(position!, corner).applyMatrix4(to).toArray());
  }
  return all;
}
const inOrder = (all: readonly Triangle[], places = 9): string[] => all.map((one) => one.map((v) => (Math.abs(v) < 1e-6 ? 0 : v).toFixed(places)).join()).sort();
/** From a chip she holds back to where it stood. */
const stoodAt = CHIPS.map(({ at, to }) => new Matrix4().compose(new Vector3(...to), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...at).sub(new Vector3(...to)).normalize()), new Vector3(1, 1, 1))); // flat-ok: in its own frame
const MIXES = ['', 'k', 'a', 'kmsa', 'aakmmsaka', 'kmskmskmskmsaaaaaaaa'];

it.each(MIXES)('the carton in her hands is the one on the counter, corner for corner: "%s"', async (mix) => {
  for (const one of squeezesFrom(mix)) put(one);
  await run(12);
  const sauce = stall.group.getObjectByName('chips-sauce') as Mesh;
  const counter = sauce.parent!.children.flatMap((mesh) => trianglesOf((mesh as Mesh).geometry));
  done();
  await run(1.5);
  expect(given.map((one) => one.join())).toEqual([squeezesFrom(mix).join()]);
  const { stages } = makerOf('chips.plain')!.food('chips.plain', given[0]!);
  expect(counter.length).toBeGreaterThan(100);
  expect(inOrder(trianglesOf(stages[0]!))).toEqual(inOrder(counter));
});

it.each(MIXES)('each chip goes with what landed on it, and there is nothing else: "%s"', (mix) => {
  const { stages, picks } = makerOf('chips.plain')!.food('chips.plain', squeezesFrom(mix));
  const plain = makerOf('chips.plain')!.food('chips.plain', []).picks!;
  CHIPS.forEach((_, i) => {
    const gone = trianglesOf(picks!.whole[i]!, stoodAt[i]);
    // 4 places: there and back again.
    expect(inOrder([...trianglesOf(stages[i + 1]!), ...gone], 4).length).toBe(trianglesOf(stages[i]!).length);
    const near = (a: Triangle, b: Triangle): boolean => a.every((v, k) => Math.abs(v - b[k]!) < 1e-5);
    const before = trianglesOf(stages[i]!);
    for (const one of [...trianglesOf(stages[i + 1]!), ...gone]) {
      const at = before.findIndex((other) => near(one, other));
      expect(at, `chip ${i}: a piece that was not in the carton`).toBeGreaterThanOrEqual(0);
      before.splice(at, 1);
    }
    expect(before, `chip ${i}: pieces that went nowhere`).toHaveLength(0);
    // What a bite leaves is some of what there was.
    const whole = inOrder(trianglesOf(picks!.whole[i]!));
    const left = inOrder(trianglesOf(picks!.bitten[i]!)).slice();
    const half = new Set(inOrder(trianglesOf(plain.bitten[i]!)));
    for (const one of left.filter((corner) => !half.has(corner))) expect(whole).toContain(one);
    if (mix !== '') expect(left.length).toBeLessThanOrEqual(whole.length);
  });
  // On the last there is only what is on the carton.
  const paper = trianglesOf(stages.at(-1)!).flatMap((one) => [one[4]!, one[7]!, one[10]!]);
  expect(Math.max(...paper), 'metres up').toBeLessThan(CARTON.high + 0.04);
});

it('what she chose is on it, and nothing she did not', () => {
  const shape = new SauceShape();
  shape.lay(['ketchup', 'mayo', 'spicy']);
  expect(saucesIn(shape.loose())).toEqual(new Set(SAUCES));
  const { stages, picks } = makerOf('chips.plain')!.food('chips.plain', ['mayo', 'spicy']);
  expect(picks!.hot).toBe(true);
  expect(saucesIn(stages[0]!)).toEqual(new Set(['mayo', 'spicy']));
  for (const one of picks!.whole) expect(saucesIn(one).size, 'on each chip').toBeGreaterThan(0);
});

it('the sauce lies on the chips: none in the air, and what goes with a chip is on it', () => {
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
  const { picks } = makerOf('chips.plain')!.food('chips.plain', squeezesFrom('kmskmskmsk'));
  // In a chip's own frame it is along +Y.
  picks!.whole.forEach((one, i) => {
    const { position } = one.attributes;
    for (let k = 0; k < position!.count; k += 1) {
      expect(distance(at.fromBufferAttribute(position!, k), new Vector3(), new Vector3(0, CHIP.long, 0)), `metres from the middle of chip ${i}`).toBeLessThan(0.11);
    }
  });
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
  const corners = (squeezes: Squeezes): number => {
    shape.lay(squeezes);
    return shape.loose().getAttribute('position')?.count ?? 0;
  };
  const bare = corners([]);
  const once = corners(['salt']);
  expect(once).toBeGreaterThan(bare);
  expect(corners(['salt', 'salt'])).toBeGreaterThan(once);
  expect(corners(['mayo', 'salt'])).toBeGreaterThan(corners(['mayo']));
  shape.lay(new Array<Topping>(SHAKES).fill('salt'));
  const whose = new Set(shape.owners());
  expect(whose.has(ON_THE_CARTON), 'on the carton itself').toBe(false);
  expect(whose.size, 'chips with some').toBeGreaterThanOrEqual(5);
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
        const v = ((px - a.x) * (c.y - a.y) - (c.x - a.x) * (py - a.y)) / twice; // flat-ok: in its own frame
        const w = ((b.x - a.x) * (py - a.y) - (px - a.x) * (b.y - a.y)) / twice; // flat-ok: in its own frame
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

it('in her hands, as she holds it, each thing she put on is seen from the front', () => {
  const food = makerOf('chips.plain')!.food('chips.plain', squeezesFrom('kmsa'));
  const places = newChipPlaces();
  const meal = newChipMeal();
  chipsAt(food, food.picks!, 0.1, meal);
  const kid = new CharacterModel({ skin: 0xd99b6c, hair: 0x7a4a2a, outfit: 0xe58fb0, outfitArms: 0xe58fb0, shoe: 0x7a5cc0 }, { seasonalHat: false });
  poseChips(kid, food, meal, places);
  const shape = food.stages[0]!.clone().applyMatrix4(new Matrix4().compose(new Vector3(), places.turn, new Vector3().setScalar(food.size)));
  const seen = seenFromTheFront(shape);
  const areas = Object.entries({ ...SAUCE_COLOURS, salt: SALT_COLOUR }).map(([name, colour]) => [name, seen.get(new Color(colour).getHexString()) ?? 0] as const);
  // 235 points of a phone to a metre there, as measured: 25 of them, and 8 of salt.
  for (const [name, area] of areas) expect(area, `${name}, mm2: ${JSON.stringify(areas)}`).toBeGreaterThan(name === 'salt' ? 145 : 450);
});
