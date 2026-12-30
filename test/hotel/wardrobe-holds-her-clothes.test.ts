import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';

const HEADLESS_CANVAS = '../../scripts/headless-canvas.mjs';
await import(/* @vite-ignore */ HEADLESS_CANVAS);
const { wardrobeGoods } = await import('../../scripts/lib/wardrobeFill.mts');
const { createWardrobe } = await import('../../src/art/models/wardrobe.ts');
const { HAT_KINDS } = await import('../../src/art/models/hats.ts');
const { SHOE_KINDS, SHIRT_KINDS } = await import('../../src/state/types.ts');

/**
 * **The clothes in her wardrobe are the game's own.** They are cut and stood
 * into `wardrobe.glb` when it is made, so one that has changed since would
 * hang there as it was: each is made again here and must be the one in the file.
 */
const corners = (shape: BufferGeometry): number[] => Array.from(shape.getAttribute('position').array, (value) => Math.round(value * 1e4));

describe('her wardrobe', () => {
  const parts = new Map(createWardrobe(2).pieces.map(({ name, geometry }) => [name, geometry]));
  const goods = wardrobeGoods();

  it('has every hat, every shoe and every shirt picture there is', () => {
    const has = [...parts.keys()].map((name) => name.replace(/ \d+$/, ''));
    expect(has.length).toBeGreaterThan(25);
    for (const kind of HAT_KINDS) expect(has).toContain(`hat ${kind}`);
    for (const kind of SHOE_KINDS) expect(has).toContain(`shoe ${kind}`);
    // Her own drawing is no picture of the game's: it is on her, and on the easel at the T-shirt stall.
    for (const kind of [...SHIRT_KINDS, 'lionesses']) if (kind !== 'mine') expect(has).toContain(`shirt ${kind}`);
  });

  it("holds the game's own hats, shoes and bags as they are now", () => {
    expect(goods.length).toBeGreaterThan(15);
    for (const { name, geometry } of goods) {
      const kept = parts.get(name);
      expect(kept, `${name} is in wardrobe.glb: run pnpm run sculpt:wardrobe`).toBeDefined();
      expect(corners(kept!), `${name} has changed: run pnpm run sculpt:wardrobe`).toEqual(corners(geometry));
    }
  });
});
