import '../../scripts/headless-canvas.mjs';
import { Color, Group, Mesh, type MeshToonMaterial } from 'three';
import { expect, it } from 'vitest';
import '../../src/art/models/foods.ts';
import '../../src/art/models/chipStall.ts';
import { squeezesFrom } from '../../src/art/models/saucePlan.ts';
import { flushedSkin } from '../../src/art/style/faces.ts';
import { CharacterModel } from '../../src/entities/CharacterModel.ts';
import { EarSteam } from '../../src/entities/EarSteam.ts';
import { Eating } from '../../src/entities/Eating.ts';
import { FADES, RISES, STAYS } from '../../src/entities/SpicyFace.ts';
import { discoverSecret, gameStore, SECRETS } from '../../src/state/index.ts';

/**
 * Jim, 28 December 2026: *"if they have spicy on them ... the character's
 * face should go red, no matter if anything else is also on them"*, *"fill up on
 * the face per-bite"*, and *"make steam come out of her ears"*.
 */
const FRAME = 1 / 30;
const SKINS = { darkest: 0x4a2c1d, middling: 0xb87b50, lightest: 0xffe3cf };

function child(skin: number) {
  const kid = new CharacterModel({ skin, hair: 0x7a4a2a, outfit: 0xe58fb0, outfitArms: 0xe58fb0, shoe: 0x7a5cc0 }, { seasonalHat: false });
  let finished = 0;
  const eating = new Eating(() => kid, { quiet: true, onHot: () => (finished += 1) });
  const steam = new EarSteam();
  const world = new Group();
  world.add(kid.root);
  const colours = new Map<string, MeshToonMaterial>();
  kid.root.traverse((part) => {
    if (part instanceof Mesh && (part.material as MeshToonMaterial).color) colours.set(`${part.name} ${colours.size}`, part.material as MeshToonMaterial);
  });
  const look = (): string => [...colours].map(([name, { color }]) => `${name}: ${color.toArray().join()}`).join('\n');
  const puffs = () => steam.root.children.filter(({ visible }) => visible);
  const step = (can = true): void => {
    eating.update(FRAME, can);
    steam.update(FRAME, eating.spicy.since, kid, world);
  };
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += FRAME) step();
  };
  /** How high it is just before each bite, and before the end; `until`: she is called away after so many. */
  const meal = (sauces: string, until = Infinity): number[] => {
    const levels: number[] = [];
    eating.start('chips.plain', (bitten) => (bites = bitten), squeezesFrom(sauces));
    let bites = 0;
    while (eating.active && bites < until) {
      const [before, level] = [bites, eating.spicy.level];
      step();
      if (bites !== before) levels.push(level);
      // What is left of the last time has gone by the second bite.
      if (bites > 1 && bites < 12) expect(puffs(), 'steam before the last bite').toHaveLength(0);
    }
    return levels;
  };
  return { kid, eating, look, run, meal, step, puffs, finished: () => finished };
}

it.each([['spicy alone', 's'], ['with all the others', 'kmsa'], ['first', 'skkmma'], ['last', 'kmaas'], ['many', 'ssssss']])('%s: red by a share for each bite, all of her at the last, and as she was after', (_, sauces) => {
  const { eating, look, run, meal, finished } = child(SKINS.middling);
  const before = look();
  const levels = meal(sauces);
  expect(levels).toHaveLength(12);
  levels.forEach((level, i) => expect(level, `before bite ${i + 1}: ${levels.map((one) => one.toFixed(3)).join(' ')}`).toBeCloseTo(i / 12, 5));
  run(RISES);
  expect(eating.spicy.red).toBe(1);
  expect(finished()).toBe(1);
  expect(look()).not.toBe(before);
  run(STAYS - RISES - 1);
  expect(eating.spicy.red, 'still').toBe(1);
  run(2 + RISES + FADES);
  expect(eating.spicy.red).toBe(0);
  expect(look(), 'her very own colours').toBe(before);
});

