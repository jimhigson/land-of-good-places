import { Raycaster, Vector3, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { CHEST, DRAWN } from '../../src/art/models/drawnShirt.ts';
import { createKid } from '../../src/art/models/kid.ts';
import { FLAT, onHer, openDrawing, shirtSquares, WORN_CHEST, WORN_H, WORN_W, wornDrawing } from '../../src/art/models/shirtCut.ts';
import { fitShirt } from '../../src/drawShirt/fit.ts';
import { blankDrawing, CHEST_SQUARES, DRAWING_W, packDrawing, SIDE_H } from '../../src/state/shirtDrawing.ts';

/** How much wider than tall one square of a drawing is, printed this big. */
const square = (wide: number, high: number): number => wide / DRAWING_W / (high / SIDE_H);

describe('the shirt she draws on is an ordinary T-shirt', () => {
  it.each([[370, 350], [430, 330], [700, 640], [1100, 420], [120, 900]])('never stretched, in %d by %d', (wide, high) => {
    const shirt = fitShirt(wide, high);
    // To half a square over all of it.
    expect(Math.abs(square(shirt.wide, shirt.high) - 1)).toBeLessThan(0.006);
    expect(shirt.wide / shirt.high).toBeCloseTo(FLAT.wide / FLAT.high, 6);
    expect(shirt.wide).toBeLessThan(wide);
    expect(shirt.high).toBeLessThan(high);
    // As large as fits: one way or the other it is full.
    expect(Math.max(shirt.wide / wide, shirt.high / high)).toBeGreaterThan(0.9);
  });
});

const SIDES = [['front', 0], ['back', 1]] as const;
const ONE = DRAWING_W * SIDE_H;

/** A drawing on one side of what `at` says, seen on her. */
function printed(side: 0 | 1, at: (x: number, y: number) => number): Uint8Array {
  const drawing = blankDrawing();
  const on = shirtSquares();
  for (let y = 0; y < SIDE_H; y += 1) for (let x = 0; x < DRAWING_W; x += 1) if (on[y * DRAWING_W + x]) drawing[side * ONE + y * DRAWING_W + x] = at(x, y);
  return onHer(drawing)[side]!;
}
/** The size on her, and the middle, of a ring this big drawn there. */
function ring(side: 0 | 1, cx: number, cy: number, r: number): { wide: number; high: number; x: number; y: number } {
  const seen = printed(side, (x, y) => (Math.abs(Math.hypot(x - cx, y - cy) - r) < 2 ? 5 : 0));
  let [left, right, top, bottom] = [WORN_W, 0, WORN_H, 0];
  seen.forEach((colour, i) => {
    if (!colour) return;
    const [x, y] = [i % WORN_W, Math.floor(i / WORN_W)];
    [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
  });
  return { wide: right - left + 1, high: bottom - top + 1, x: (left + right) / 2, y: (top + bottom) / 2 };
}

/** The parts of her that are her shirt, and what of a drawing is on each place on them, from the front or from behind. */
const kid = createKid({});
kid.root.updateMatrixWorld(true);
const SHIRT = ['torso', 'collar', 'hem', 'arm-upper-l', 'arm-upper-r'];
const parts = [...SHIRT, 'hand-l', 'hand-r'].map((name) => kid.root.getObjectByName(name) as Mesh);
const ray = new Raycaster();
function* places(side: 0 | 1): Generator<number> {
  const z = side === 0 ? 1 : -1;
  // Over the rim it is under her head.
  for (let y = 14; y < WORN_H; y += 4) {
    for (let x = 2; x < WORN_W; x += 4) {
      ray.set(new Vector3(((x + 0.5) / WORN_W - 0.5) * DRAWN.wide * z, DRAWN.top - ((y + 0.5) / WORN_H) * DRAWN.high, 3 * z), new Vector3(0, 0, -z));
      const [hit] = ray.intersectObjects(parts, false);
      if (hit && SHIRT.includes(hit.object.name)) yield y * WORN_W + x;
    }
  }
}

describe('what she draws is on her', () => {
  it.each(SIDES)('as she drew it in the middle of her %s, and a little flatter towards the hem', (_, side) => {
    const chest = ring(side, DRAWING_W / 2, 112, 36);
    expect(chest.wide / chest.high).toBeGreaterThan(0.97);
    expect(chest.wide / chest.high).toBeLessThan(1.07);
    expect(Math.abs(chest.x - (WORN_W - 1) / 2)).toBeLessThan(1);
    // In the middle of her chest, where a drawing of only that was.
    expect(Math.abs(chest.y - (WORN_CHEST.y + CHEST_SQUARES.h / 2))).toBeLessThan(8);
    const hem = ring(side, DRAWING_W / 2, 260, 20);
    process.stderr.write(`a ring on her ${_}: ${chest.wide} by ${chest.high}, at the hem ${hem.wide} by ${hem.high}\n`);
    expect(hem.wide / hem.high).toBeLessThan(3.5);
  });
  it.each(SIDES)('all over her %s, with no bare place', (_, side) => {
    const seen = printed(side, () => 5);
    let [all, bare] = [0, 0];
    for (const at of places(side)) {
      all += 1;
      if (seen[at] !== 5) bare += 1;
    }
    expect(all).toBeGreaterThan(3000);
    expect(bare).toBe(0);
  });
  it.each(SIDES)('and nothing on the %s is left off', (_, side) => {
    // Every piece of the shirt, sixteen squares each way, is to be seen somewhere.
    const on = shirtSquares();
    const missing: string[] = [];
    const across = (step: 'x' | 'y') => {
      const seen = printed(side, (x, y) => 1 + ((step === 'x' ? x : y) >> 4));
      return [...places(side)].map((at) => seen[at]! - 1);
    };
    const [xs, ys] = [across('x'), across('y')];
    const found = new Set(xs.map((x, i) => `${x},${ys[i]}`));
    for (let y = 0; y < SIDE_H >> 4; y += 1) {
      for (let x = 0; x < DRAWING_W >> 4; x += 1) {
        let whole = true;
        for (let i = 0; i < 256; i += 1) whole &&= on[((y << 4) + (i >> 4)) * DRAWING_W + (x << 4) + (i & 15)] === 1;
        if (whole && !found.has(`${x},${y}`)) missing.push(`${x},${y}`);
      }
    }
    expect(missing).toEqual([]);
  });
  it('a line from sleeve to sleeve goes on level across the seams', () => {
    for (const row of [60, 75, 88]) {
      const seen = printed(0, (_, y) => (Math.abs(y - row) < 3 ? 5 : 0));
      const at = Array.from({ length: 360 }, (_, i) => {
        // Higher than this there is no sleeve.
        const rows = Array.from({ length: WORN_H }, (_, y) => y).filter((y) => y >= 24 && seen[y * WORN_W + 18 + i]);
        return rows.reduce((sum, y) => sum + y, 0) / rows.length;
      });
      process.stderr.write(`level at ${row}: ${Math.min(...at)} to ${Math.max(...at)}\n`);
      expect(Math.max(...at) - Math.min(...at)).toBeLessThan(7);
      for (let i = 1; i < at.length; i += 1) expect(Math.abs(at[i]! - at[i - 1]!)).toBeLessThan(1.6);
    }
  });
});

describe('a drawing from when only her chest was drawn on', () => {
  const { w, h } = CHEST_SQUARES;
  /** `1`'s own: flat, five bits a square. A bar across, one down, and a frame. */
  const at = (x: number, y: number): number => (y > 40 && y < 50 ? 3 : x > 60 && x < 70 ? 5 : x < 4 || x >= w - 4 || y < 4 || y >= h - 4 ? 2 : 0);
  const bits = Array.from({ length: w * h }, (_, i) => at(i % w, Math.floor(i / w)).toString(2).padStart(5, '0')).join('');
  const bytes = Uint8Array.from({ length: bits.length / 8 }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8), 2));
  const old = `1${btoa('\0' + String.fromCharCode(...bytes))}`;
  it('is on her where it was, to the square', () => {
    // In body metres, as it was printed when it was all there was.
    expect([CHEST.top, CHEST.high, CHEST.wide]).toEqual([expect.closeTo(0.705, 9), expect.closeTo(0.26, 9), expect.closeTo(0.52, 9)]);
    const worn = wornDrawing(old)!;
    expect(worn).toHaveLength(1);
    worn[0]!.forEach((colour, i) => {
      const [x, y] = [(i % WORN_W) - WORN_CHEST.x, Math.floor(i / WORN_W) - WORN_CHEST.y];
      if (colour !== (x >= 0 && x < w && y >= 0 && y < h ? at(x, y) : 0)) throw new Error(`${x},${y} is ${colour}`);
    });
  });
  it('and nearly so once she has drawn on it again', () => {
    const worn = wornDrawing(old)![0]!;
    const again = wornDrawing(packDrawing(openDrawing(old)!))![0]!;
    // Nothing further from where it was than two squares.
    let far = 0;
    worn.forEach((colour, i) => {
      if (!colour) return;
      for (let y = -2; y <= 2; y += 1) for (let x = -2; x <= 2; x += 1) if (again[i + y * WORN_W + x] === colour) return;
      far += 1;
    });
    expect(far / worn.filter(Boolean).length).toBeLessThan(0.01);
  });
});
