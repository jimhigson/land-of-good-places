import '../../scripts/headless-canvas.mjs';
import { Color, Group, Mesh, type MeshToonMaterial } from 'three';
import { expect, it } from 'vitest';
import '../../src/art/models/foods.ts';
import '../../src/art/models/chipStall.ts';
import { squeezesFrom } from '../../src/art/models/saucePlan.ts';
import { flushedSkin } from '../../src/art/style/faces.ts';
import { CharacterModel } from '../../src/entities/CharacterModel.ts';
import { EarSteam, STEAMS } from '../../src/entities/EarSteam.ts';
import { Eating } from '../../src/entities/Eating.ts';
import { FADES, RISES, STAYS } from '../../src/entities/SpicyFace.ts';
import { selfieTaken } from '../../src/selfie/redSelfie.ts';
import { gameStore, RED_SELFIE_SECRET, SECRETS, SPARKLY_SELFIE_SECRET } from '../../src/state/index.ts';

/**
 * Jim, 28 December 2026: *"if they have spicy on them ... the character's
 * face should go red, no matter if anything else is also on them"*, *"fill up on
 * the face per-bite"*, and *"make steam come out of her ears"*.
 */
const FRAME = 1 / 30;
const SKINS = { darkest: 0x4a2c1d, middling: 0xb87b50, lightest: 0xffe3cf };

function child(skin: number) {
  const kid = new CharacterModel({ skin, hair: 0x7a4a2a, outfit: 0xe58fb0, outfitArms: 0xe58fb0, shoe: 0x7a5cc0 }, { seasonalHat: false });
  const eating = new Eating(() => kid, { quiet: true });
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
  return { kid, eating, look, run, meal, step, puffs };
}

it.each([['spicy alone', 's'], ['with all the others', 'kmsa'], ['first', 'skkmma'], ['last', 'kmaas'], ['many', 'ssssss']])('%s: red by a share for each bite, all of her at the last, and as she was after', (_, sauces) => {
  const { eating, look, run, meal } = child(SKINS.middling);
  const before = look();
  const levels = meal(sauces);
  expect(levels).toHaveLength(12);
  levels.forEach((level, i) => expect(level, `before bite ${i + 1}: ${levels.map((one) => one.toFixed(3)).join(' ')}`).toBeCloseTo(i / 12, 5));
  run(RISES);
  expect(eating.spicy.red).toBe(1);
  expect(look()).not.toBe(before);
  run(STAYS - RISES - 1);
  expect(eating.spicy.red, 'still').toBe(1);
  run(2 + RISES + FADES);
  expect(eating.spicy.red).toBe(0);
  expect(look(), 'her very own colours').toBe(before);
});

it.each(['', 'k', 'kmkma', 'aaa'])('not with "%s"', (sauces) => {
  const { look, run, meal, puffs } = child(SKINS.middling);
  const before = look();
  expect(Math.max(...meal(sauces))).toBe(0);
  run(1.2);
  expect(puffs()).toHaveLength(0);
  expect(look()).toBe(before);
});

it('called away half way: red as far as it was, as long as any, with no steam', () => {
  const { eating, look, run, meal, step, puffs } = child(SKINS.middling);
  const before = look();
  meal('s', 6);
  run(RISES);
  const at = eating.spicy.level;
  expect(at).toBeCloseTo(0.5, 5);
  step(false);
  run(STAYS - 1);
  expect(eating.spicy.red, 'still').toBeCloseTo(at, 5);
  run(1);
  let was = eating.spicy.red;
  for (let t = 0; t < FADES + 0.2; t += FRAME) {
    step();
    if (eating.spicy.level > 0) expect(eating.spicy.level, 'no higher and no lower').toBeCloseTo(at, 5);
    expect(eating.spicy.red).toBeLessThanOrEqual(was);
    was = eating.spicy.red;
    expect(puffs()).toHaveLength(0);
  }
  expect(was).toBe(0);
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
  for (let t = 0; t < STEAMS; t += 0.2) {
    run(0.2);
    most = Math.max(most, puffs().length);
  }
  expect(most).toBeGreaterThan(4);
  expect(most).toBeLessThan(20);
  run(1.5);
  expect(puffs()).toHaveLength(0);
  expect(eating.spicy.red, 'and red for longer').toBe(1);
});

const found = (): number => gameStore.get().collection[RED_SELFIE_SECRET]?.count ?? 0;
const load = (collection: Record<string, unknown>): void => gameStore.hydrate({ v: 2, at: 0, purchases: 0, game: { collection }, flags: {} } as unknown as Parameters<typeof gameStore.hydrate>[0]);

it('the secret is a selfie with a red face: not eating them, nor any other selfie', () => {
  expect(SECRETS.some(({ id }) => id === RED_SELFIE_SECRET)).toBe(true);
  load({});
  const { eating, run, meal } = child(SKINS.middling);
  selfieTaken(eating.spicy);
  expect(found(), 'a face as ever').toBe(0);
  meal('kma');
  selfieTaken(eating.spicy);
  expect(found(), 'no spicy on them').toBe(0);
  meal('s');
  run(1);
  expect(found(), 'eaten, and no photo').toBe(0);
  run(STAYS - 3);
  for (let i = 0; i < 2; i += 1) selfieTaken(eating.spicy);
  expect(found(), 'a minute on, once').toBe(1);
  const saved = JSON.parse(JSON.stringify(gameStore.get().collection)) as Record<string, unknown>;
  load({});
  expect(found()).toBe(0);
  load(saved);
  expect(found(), 'in the save').toBe(1);
});

it.each([[3, 0], [5, 0], [6, 1], [9, 1]])('left after %i bites of twelve: %i', (bites, secrets) => {
  load({});
  const { eating, run, meal, step } = child(SKINS.middling);
  meal('s', bites);
  run(RISES);
  step(false);
  run(20);
  selfieTaken(eating.spicy);
  expect(found()).toBe(secrets);
});

it('faded, it is no red face', () => {
  load({});
  const { eating, run, meal } = child(SKINS.middling);
  meal('s');
  run(RISES + STAYS + FADES * 0.7);
  selfieTaken(eating.spicy);
  expect(found()).toBe(0);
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

it('finds the secret of fireworks in the sky of a selfie only with some in it', () => {
  const sparkly = (): number => gameStore.get().collection[SPARKLY_SELFIE_SECRET]?.count ?? 0;
  expect(SECRETS.some(({ id }) => id === SPARKLY_SELFIE_SECRET)).toBe(true);
  selfieTaken(null);
  selfieTaken({ isRed: true }, false);
  expect(sparkly()).toBe(0);
  selfieTaken(null, true);
  selfieTaken(null, true);
  expect(sparkly()).toBe(1);
});
