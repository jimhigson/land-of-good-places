import { describe, expect, it } from 'vitest';
import { DRAWN } from '../../src/art/models/drawnShirt.ts';
import { FLAT, FLAT_DRAWN } from '../../src/art/models/shirts.ts';
import { fitShirt } from '../../src/drawShirt/fit.ts';
import { DRAWING_H, DRAWING_W } from '../../src/state/shirtDrawing.ts';

/** How much wider than tall one square of a drawing is, printed this big. */
const square = (wide: number, high: number): number => wide / DRAWING_W / (high / DRAWING_H);

describe('a circle she draws is a circle', () => {
  it('on her, and on the picture of her shirt', () => {
    expect(square(DRAWN.wide, DRAWN.high)).toBeCloseTo(1, 6);
    expect(square(FLAT_DRAWN.wide, FLAT_DRAWN.high)).toBeCloseTo(1, 6);
  });
  it('and all of it is on the body of the picture', () => {
    const [left, right] = [50, 294];
    expect(FLAT.body).toContain(`${right} 34V`);
    expect(FLAT_DRAWN.x).toBeGreaterThanOrEqual(left);
    expect(FLAT_DRAWN.x + FLAT_DRAWN.wide).toBeLessThanOrEqual(right);
    expect(FLAT_DRAWN.x - left).toBeCloseTo(right - FLAT_DRAWN.x - FLAT_DRAWN.wide, 6);
  });
  it.each([[370, 350], [430, 330], [700, 640], [1100, 420], [120, 900]])('and where she draws it, and the shirt there is the shirt on its button, in %d by %d', (wide, high) => {
    const shirt = fitShirt(wide, high);
    expect(square(shirt.area.wide, shirt.area.high)).toBeCloseTo(1, 6);
    expect(shirt.wide / shirt.high).toBeCloseTo(FLAT.wide / FLAT.high, 6);
    expect(shirt.wide).toBeLessThan(wide);
    expect(shirt.high).toBeLessThan(high);
    // As large as fits: one way or the other it is full.
    expect(Math.max(shirt.wide / wide, shirt.high / high)).toBeGreaterThan(0.9);
  });
});
