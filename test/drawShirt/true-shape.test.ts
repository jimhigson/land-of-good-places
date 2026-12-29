import { Raycaster, Vector3, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { DRAWN, shirtSquares } from '../../src/art/models/drawnShirt.ts';
import { createKid } from '../../src/art/models/kid.ts';
import { fitShirt } from '../../src/drawShirt/fit.ts';
import { DRAWING_W, SIDE_H } from '../../src/state/shirtDrawing.ts';

/** How much wider than tall one square of a drawing is, printed this big. */
const square = (wide: number, high: number): number => wide / DRAWING_W / (high / SIDE_H);

describe('a circle she draws is a circle', () => {
  it('on her', () => {
    expect(square(DRAWN.wide, DRAWN.high)).toBeCloseTo(1, 6);
  });
  it.each([[370, 350], [430, 330], [700, 640], [1100, 420], [120, 900]])('and where she draws it, in %d by %d', (wide, high) => {
    const shirt = fitShirt(wide, high);
    expect(square(shirt.wide, shirt.high)).toBeCloseTo(1, 6);
    expect(shirt.wide).toBeLessThan(wide);
    expect(shirt.high).toBeLessThan(high);
    // As large as fits: one way or the other it is full.
    expect(Math.max(shirt.wide / wide, shirt.high / high)).toBeGreaterThan(0.9);
  });
});

/** The shirt on the drawing screen against the shirt she wears, seen from in front of her and from behind. */
describe('the shirt she draws on is the shirt she wears', () => {
  const kid = createKid({});
  kid.root.updateMatrixWorld(true);
  const SHIRT = ['torso', 'collar', 'hem', 'arm-upper-l', 'arm-upper-r'];
  const parts = [...SHIRT, 'hand-l', 'hand-r'].map((name) => kid.root.getObjectByName(name) as Mesh);
  const ray = new Raycaster();
  it.each([['front', 1], ['back', -1]] as const)('from the %s', (_, z) => {
    const on = shirtSquares();
    let both = 0;
    const only = { screen: 0, her: 0 };
    for (let y = 2; y < SIDE_H; y += 4) {
      for (let x = 2; x < DRAWING_W; x += 4) {
        ray.set(new Vector3(((x + 0.5) / DRAWING_W - 0.5) * DRAWN.wide * z, DRAWN.top - ((y + 0.5) / SIDE_H) * DRAWN.high, 3 * z), new Vector3(0, 0, -z));
        const [hit] = ray.intersectObjects(parts, false);
        // Over the rim it is under her head.
        const worn = !!hit && SHIRT.includes(hit.object.name) && y > 12;
        const drawn = on[y * DRAWING_W + x] === 1 && y > 12;
        // Her hands hide the ends of the hem.
        if (hit && !SHIRT.includes(hit.object.name) && y > 130) continue;
        if (worn && drawn) both += 1;
        else if (worn) only.her += 1;
        else if (drawn) only.screen += 1;
      }
    }
    process.stderr.write(`the shirt from the ${_}: ${both} places on both, ${only.her} only on her, ${only.screen} only on the screen\n`);
    expect(both).toBeGreaterThan(3000);
    expect(only.her / both).toBeLessThan(0.02);
    expect(only.screen / both).toBeLessThan(0.02);
  });
});