it.each(['', 'k', 'kmkma', 'aaa'])('not with "%s"', (sauces) => {
  const { look, run, meal, finished, puffs } = child(SKINS.middling);
  const before = look();
  expect(Math.max(...meal(sauces))).toBe(0);
  run(1.2);
  expect(puffs()).toHaveLength(0);
  expect(finished()).toBe(0);
  expect(look()).toBe(before);
});

it('called away half way: it fades from where it was, with no steam, and she has not finished them', () => {
  const { eating, look, run, meal, step, finished, puffs } = child(SKINS.middling);
  const before = look();
  meal('s', 6);
  run(RISES);
  const at = eating.spicy.level;
  expect(at).toBeCloseTo(0.5, 5);
  step(false);
  let was = eating.spicy.red;
  for (let t = 0; t < FADES + 0.2; t += FRAME) {
    step();
    if (eating.spicy.level > 0) expect(eating.spicy.level, 'no higher and no lower').toBeCloseTo(at, 5);
    expect(eating.spicy.red).toBeLessThanOrEqual(was);
    was = eating.spicy.red;
    expect(puffs()).toHaveLength(0);
  }
  expect(was).toBe(0);
  expect(finished()).toBe(0);
  expect(look()).toBe(before);
});

it('more of them while she is red: from nothing again, and never redder', () => {
  const { eating, look, run, meal } = child(SKINS.middling);
  const before = look();
  meal('s');
  run(2);
  const levels = meal('sss');
  expect(levels[0], 'the first bite').toBe(0);
  expect(levels[6]).toBeCloseTo(0.5, 5);
  run(RISES);
  expect(eating.spicy.red).toBe(1);
  run(STAYS + FADES + 0.5);
  expect(look()).toBe(before);
});

it('steam out of both ears once she is red all over, a few puffs at a time, and none left after', () => {
  const { kid, eating, run, meal, puffs } = child(SKINS.middling);
  meal('s');
  run(RISES + 0.5);
  expect(eating.spicy.level).toBe(1);
  kid.root.updateMatrixWorld(true);
  const sides = puffs().map(({ position }) => Math.sign(kid.head.worldToLocal(position.clone()).x));
  expect(new Set(sides), 'both sides of her head').toEqual(new Set([-1, 1]));
  for (const { position } of puffs()) expect(Math.abs(kid.head.worldToLocal(position.clone()).x), 'metres from the middle of her head').toBeGreaterThan(0.5);
  let most = 0;
  for (let t = 0; t < STAYS; t += 0.2) {
    run(0.2);
    most = Math.max(most, puffs().length);
  }
  expect(most).toBeGreaterThan(4);
  expect(most).toBeLessThan(20);
  run(FADES + 1.5);
  expect(puffs()).toHaveLength(0);
});

it('the secret is found once, by finishing them, and is in the save', () => {
  const found = (): number => gameStore.get().collection['secret.spicyChips']?.count ?? 0;
  expect(SECRETS.some(({ id }) => id === 'secret.spicyChips')).toBe(true);
  expect(found()).toBe(0);
  for (let i = 0; i < 2; i += 1) discoverSecret('secret.spicyChips');
  expect(found()).toBe(1);
  const saved = JSON.parse(JSON.stringify(gameStore.get().collection)) as Record<string, unknown>;
  const load = (collection: Record<string, unknown>): void => gameStore.hydrate({ v: 2, at: 0, purchases: 0, game: { collection }, flags: {} } as unknown as Parameters<typeof gameStore.hydrate>[0]);
  load({});
  expect(found(), 'an old save has not found it').toBe(0);
  load(saved);
  expect(found()).toBe(1);
});

it.each(Object.entries(SKINS))('red reads on the %s skin', (_, skin) => {
  const own = new Color(skin);
  const red = flushedSkin(own, new Color());
  const hsl = { h: 0, s: 0, l: 0 };
  red.getHSL(hsl);
  expect(Math.min(hsl.h, 1 - hsl.h), 'its hue is red').toBeLessThan(0.06);
  expect(hsl.s).toBeGreaterThan(0.5);
  expect(Math.hypot(red.r - own.r, red.g - own.g, red.b - own.b), 'far from her own').toBeGreaterThan(0.2);
});
