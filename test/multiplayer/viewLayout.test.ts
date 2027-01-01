import { describe, expect, it } from 'vitest';
import { bufferRect, halves, isWhole, layoutViews, sameRequest, splitAxis, type BufferRect, type ViewRect } from '../../src/game/views/ViewLayout';

const area = (rect: ViewRect): number => rect.width * rect.height;

/** Every pixel of a `width` by `height` canvas is in exactly one of `rects`. */
function covers(rects: readonly ViewRect[], width: number, height: number): boolean {
  const seen = new Uint8Array(width * height);
  for (const { x, y, width: w, height: h } of rects) {
    for (let j = y; j < y + h; j += 1) for (let i = x; i < x + w; i += 1) {
      if (i < 0 || j < 0 || i >= width || j >= height) return false;
      seen[i + j * width]! += 1;
    }
  }
  return seen.every((count) => count === 1);
}

/** Where the screen's pictures go: `game/views/ViewLayout.ts`. */
describe('view layout', () => {
  it('gives one player the whole canvas', () => {
    const layout = layoutViews(1280, 720, { kind: 'one' });
    expect(layout.views).toEqual([{ x: 0, y: 0, width: 1280, height: 720 }]);
    expect(layout.maps).toEqual([null]);
    expect(layout.split).toBeNull();
  });

  it('splits two players left and right on a landscape screen, player one on the left', () => {
    const layout = layoutViews(1280, 720, { kind: 'two' });
    expect(layout.split).toBe('columns');
    expect(layout.views).toEqual([
      { x: 0, y: 0, width: 640, height: 720 },
      { x: 640, y: 0, width: 640, height: 720 },
    ]);
    expect(layout.maps).toEqual([null, null]);
  });

  it('splits two players top and bottom on a portrait screen, player one on top', () => {
    const layout = layoutViews(720, 1280, { kind: 'two' });
    expect(layout.split).toBe('rows');
    expect(layout.views).toEqual([
      { x: 0, y: 0, width: 720, height: 640 },
      { x: 0, y: 640, width: 720, height: 640 },
    ]);
  });

  it('splits on the larger axis, and a square screen side by side', () => {
    expect(splitAxis(1000, 999)).toBe('columns');
    expect(splitAxis(999, 1000)).toBe('rows');
    expect(splitAxis(800, 800)).toBe('columns');
  });

  it('divides only the half of the player whose map is open, on the other axis, her picture first', () => {
    const wide = layoutViews(1280, 720, { kind: 'two', maps: [false, true] });
    expect(wide.views).toEqual([
      { x: 0, y: 0, width: 640, height: 720 },
      { x: 640, y: 0, width: 640, height: 360 },
    ]);
    expect(wide.maps).toEqual([null, { x: 640, y: 360, width: 640, height: 360 }]);

    const tall = layoutViews(720, 1280, { kind: 'two', maps: [true, false] });
    expect(tall.views).toEqual([
      { x: 0, y: 0, width: 360, height: 640 },
      { x: 0, y: 640, width: 720, height: 640 },
    ]);
    expect(tall.maps).toEqual([{ x: 360, y: 0, width: 360, height: 640 }, null]);
  });

  it('divides both halves when both maps are open', () => {
    const layout = layoutViews(1280, 720, { kind: 'two', maps: [true, true] });
    expect(layout.views).toEqual([
      { x: 0, y: 0, width: 640, height: 360 },
      { x: 640, y: 0, width: 640, height: 360 },
    ]);
    expect(layout.maps).toEqual([
      { x: 0, y: 360, width: 640, height: 360 },
      { x: 640, y: 360, width: 640, height: 360 },
    ]);
  });

  it('gives a merged picture the whole canvas', () => {
    const layout = layoutViews(1280, 720, { kind: 'merged' });
    expect(layout.views).toEqual([{ x: 0, y: 0, width: 1280, height: 720 }]);
    expect(layout.split).toBeNull();
  });

  it('covers every pixel once, at sizes that do not halve evenly', () => {
    for (const [width, height] of [[1281, 719], [719, 1281], [3, 2], [1, 1], [2, 5], [101, 101]] as const) {
      for (const maps of [[false, false], [true, false], [false, true], [true, true]] as const) {
        const layout = layoutViews(width, height, { kind: 'two', maps });
        const all = [...layout.views, ...layout.maps.filter((map): map is ViewRect => map !== null)];
        expect(covers(all, width, height), `${width}x${height} maps ${maps.join()}`).toBe(true);
      }
    }
  });

  it('gives the odd pixel to the second part', () => {
    const [first, second] = halves({ x: 10, y: 20, width: 7, height: 4 }, 'columns');
    expect(first).toEqual({ x: 10, y: 20, width: 3, height: 4 });
    expect(second).toEqual({ x: 13, y: 20, width: 4, height: 4 });
    const [top, bottom] = halves({ x: 10, y: 20, width: 7, height: 5 }, 'rows');
    expect(top).toEqual({ x: 10, y: 20, width: 7, height: 2 });
    expect(bottom).toEqual({ x: 10, y: 22, width: 7, height: 3 });
  });

  it('never gives a canvas of no size', () => {
    const layout = layoutViews(0, 0, { kind: 'one' });
    expect(area(layout.views[0]!)).toBe(1);
  });

  it('knows two requests for the same thing', () => {
    expect(sameRequest({ kind: 'one' }, { kind: 'one' })).toBe(true);
    expect(sameRequest({ kind: 'one' }, { kind: 'merged' })).toBe(false);
    expect(sameRequest({ kind: 'two' }, { kind: 'two', maps: [false, false] })).toBe(true);
    expect(sameRequest({ kind: 'two', maps: [true, false] }, { kind: 'two', maps: [false, true] })).toBe(false);
  });

  it('knows the whole canvas from a part of it', () => {
    expect(isWhole({ x: 0, y: 0, width: 1280, height: 720 }, 1280, 720)).toBe(true);
    expect(isWhole({ x: 0, y: 0, width: 640, height: 720 }, 1280, 720)).toBe(false);
    expect(isWhole({ x: 640, y: 0, width: 640, height: 720 }, 1280, 720)).toBe(false);
  });
});

