import { PerspectiveCamera, Vector2, Vector3, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import type { Engine } from '../../src/core/Engine';
import type { IsoCamera } from '../../src/core/IsoCamera';
import type { FrameContext } from '../../src/core/types';
import { GameViews, viewDetailByCanvas, viewsAsked } from '../../src/game/views/GameViews';
import { RenderView } from '../../src/game/views/RenderView';
import { layoutViews } from '../../src/game/views/ViewLayout';

/** A follow camera as a view uses one: it is resized, and drawn through. */
function follow(): IsoCamera & { size: [number, number] } {
  const stub = {
    camera: new PerspectiveCamera(),
    size: [0, 0] as [number, number],
    resize(width: number, height: number) {
      stub.size = [width, height];
    },
  };
  return stub as unknown as IsoCamera & { size: [number, number] };
}

/**
 * The renderer as far as a view aims it. three multiplies what it is given by
 * the pixel ratio and then **rounds** each number (`setViewport`), or
 * **floors** it when a render target is unbound again: both are kept here.
 */
function renderer(width: number, height: number, ratio: number) {
  const seen = { viewport: [0, 0, 0, 0], scissor: [0, 0, 0, 0], scissorTest: false };
  const fake = {
    getDrawingBufferSize: (out: Vector2) => out.set(Math.floor(width * ratio), Math.floor(height * ratio)),
    getPixelRatio: () => ratio,
    setViewport: (x: number, y: number, w: number, h: number) => { seen.viewport = [x, y, w, h]; },
    setScissor: (x: number, y: number, w: number, h: number) => { seen.scissor = [x, y, w, h]; },
    setScissorTest: (on: boolean) => { seen.scissorTest = on; },
  };
  return { fake: fake as unknown as WebGLRenderer, seen, buffer: [Math.floor(width * ratio), Math.floor(height * ratio)] as const };
}

describe('a view aimed at its part of the canvas', () => {
  it('lands on whole buffer pixels whether three rounds or floors, and two views meet with none between', () => {
    // The governor's own steps, and the ratios real screens have that no page pixel divides evenly
    // (a Pixel's 2.625, a zoomed desktop's 1.1 and 1.75): those are the ones a plain divide misses.
    const sizes: [number, number][] = [[1280, 720], [1281, 719], [719, 1281], [393, 852], [412, 915], [915, 412]];
    for (let width = 300; width <= 1400; width += 37) sizes.push([width, 700], [700, width]);
    for (const [width, height] of sizes) {
      for (const ratio of [1, 1.1, 1.25, 1.5, 1.75, 2, 2.625, 2.75, 3, 3.5]) {
        const { fake, seen, buffer } = renderer(width, height, ratio);
        const layout = layoutViews(width, height, { kind: 'two' });
        const edges: number[][] = [];
        layout.views.forEach((rect, index) => {
          const view = new RenderView(index, follow(), () => null);
          view.place(rect);
          view.aim(fake, width, height);
          const rounded = seen.viewport.map((v) => Math.round(v * ratio));
          const floored = seen.viewport.map((v) => Math.floor(v * ratio));
          const wanted = [view.buffer.x, view.buffer.y, view.buffer.width, view.buffer.height];
          expect(rounded, `${width}x${height} at ${ratio}, view ${index}, rounded`).toEqual(wanted);
          expect(floored, `${width}x${height} at ${ratio}, view ${index}, floored`).toEqual(wanted);
          expect(seen.scissor).toEqual(seen.viewport);
          expect(seen.scissorTest).toBe(true);
          edges.push(wanted);
        });
        const [first, second] = edges as [number[], number[]];
        if (layout.split === 'columns') {
          // Side by side: the first ends where the second begins, and the second ends at the buffer's edge.
          expect(first[0]! + first[2]!).toBe(second[0]!);
          expect(second[0]! + second[2]!).toBe(buffer[0]);
          expect(first[3]).toBe(buffer[1]);
        } else {
          // One above the other: player one's is the upper, which in the buffer is the higher.
          expect(second[1]! + second[3]!).toBe(first[1]!);
          expect(first[1]! + first[3]!).toBe(buffer[1]);
          expect(first[2]).toBe(buffer[0]);
        }
      }
    }
  });

  it('fits its follow camera to its own rectangle, and is drawn through whatever has the picture instead', () => {
    const own = new PerspectiveCamera();
    let taken: PerspectiveCamera | null = null;
    const camera = follow();
    const view = new RenderView(0, camera, () => taken);
    view.place({ x: 640, y: 0, width: 640, height: 720 });
    expect(camera.size).toEqual([640, 720]);
    expect(view.camera).toBe(camera.camera);
    expect(view.ownCamera).toBeNull();
    taken = own;
    expect(view.camera).toBe(own);
    expect(view.ownCamera).toBe(own);
  });
});

describe("the screen's views", () => {
  const engine = (width: number, height: number): Engine => ({ width, height }) as unknown as Engine;

  it('is one view over the whole canvas, and stays one however it is asked, with no second view to show', () => {
    const camera = follow();
    const views = new GameViews(engine(1280, 720), camera, () => null, false);
    expect(views.count).toBe(1);
    expect(views.split).toBe(false);
    expect(views.at(0).rect).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
    expect(camera.size).toEqual([1280, 720]);
    views.arrange(false);
    views.show({ kind: 'two' });
    expect(views.count).toBe(1);
    expect(camera.size).toEqual([1280, 720]);
  });

  it('?views=2 shares the screen out, and gives it back whole to whatever has all of it', () => {
    const camera = follow();
    const views = new GameViews(engine(1280, 720), camera, () => null, true);
    // One until the frame says: nothing is shared before the first arrange.
    expect(views.count).toBe(1);
    views.arrange(false);
    expect(views.count).toBe(2);
    expect(views.split).toBe(true);
    expect(views.at(0).rect).toEqual({ x: 0, y: 0, width: 640, height: 720 });
    expect(views.at(1).rect).toEqual({ x: 640, y: 0, width: 640, height: 720 });
    expect(views.at(1).index).toBe(1);
    expect(camera.size).toEqual([640, 720]);
    expect(views.at(1).follow.viewport).toEqual({ width: 640, height: 720 });
    // A ride's camera, a curtain game, a book: one picture again, her camera fitted to it.
    views.arrange(true);
    expect(views.count).toBe(1);
    expect(views.at(0).rect).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
    expect(camera.size).toEqual([1280, 720]);
  });

  it('lays itself out again when the canvas changes size: a turned phone splits the other way', () => {
    const size = { width: 1280, height: 720 };
    const views = new GameViews(size as unknown as Engine, follow(), () => null, true);
    views.arrange(false);
    expect(views.layout.split).toBe('columns');
    size.width = 720;
    size.height = 1280;
    views.resize();
    expect(views.layout.split).toBe('rows');
    expect(views.at(0).rect).toEqual({ x: 0, y: 0, width: 720, height: 640 });
    expect(views.at(1).rect).toEqual({ x: 0, y: 640, width: 720, height: 640 });
  });

  it("the second view's camera follows her, and is put straight on her when she is suddenly far away", () => {
    const views = new GameViews(engine(1280, 720), follow(), () => null, true);
    views.arrange(false);
    const second = views.at(1).follow;
    const context = { dt: 1 / 60, timeScale: 1, elapsed: 0, frame: 0 } as unknown as FrameContext;
    const her = new Vector3(40, 0, -25);
    const still = new Vector3();
    views.follow(context, her, still, undefined, 2, 0);
    // Through a door: hundreds of metres in one frame. It does not glide across the park after her.
    expect(second.focusPoint.distanceTo(her)).toBeLessThan(8);
    her.set(-300, 0, 280);
    views.follow(context, her, still, undefined, 2, 0);
    expect(second.focusPoint.distanceTo(her)).toBeLessThan(8);
    // And it is a wider picture than her own, so the two are plainly two.
    expect(second.zoom).toBeLessThan(1);
  });

  it('is asked for by ?views=2 and by nothing else', () => {
    expect(viewsAsked('?views=2')).toBe(2);
    expect(viewsAsked('?pos=0,0&views=2')).toBe(2);
    expect(viewsAsked('')).toBe(1);
    expect(viewsAsked('?views=3')).toBe(1);
    expect(viewsAsked('?views=1')).toBe(1);
    expect(viewsAsked('?view=2')).toBe(1);
  });

  it('chooses detail by the view unless the control link says by the canvas', () => {
    expect(viewDetailByCanvas('?views=2&viewDetail=canvas')).toBe(true);
    expect(viewDetailByCanvas('?views=2')).toBe(false);
    expect(viewDetailByCanvas('?viewDetail=view')).toBe(false);
    expect(new GameViews(engine(1280, 720), follow(), () => null, true).detailByView).toBe(true);
  });
});
