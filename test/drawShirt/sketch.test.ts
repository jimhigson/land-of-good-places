import { describe, expect, it } from 'vitest';
import { Sketch } from '../../src/drawShirt/Sketch.ts';
import { drawingColours } from '../../src/art/models/drawnShirt.ts';
import { apart, STANDS_OUT, standsOutOn } from '../../src/drawShirt/standsOut.ts';
import {
  BARE, blankDrawing, DRAWING_H, DRAWING_W, isBlank, MOST_COLOURS, MOST_PACKED, packDrawing, readDesigns, unpackDrawing, type Drawing,
} from '../../src/state/shirtDrawing.ts';

const at = (drawing: Drawing, x: number, y: number): number => drawing[y * DRAWING_W + x]!;
const count = (drawing: Drawing, colour: number): number => drawing.filter((square) => square === colour).length;

describe('drawing on a T-shirt', () => {
  it('a dot is round, and its size is the brush', () => {
    const sketch = new Sketch(null);
    sketch.line(50, 50, 50, 50, 9, 4);
    expect(count(sketch.drawing, 4) / (Math.PI * 81)).toBeCloseTo(1, 1);
    expect([at(sketch.drawing, 57, 50), at(sketch.drawing, 57, 57)]).toEqual([4, BARE]);
  });
  it('a line has no gaps and says which part it changed', () => {
    const sketch = new Sketch(null);
    const patch = sketch.line(10.3, 20.7, 190.1, 80.2, 1.7, 3)!;
    for (let i = 0; i <= 500; i += 1) {
      expect(at(sketch.drawing, Math.floor(10.3 + (179.8 * i) / 500), Math.floor(20.7 + (59.5 * i) / 500))).toBe(3);
    }
    sketch.drawing.forEach((square, i) => {
      if (square === BARE) return;
      const [x, y] = [i % DRAWING_W, Math.floor(i / DRAWING_W)];
      expect(x >= patch.x && x < patch.x + patch.w && y >= patch.y && y < patch.y + patch.h).toBe(true);
    });
  });
  it('goes off the edge and comes back without harm', () => {
    const sketch = new Sketch(null);
    expect(sketch.line(-50, -50, -30, -40, 4, 3)).toBeNull();
    sketch.line(-20, 50, 300, 50, 4, 3);
    expect(sketch.drawing.length).toBe(DRAWING_W * DRAWING_H);
    expect([at(sketch.drawing, 0, 50), at(sketch.drawing, DRAWING_W - 1, 50), at(sketch.drawing, 0, 60)]).toEqual([3, 3, BARE]);
  });
  it('a fill stays inside what is drawn round it', () => {
    const sketch = new Sketch(null);
    for (const [a, b, c, d] of [[20, 20, 60, 20], [60, 20, 60, 60], [60, 60, 20, 60], [20, 60, 20, 20]] as const) sketch.line(a, b, c, d, 1.7, 2);
    expect(sketch.fill(40, 40, 7)).not.toBeNull();
    expect([at(sketch.drawing, 40, 40), at(sketch.drawing, 20, 20), at(sketch.drawing, 80, 40), at(sketch.drawing, 0, 0)]).toEqual([7, 2, BARE, BARE]);
    expect(sketch.fill(40, 40, 7)).toBeNull();
    expect(sketch.fill(-1, 40, 7)).toBeNull();
    sketch.fill(0, 0, 9);
    expect(count(sketch.drawing, BARE)).toBe(0);
  });
  it('a stamp leaves what is round its picture', () => {
    const sketch = new Sketch(null);
    sketch.fill(0, 0, 5);
    sketch.stamp({ w: 2, h: 2, squares: Uint8Array.of(1, BARE, BARE, 2) }, 11, 11);
    expect([at(sketch.drawing, 10, 10), at(sketch.drawing, 11, 10), at(sketch.drawing, 11, 11)]).toEqual([1, 5, 2]);
    sketch.stamp({ w: 2, h: 2, squares: Uint8Array.of(1, 1, 1, 3) }, 0, 0);
    expect(at(sketch.drawing, 0, 0)).toBe(3);
  });
  it('goes back and forward again, and starting again can be taken back', () => {
    const sketch = new Sketch(null);
    const seen = [sketch.drawing.slice()];
    for (const x of [30, 60, 90]) {
      sketch.begin();
      sketch.line(x, 30, x, 60, 4, 6);
      seen.push(sketch.drawing.slice());
    }
    expect(sketch.startAgain()).toBe(true);
    expect(isBlank(sketch.drawing)).toBe(true);
    expect(sketch.startAgain()).toBe(false);
    for (const before of [...seen].reverse()) {
      expect(sketch.undo()).toBe(true);
      expect(sketch.drawing).toEqual(before);
    }
    expect(sketch.undo()).toBe(false);
    for (const after of seen.slice(1)) {
      expect(sketch.redo()).toBe(true);
      expect(sketch.drawing).toEqual(after);
    }
    sketch.begin();
    sketch.line(5, 5, 5, 5, 2, 1);
    expect(sketch.canRedo).toBe(false);
  });
  it('a touch that draws nothing is no step to undo', () => {
    const sketch = new Sketch(null);
    sketch.begin();
    sketch.line(-50, 5, -40, 5, 3, 1);
    expect([sketch.end(), sketch.canUndo]).toEqual([false, false]);
    sketch.begin();
    sketch.line(50, 5, 40, 5, 3, 1);
    expect([sketch.end(), sketch.canUndo]).toEqual([true, true]);
  });
  it('a palm taken back is no step to undo', () => {
    const sketch = new Sketch(null);
    sketch.begin();
    sketch.line(30, 30, 30, 30, 9, 1);
    sketch.takeBack();
    expect([isBlank(sketch.drawing), sketch.canUndo]).toEqual([true, false]);
  });
});

