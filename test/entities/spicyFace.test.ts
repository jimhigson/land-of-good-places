import '../../scripts/headless-canvas.mjs';
import { Color, Mesh, type MeshToonMaterial } from 'three';
import { expect, it } from 'vitest';
import '../../src/art/models/foods.ts';
import '../../src/art/models/chipStall.ts';
import { squeezesFrom } from '../../src/art/models/saucePlan.ts';
import { flushedSkin } from '../../src/art/style/faces.ts';
import { CharacterModel } from '../../src/entities/CharacterModel.ts';
import { Eating } from '../../src/entities/Eating.ts';
import { FADES, RISES, STAYS } from '../../src/entities/SpicyFace.ts';

/**
 * Jim, 28 December 2026: *"if they have spicy on them, after eating the
 * character's face should go red, no matter if anything else is also on them"*.
 */
const FRAME = 1 / 30;
const SKINS = { darkest: 0x4a2c1d, middling: 0xb87b50, lightest: 0xffe3cf };

function child(skin: number) {
  const kid = new CharacterModel({ skin, hair: 0x7a4a2a, outfit: 0xe58fb0, outfitArms: 0xe58fb0, shoe: 0x7a5cc0 }, { seasonalHat: false });
  const eating = new Eating(() => kid, { quiet: true });
  const colours = new Map<string, MeshToonMaterial>();
  kid.root.traverse((part) => {
    if (part instanceof Mesh && (part.material as MeshToonMaterial).color) colours.set(`${part.name} ${colours.size}`, part.material as MeshToonMaterial);
  });
  const look = (): string => [...colours].map(([name, { color }]) => `${name}: ${color.toArray().join()}`).join('\n');
  /** Seconds, or till she has done. */
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += FRAME) eating.update(FRAME, true);
  };
  const meal = (sauces: string, redAlready = false): void => {
    eating.start('chips.plain', undefined, squeezesFrom(sauces));
    while (eating.active) {
      if (!redAlready) expect(eating.spicy.red, 'not while there are chips left').toBeLessThan(1);
      eating.update(FRAME, true);
    }
  };
  return { eating, look, run, meal };
}

it.each([['spicy alone', 's'], ['with all the others', 'kmsa'], ['first', 'skkmma'], ['last', 'kmaas'], ['many', 'ssssss']])('%s: her face goes red, stays so, and is as it was after', (_, sauces) => {
  const { eating, look, run, meal } = child(SKINS.middling);
  const before = look();
  meal(sauces);
  run(RISES);
  expect(eating.spicy.red).toBe(1);
  expect(look()).not.toBe(before);
  run(STAYS - RISES - 2);
  expect(eating.spicy.red, 'still').toBe(1);
  run(2 + RISES + FADES + 0.5);
  expect(eating.spicy.red).toBe(0);
  expect(look(), 'her very own colours').toBe(before);
});

it.each(['', 'k', 'kmkma', 'aaa'])('not with "%s"', (sauces) => {
  const { eating, look, run, meal } = child(SKINS.middling);
  const before = look();
  meal(sauces);
  run(RISES + 1);
  expect(eating.spicy.red).toBe(0);
  expect(look()).toBe(before);
});

it('more of them starts it afresh, no redder', () => {
  const { eating, look, run, meal } = child(SKINS.middling);
  const before = look();
  meal('s');
  run(2);
  const once = look();
  meal('sss', true);
  // A meal is nearly as long as the red: once more while it is all still there.
  eating.spicy.start();
  run(2);
  expect(look()).toBe(once);
  run(STAYS + FADES);
  expect(look()).toBe(before);
  expect(eating.spicy.red).toBe(0);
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