/** The same rectangles in the drawing buffer's pixels, from its bottom-left corner. */
describe('view rectangles in the drawing buffer', () => {
  const out = (): BufferRect => ({ x: 0, y: 0, width: 0, height: 0 });

  it('is the whole buffer for the whole canvas, at any pixel ratio', () => {
    for (const ratio of [1, 1.25, 1.5, 2, 3]) {
      const [bw, bh] = [Math.floor(1281 * ratio), Math.floor(719 * ratio)];
      expect(bufferRect({ x: 0, y: 0, width: 1281, height: 719 }, 1281, 719, bw, bh, out())).toEqual({ x: 0, y: 0, width: bw, height: bh });
    }
  });

  it('measures up from the bottom: the top half of the page is the upper half of the buffer', () => {
    const { views } = layoutViews(720, 1280, { kind: 'two' });
    expect(bufferRect(views[0]!, 720, 1280, 720, 1280, out())).toEqual({ x: 0, y: 640, width: 720, height: 640 });
    expect(bufferRect(views[1]!, 720, 1280, 720, 1280, out())).toEqual({ x: 0, y: 0, width: 720, height: 640 });
  });

  it('leaves no pixel between two views and draws none twice, at every pixel ratio the governor uses', () => {
    for (const [width, height] of [[1280, 720], [1281, 719], [719, 1281], [393, 852], [852, 393]] as const) {
      for (const ratio of [1, 1.25, 1.5, 2, 3]) {
        const [bw, bh] = [Math.floor(width * ratio), Math.floor(height * ratio)];
        for (const maps of [[false, false], [true, false], [true, true]] as const) {
          const layout = layoutViews(width, height, { kind: 'two', maps });
          const all = [...layout.views, ...layout.maps.filter((map): map is ViewRect => map !== null)];
          // Turned back the right way up to be counted as page rectangles are.
          const inBuffer = all.map((rect) => {
            const b = bufferRect(rect, width, height, bw, bh, out());
            return { x: b.x, y: bh - b.y - b.height, width: b.width, height: b.height };
          });
          expect(covers(inBuffer, bw, bh), `${width}x${height} at ${ratio} maps ${maps.join()}`).toBe(true);
        }
      }
    }
  });
});
