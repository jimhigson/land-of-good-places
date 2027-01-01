import { PerspectiveCamera, Vector2, Vector3, type WebGLRenderer } from 'three';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { IsoCamera } from '../../src/core/IsoCamera';
import { drawing } from '../../src/core/pictureView';
import type { ParkRender } from '../../src/game/render/ParkRender';
import type { RenderHost } from '../../src/game/render/RenderHost';
import { RenderView } from '../../src/game/views/RenderView';
import { addViewScope, enterViewScopes, leaveViewScopes, type ViewScope } from '../../src/game/views/viewScope';

/** A follow camera as far as a view and the sky ask it. */
function follow(): IsoCamera {
  return {
    camera: new PerspectiveCamera(),
    resize() {},
    skyAnchor: new Vector2(),
    viewHalfHeight: 10,
    forward: new Vector3(0, 0, -1),
  } as unknown as IsoCamera;
}

function view(index: number): RenderView {
  const made = new RenderView(index, follow(), () => null);
  made.place({ x: index * 640, y: 0, width: 640, height: 720 });
  return made;
}

/** A scope that writes down what it was asked, under `name`. */
function scope(name: string, log: string[], onLeave?: () => void): ViewScope {
  return {
    enter: (index, entered) => log.push(`${name} enter ${index}${entered.index === index ? '' : ' (not its own view)'}`),
    leave: () => {
      log.push(`${name} leave`);
      onLeave?.();
    },
  };
}

const removers: (() => void)[] = [];
const add = (made: ViewScope): (() => void) => {
  const remove = addViewScope(made);
  removers.push(remove);
  return remove;
};

afterEach(() => {
  leaveViewScopes();
  while (removers.length > 0) removers.pop()!();
});

describe('view scopes', () => {
  it('enters each scope for each view in the order added, and leaves them once, the last added first', () => {
    const log: string[] = [];
    add(scope('a', log));
    add(scope('b', log));
    enterViewScopes(view(1));
    enterViewScopes(view(0));
    leaveViewScopes();
    expect(log).toEqual(['a enter 1', 'b enter 1', 'a enter 0', 'b enter 0', 'b leave', 'a leave']);
  });

  it('leaves nothing that was never entered, and nothing twice', () => {
    const log: string[] = [];
    add(scope('a', log));
    leaveViewScopes();
    expect(log).toEqual([]);
    enterViewScopes(view(0));
    leaveViewScopes();
    leaveViewScopes();
    expect(log).toEqual(['a enter 0', 'a leave']);
  });

  it('is not asked again once taken away', () => {
    const log: string[] = [];
    const remove = add(scope('a', log));
    add(scope('b', log));
    remove();
    remove();
    enterViewScopes(view(1));
    leaveViewScopes();
    expect(log).toEqual(['b enter 1', 'b leave']);
  });

  it('leaves every scope even when one throws, and throws the first error on', () => {
    const log: string[] = [];
    add(scope('a', log));
    add(scope('b', log, () => { throw new Error('b broke'); }));
    enterViewScopes(view(0));
    expect(() => leaveViewScopes()).toThrow('b broke');
    expect(log).toEqual(['a enter 0', 'b enter 0', 'b leave', 'a leave']);
  });
});

describe("the draw's own enter and leave", () => {
  // The draw imports the park's modules, which want the checked-in park offered
  // first (`test/lazy/castleDoor.test.ts` says why).
  let Render: typeof ParkRender;
  beforeAll(async () => {
    const BUILT_PARKS = '../../scripts/lib/builtParks.mts';
    const { builtParkFileOf } = (await import(/* @vite-ignore */ BUILT_PARKS)) as {
      builtParkFileOf: (root: string, seed: number, env: Readonly<Record<string, string | undefined>>) => unknown;
    };
    (globalThis as { __LGP_RESOLVE_PARK_FILE__?: (seed: number) => unknown }).__LGP_RESOLVE_PARK_FILE__ = (asked) =>
      builtParkFileOf(new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), asked, process.env);
    const HEADLESS_CANVAS = '../../scripts/headless-canvas.mjs';
    await import(/* @vite-ignore */ HEADLESS_CANVAS);
    ({ ParkRender: Render } = await import('../../src/game/render/ParkRender'));
  }, 120_000);

  /** The renderer as far as a view is aimed and the canvas given back. */
  function host() {
    const seen = { viewport: [0, 0, 0, 0], scissorTest: false };
    const renderer = {
      getDrawingBufferSize: (out: Vector2) => out.set(1280, 720),
      getPixelRatio: () => 1,
      setViewport: (x: number, y: number, w: number, h: number) => { seen.viewport = [x, y, w, h]; },
      setScissor: () => {},
      setScissorTest: (on: boolean) => { seen.scissorTest = on; },
    } as unknown as WebGLRenderer;
    const views = [view(0), view(1)];
    const made = {
      engine: { renderer, width: 1280, height: 720, aspect: 1280 / 720 },
      views: { detailByView: true, at: (i: number) => views[i]! },
      sky: { setAspect() {}, setParallax() {}, setView() {} },
      world: { dayNight: { placeSkyDiscs() {} } },
    } as unknown as RenderHost;
    const render = new Render(made) as unknown as { enter(view: RenderView): void; leave(): void };
    return { render, views, seen };
  }

  it('enters the scopes last, with the view already aimed, and leaves them first, before the canvas is whole again', () => {
    const { render, views, seen } = host();
    const log: string[] = [];
    const state = (): string => `view ${drawing.view}, viewport ${seen.viewport.map(Math.floor).join(',')}, scissor ${seen.scissorTest}`;
    add({ enter: (index) => log.push(`enter ${index}: ${state()}`), leave: () => log.push(`leave: ${state()}`) });
    render.enter(views[1]!);
    render.enter(views[0]!);
    render.leave();
    expect(log).toEqual([
      'enter 1: view 1, viewport 640,0,640,720, scissor true',
      'enter 0: view 0, viewport 0,0,640,720, scissor true',
      'leave: view 0, viewport 0,0,640,720, scissor true',
    ]);
    // And after the scopes, the draw's own putting back, as it always was.
    expect(state()).toBe('view 0, viewport 0,0,1280,720, scissor false');
  });

  it('asks no scope anything when the draw leaves without having entered a view', () => {
    const { render } = host();
    const log: string[] = [];
    add(scope('a', log));
    render.leave();
    expect(log).toEqual([]);
  });
});
