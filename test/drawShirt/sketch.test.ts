import { describe, expect, it } from 'vitest';
import { Sketch } from '../../src/drawShirt/Sketch.ts';
import { SHIRT_DRAWINGS } from '../../src/world/building/shops/shirtDrawings.ts';
import { CHEST, shirtSquares } from '../../src/art/models/drawnShirt.ts';
import { drawingColours } from '../../src/art/models/drawnShirt.ts';
import { apart, STANDS_OUT, standsOutOn } from '../../src/drawShirt/standsOut.ts';
import {
  BARE, blankDrawing, CHEST_SQUARES, DRAWING_H, DRAWING_W, hasBack, isBlank, MOST_COLOURS, MOST_PACKED, packDrawing, readDesigns, SIDE_H, unpackDrawing, type Drawing,
} from '../../src/state/shirtDrawing.ts';

const at = (drawing: Drawing, x: number, y: number): number => drawing[y * DRAWING_W + x]!;
const SHIRT = shirtSquares();
/** The middle of her front. */
const [CX, CY] = [198, 90];
const count = (drawing: Drawing, colour: number): number => drawing.filter((square) => square === colour).length;

describe('drawing on a T-shirt', () => {
  it('a dot is round, and its size is the brush', () => {
    const sketch = new Sketch(null);
    sketch.line(150, 90, 150, 90, 9, 4);
    expect(count(sketch.drawing, 4) / (Math.PI * 81)).toBeCloseTo(1, 1);
    expect([at(sketch.drawing, 157, 90), at(sketch.drawing, 157, 97)]).toEqual([4, BARE]);
  });
  it('a line has no gaps and says which part it changed', () => {
    const sketch = new Sketch(null);
    const patch = sketch.line(110.3, 60.7, 290.1, 120.2, 1.7, 3)!;
    for (let i = 0; i <= 500; i += 1) {
      expect(at(sketch.drawing, Math.floor(110.3 + (179.8 * i) / 500), Math.floor(60.7 + (59.5 * i) / 500))).toBe(3);
    }
    sketch.drawing.forEach((square, i) => {
      if (square === BARE) return;
      const [x, y] = [i % DRAWING_W, Math.floor(i / DRAWING_W)];
      expect(x >= patch.x && x < patch.x + patch.w && y >= patch.y && y < patch.y + patch.h).toBe(true);
    });
  });
  it('goes over all of the shirt, sleeve to sleeve, and nowhere else', () => {
    const sketch = new Sketch(null);
    expect(sketch.line(-50, -50, -30, -40, 4, 3)).toBeNull();
    sketch.line(-20, 70, 420, 70, 4, 3);
    expect([at(sketch.drawing, 6, 70), at(sketch.drawing, 65, 70), at(sketch.drawing, CX, 70), at(sketch.drawing, 389, 70)]).toEqual([3, 3, 3, 3]);
    // Between a sleeve and the hem there is no shirt, and in a corner of the drawing there is none.
    sketch.line(30, 140, 30, 140, 3, 3);
    sketch.line(0, 0, 0, 0, 5, 3);
    for (const patch of [[1.7, 1], [9.5, 2]] as const) for (let y = 0; y < SIDE_H; y += 7) sketch.line(-9, y, 405, y + 5, patch[0], patch[1]);
    sketch.drawing.forEach((square, i) => square !== BARE && expect(SHIRT[i]).toBe(1));
    expect(sketch.drawing.length).toBe(DRAWING_W * DRAWING_H);
  });
  it('a fill stays inside what is drawn round it, and on the shirt', () => {
    const sketch = new Sketch(null);
    for (const [a, b, c, d] of [[120, 60, 160, 60], [160, 60, 160, 100], [160, 100, 120, 100], [120, 100, 120, 60]] as const) sketch.line(a, b, c, d, 1.7, 2);
    expect(sketch.fill(140, 80, 7)).not.toBeNull();
    expect([at(sketch.drawing, 140, 80), at(sketch.drawing, 120, 60), at(sketch.drawing, 180, 80), at(sketch.drawing, 0, 0)]).toEqual([7, 2, BARE, BARE]);
    expect(sketch.fill(140, 80, 7)).toBeNull();
    expect(sketch.fill(-1, 40, 7)).toBeNull();
    expect(sketch.fill(30, 140, 7)).toBeNull();
    // Sleeves, rim and hem and all.
    sketch.fill(CX, CY, 9);
    for (let i = 0; i < SHIRT.length; i += 1) if ((sketch.drawing[i] !== BARE) !== (SHIRT[i] === 1)) throw new Error(`square ${i % DRAWING_W}, ${Math.floor(i / DRAWING_W)}`);
    expect(hasBack(sketch.drawing)).toBe(false);
  });
  it('a stamp leaves what is round its picture, and what is off the shirt', () => {
    const sketch = new Sketch(null);
    sketch.fill(CX, CY, 5);
    sketch.stamp({ w: 2, h: 2, squares: Uint8Array.of(1, BARE, BARE, 2) }, 111, 91);
    expect([at(sketch.drawing, 110, 90), at(sketch.drawing, 111, 90), at(sketch.drawing, 111, 91)]).toEqual([1, 5, 2]);
    sketch.stamp({ w: 40, h: 40, squares: new Uint8Array(1600).fill(3) }, 30, 135);
    expect([at(sketch.drawing, 30, 120), at(sketch.drawing, 30, 140)]).toEqual([3, BARE]);
  });
  it('the back is another side, with all of its own', () => {
    const sketch = new Sketch(null);
    sketch.line(CX, CY, CX, CY, 9, 4);
    const front = sketch.drawing.slice();
    sketch.side = 1;
    sketch.begin();
    sketch.line(20, 60, 20, 60, 9, 6);
    sketch.end();
    expect([at(sketch.drawing, 20, 60), at(sketch.drawing, 20, 60 + SIDE_H), at(sketch.drawing, CX, CY)]).toEqual([BARE, 6, 4]);
    expect(hasBack(sketch.drawing)).toBe(true);
    // Back a step from the front: she is turned to where it was.
    sketch.side = 0;
    sketch.undo();
    expect([sketch.side, sketch.drawing]).toEqual([1, front]);
    sketch.redo();
    // Starting again is of the side she sees.
    sketch.startAgain();
    expect(sketch.drawing).toEqual(front);
    expect(sketch.startAgain()).toBe(false);
  });
  it('goes back and forward again, and starting again can be taken back', () => {
    const sketch = new Sketch(null);
    const seen = [sketch.drawing.slice()];
    for (const x of [130, 160, 190]) {
      sketch.begin();
      sketch.line(x, 60, x, 90, 4, 6);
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
    sketch.line(CX, CY, CX, CY, 2, 1);
    expect(sketch.canRedo).toBe(false);
  });
  it('a touch that draws nothing is no step to undo', () => {
    const sketch = new Sketch(null);
    sketch.begin();
    sketch.line(-50, 5, -40, 5, 3, 1);
    expect([sketch.end(), sketch.canUndo]).toEqual([false, false]);
    sketch.begin();
    sketch.line(150, 60, 140, 60, 3, 1);
    expect([sketch.end(), sketch.canUndo]).toEqual([true, true]);
  });
  it('a palm taken back is no step to undo', () => {
    const sketch = new Sketch(null);
    sketch.begin();
    sketch.line(CX, CY, CX, CY, 9, 1);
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
    for (const side of [0, 1] as const) {
      sketch.side = side;
      sketch.fill(CX, CY, MOST_COLOURS);
      for (let i = 1; i < 30; i += 1) sketch.line(i * 13, 20 + i * 2, 380 - i * 9, 170 - i * 4, 1 + (i % 9), i);
    }
    for (const drawing of [sketch.drawing, noise(), new Sketch(sketch.drawing).drawing.fill(3)]) {
      const packed = packDrawing(drawing);
      expect(packed.length).toBeLessThanOrEqual(MOST_PACKED);
      expect(unpackDrawing(packed)).toEqual(drawing);
    }
    expect(packDrawing(sketch.drawing).length).toBeLessThan(16_000);
    expect(packDrawing(noise()).length).toBe(MOST_PACKED);
  });
  it('is nothing at all when nothing is drawn', () => {
    expect(packDrawing(blankDrawing())).toBe('');
    expect(unpackDrawing('')).toBeNull();
  });
  it('is no drawing when it is damaged, and never an error', () => {
    const sketch = new Sketch(null);
    sketch.line(20, 60, 280, 130, 6, 5);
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
  it('from when only her chest was drawn on is where it was', () => {
    const [old] = SHIRT_DRAWINGS;
    expect(old![0]).toBe('1');
    const drawing = unpackDrawing(old)!;
    const { x, y, w, h } = CHEST_SQUARES;
    let drawn = 0;
    drawing.forEach((square, i) => {
      if (square === BARE) return;
      drawn += 1;
      const [column, row] = [i % DRAWING_W, Math.floor(i / DRAWING_W)];
      expect(column >= x && column < x + w && row >= y && row < y + h).toBe(true);
      expect(SHIRT[i]).toBe(1);
    });
    expect(drawn).toBeGreaterThan(500);
    // As it is on her: its corner is where it was printed when it was all there was.
    expect([CHEST.top, CHEST.high, CHEST.wide]).toEqual([expect.closeTo(0.705, 9), expect.closeTo(0.26, 9), expect.closeTo(0.52, 9)]);
    // …and it is kept, as whatever it is saved as next.
    expect(readDesigns([old])).toEqual([old, '', '']);
    expect(unpackDrawing(packDrawing(drawing))).toEqual(drawing);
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