describe('a drawing packed for the save', () => {
  const noise = (): Drawing => {
    let seed = 7;
    return blankDrawing().map(() => ((seed = (seed * 48271) % 2147483647) % (MOST_COLOURS + 1)));
  };
  it('comes back the same, whatever it is', () => {
    const sketch = new Sketch(null);
    sketch.fill(0, 0, MOST_COLOURS);
    for (let i = 1; i < 30; i += 1) sketch.line(i * 7, 10 + i, 200 - i * 5, 90 - i * 2, 1 + (i % 9), i);
    for (const drawing of [sketch.drawing, noise(), new Sketch(sketch.drawing).drawing.fill(3)]) {
      const packed = packDrawing(drawing);
      expect(packed.length).toBeLessThanOrEqual(MOST_PACKED);
      expect(unpackDrawing(packed)).toEqual(drawing);
    }
    expect(packDrawing(sketch.drawing).length).toBeLessThan(6000);
    expect(packDrawing(noise()).length).toBe(MOST_PACKED);
  });
  it('is nothing at all when nothing is drawn', () => {
    expect(packDrawing(blankDrawing())).toBe('');
    expect(unpackDrawing('')).toBeNull();
  });
  it('is no drawing when it is damaged, and never an error', () => {
    const sketch = new Sketch(null);
    sketch.line(20, 20, 180, 90, 6, 5);
    const good = packDrawing(sketch.drawing);
    const bad = [good.slice(0, -5), good.slice(1), `9${good.slice(1)}`, `${good.slice(0, 40)}!!${good.slice(42)}`, good + good, 'x'.repeat(MOST_PACKED * 20), null, 7, {}, []];
    for (const each of bad) expect(unpackDrawing(each)).toBeNull();
    for (let i = 1; i < good.length; i += 1) {
      const nudged = unpackDrawing(good.slice(0, i) + (good[i] === 'A' ? 'B' : 'A') + good.slice(i + 1));
      if (nudged) expect([nudged.length, nudged.every((square) => square <= MOST_COLOURS)]).toEqual([DRAWING_W * DRAWING_H, true]);
    }
    expect(readDesigns([bad[0], good, 7, good])).toEqual(['', good, '']);
    expect(readDesigns('nonsense')).toBeUndefined();
  });
});

/** The numbers in every saved drawing: add at the end, never move one. */
it('the colours keep their numbers', () => {
  expect(drawingColours().map(({ label }) => label)).toEqual([
    'Plum', 'White', 'Grey', 'Dark grey', 'Black', 'Red', 'Coral', 'Pink', 'Pale pink', 'Rose', 'Orange', 'Yellow', 'Pale yellow', 'Lime',
    'Green', 'Dark green', 'Mint', 'Sky', 'Blue', 'Dark blue', 'Lilac', 'Purple', 'Porcelain', 'Honey', 'Caramel', 'Sienna', 'Umber', 'Espresso',
  ]);
  expect(drawingColours().length).toBeLessThanOrEqual(MOST_COLOURS);
  expect(new Set(drawingColours().map(({ colour }) => colour)).size).toBe(drawingColours().length);
});

describe('the colour her brush begins with', () => {
  it('shows on a shirt of any colour', () => {
    let worst = Infinity;
    for (let r = 0; r <= 255; r += 15) for (let g = 0; g <= 255; g += 15) for (let b = 0; b <= 255; b += 15) {
      const cloth = (r << 16) | (g << 8) | b;
      worst = Math.min(worst, apart(drawingColours()[standsOutOn(cloth) - 1]!.colour, cloth));
    }
    expect(worst).toBeGreaterThanOrEqual(STANDS_OUT);
  });
  it('is never the cloth it is on', () => {
    const labels = drawingColours().map(({ colour }) => drawingColours()[standsOutOn(colour) - 1]!.label);
    expect(new Set(labels).size).toBeGreaterThan(1);
    drawingColours().forEach(({ label }, i) => expect(labels[i]).not.toBe(label));
  });
});
