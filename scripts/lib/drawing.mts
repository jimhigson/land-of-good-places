import type { Browser, BrowserContext, Page } from 'playwright-core';

/**
 * **What a served check's pages draw, and how fast.**
 *
 * CI's runners have no graphics card: chromium draws the park there on the
 * processor (SwiftShader), about one picture a second. The game waits for each
 * picture, so a check that presses, waits and looks is then a check of the
 * runner, not of the game.
 *
 * A check that judges what the game *does* asks for `draws: 'when pictured'`
 * (`launchServedBrowser`): the draw calls into the game's own canvas are left
 * out, and so are those into a texture that is drawn afresh every frame (the
 * moving shadows, the pool's mirror, the drawn lines). The whole frame still
 * runs: the game, its culling, its raycasts, its page, three's side of
 * `render`. What is drawn once and kept (an icon, a page of a book, the still
 * shadows) is really drawn, and so is anything the page reads back. For
 * `page.screenshot` all of it is drawn again first. The rule is the page's: the
 * game's own code knows nothing of it. `check:dom-churn` had it first (13 Nov
 * 2026).
 *
 * Not for a check that judges a picture: a texture that was being drawn every
 * frame and then stopped keeps what its last left-out frame gave it, nothing.
 *
 * Measured on 28 Dec 2026, M4 Pro, drawing on the processor, 1280x800, the
 * middle frame: at the park's spawn 2557 ms (worst 30 s) drawing everything,
 * 142 ms with only the canvas left out.
 *
 * `DRAW_ALL=1` draws everything, whatever the check asked for.
 * `SWIFTSHADER=1` draws on the processor here too, as CI does.
 *
 * Every check says, as its browser closes, what each page was drawn on and how
 * long its frames took.
 */
export type Draws = 'always' | 'when pictured';

/** What a page keeps of its own drawing. */
interface Drawing {
  skipping: boolean;
  skipped: number;
  drawn: number;
  /** Milliseconds from each frame to the next. */
  readonly frames: number[];
}

/** Runs in the page, before any of its own script. */
function keepDrawing(skipping: boolean): void {
  const drawing: Drawing = { skipping, skipped: 0, drawn: 0, frames: [] };
  (window as unknown as { __drawing: Drawing }).__drawing = drawing;
  let last = 0;
  const frame = (now: number): void => {
    if (last > 0) drawing.frames.push(now - last);
    last = now;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  if (typeof WebGL2RenderingContext === 'undefined') return;

  const { prototype } = WebGL2RenderingContext;
  const methods = prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
  /** What each context draws into just now, when that is a texture and not its canvas. */
  const intoTexture = new WeakMap<object, object>();
  /** Of each texture's buffer: the frame it was last drawn in, how many frames in a row, and whether the page reads it. */
  const buffers = new WeakMap<object, { frame: number; inARow: number; read: boolean }>();
  /** A buffer drawn this many frames together is one drawn afresh every frame. */
  const EVERY_FRAME = 8;
  const drawnAfresh = (buffer: object): boolean => {
    const now = drawing.frames.length;
    let kept = buffers.get(buffer);
    if (!kept) buffers.set(buffer, (kept = { frame: now, inARow: 1, read: false }));
    if (kept.frame !== now) {
      kept.inARow = kept.frame === now - 1 ? kept.inARow + 1 : 1;
      kept.frame = now;
    }
    return !kept.read && kept.inARow > EVERY_FRAME;
  };
  const readPixels = methods['readPixels']!;
  methods['readPixels'] = function (this: WebGL2RenderingContext, ...args: unknown[]) {
    const buffer = intoTexture.get(this);
    if (buffer) {
      drawnAfresh(buffer);
      buffers.get(buffer)!.read = true;
    }
    return readPixels.apply(this, args);
  };
  const bind = methods['bindFramebuffer']!;
  methods['bindFramebuffer'] = function (this: WebGL2RenderingContext, target: unknown, buffer: unknown) {
    if (target !== this.READ_FRAMEBUFFER) {
      if (buffer) intoTexture.set(this, buffer);
      else intoTexture.delete(this);
    }
    return bind.call(this, target, buffer);
  };
  const leaveOut = (gl: WebGL2RenderingContext): boolean => {
    const buffer = intoTexture.get(gl);
    const afresh = buffer ? drawnAfresh(buffer) : (gl.canvas as HTMLCanvasElement).id === 'game-canvas';
    const out = drawing.skipping && afresh;
    if (out) drawing.skipped += 1;
    else drawing.drawn += 1;
    return out;
  };
  for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
    const draw = methods[name]!;
    methods[name] = function (this: WebGL2RenderingContext, ...args: unknown[]) {
      if (!leaveOut(this)) draw.apply(this, args);
    };
  }
  const getExtension = methods['getExtension']!;
  const wrapped = new WeakSet<object>();
  methods['getExtension'] = function (this: WebGL2RenderingContext, name: unknown) {
    const extension = getExtension.call(this, name) as Record<string, (...args: unknown[]) => unknown> | null;
    if (name !== 'WEBGL_multi_draw' || !extension || wrapped.has(extension)) return extension;
    wrapped.add(extension);
    for (const each of ['multiDrawArraysWEBGL', 'multiDrawElementsWEBGL', 'multiDrawArraysInstancedWEBGL', 'multiDrawElementsInstancedWEBGL']) {
      const draw = extension[each]!;
      extension[each] = (...args) => {
        if (!leaveOut(this)) draw.apply(extension, args);
      };
    }
    return extension;
  };
}

/** Has `context`'s pages keep {@link Drawing}, draw as `draws` says, and draw their canvas for a picture. */
export async function drawFor(context: BrowserContext, draws: Draws): Promise<void> {
  const skipping = draws === 'when pictured' && process.env['DRAW_ALL'] !== '1';
  await context.addInitScript(keepDrawing, skipping);
  const newPage = context.newPage.bind(context);
  context.newPage = async () => {
    const page = await newPage();
    const close = page.close.bind(page);
    page.close = async (closing) => {
      await sayPage(page);
      await close(closing);
    };
    const screenshot = page.screenshot.bind(page);
    if (skipping) page.screenshot = async (options) => drawnFor(page, () => screenshot(options));
    return page;
  };
}

/**
 * Until the page answers again as it will go on answering: ten frames together
 * of one pace, none a second long or over three times the shortest of them (or
 * a twentieth of a second, whichever is more). A pace, not a speed: the library
 * on CI goes evenly at 135 ms a frame. What was really drawn (the first frames after
 * a boot, a picture) is still being drawn on the processor for seconds after the
 * game asked for it, and a key held for 300 ms meanwhile is held for no frame.
 * It is waited for as a state, and is an error if it does not come.
 */
export async function steady(page: Page): Promise<void> {
  const last = await page.evaluate(
    ([together, longest, even, within]) =>
      new Promise<readonly number[] | null>((done) => {
        const begun = performance.now();
        const frames: number[] = [];
        let was = begun;
        const frame = (): void => {
          const now = performance.now();
          frames.push(now - was);
          was = now;
          const lately = frames.slice(-together);
          if (lately.length === together && Math.max(...lately) < Math.min(longest, Math.max(even, 3 * Math.min(...lately)))) done(null);
          else if (now - begun > within) done(lately.map(Math.round));
          else requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      }),
    [10, 1000, 50, 60_000] as const,
  );
  if (last) throw new Error(`the page has not settled within a minute: its last frames took ${last.join(', ')} ms`);
}

/**
 * Until the game is up, whatever covered it is off it (the boot's cover, held
 * while the shaders are made; a door's iris), and the page is {@link steady}.
 * What she can press before that is not yet the game's answer.
 */
export async function uncovered(page: Page, timeout: number): Promise<void> {
  await page.waitForFunction(
    () => {
      const game = (window as unknown as { game?: { transitions: { wiping: boolean }; revealHold: { holding: boolean } } }).game;
      return game !== undefined && !game.transitions.wiping && !game.revealHold.holding;
    },
    undefined,
    { timeout },
  );
  await steady(page);
}

/** Runs `look` with `page`'s canvas really drawn, from two whole frames before it to its end, and waits for that to be done with. */
export async function drawnFor<T>(page: Page, look: () => Promise<T>): Promise<T> {
  const skip = (skipping: boolean): Promise<boolean> =>
    page.evaluate(async (to) => {
      const drawing = (window as unknown as { __drawing?: Drawing }).__drawing;
      if (!drawing) return false;
      const was = drawing.skipping;
      drawing.skipping = to;
      if (!to) for (let i = 0; i < 2; i += 1) await new Promise((done) => requestAnimationFrame(done));
      return was;
    }, skipping);
  const was = await skip(false);
  try {
    return await look();
  } finally {
    if (was) {
      await skip(true);
      await steady(page);
    }
  }
}

/** Says of every page still open what it was drawn on and how long its frames took. */
export async function sayDrawing(browser: Browser): Promise<void> {
  for (const context of browser.contexts()) for (const page of context.pages()) await sayPage(page);
}

export async function sayPage(page: Page): Promise<void> {
  if (page.isClosed()) return;
  const said = page
    .evaluate(() => {
      const drawing = (window as unknown as { __drawing?: Drawing }).__drawing;
      if (!drawing || drawing.frames.length === 0) return null;
      const gl = document.createElement('canvas').getContext('webgl');
      const named = gl?.getExtension('WEBGL_debug_renderer_info');
      const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas');
      const frames = [...drawing.frames].sort((a, b) => a - b);
      const at = (share: number): string => frames[Math.min(frames.length - 1, Math.floor(frames.length * share))]!.toFixed(0);
      return (
        `${location.pathname}${location.search}: ${frames.length} frames, middle ${at(0.5)} ms, 1 in 20 over ${at(0.95)} ms, worst ${at(1)} ms; ` +
        `canvas ${canvas ? `${canvas.width}x${canvas.height}` : 'none'}, ${navigator.hardwareConcurrency} cores, ` +
        `${drawing.drawn} draws made, ${drawing.skipped} left out; ${gl && named ? String(gl.getParameter(named.UNMASKED_RENDERER_WEBGL)) : 'no renderer name'}`
      );
    })
    .catch(() => null);
  const line = await Promise.race([said, new Promise<null>((done) => setTimeout(() => done(null), 10_000).unref())]);
  if (line) process.stderr.write(`[drawing] ${line}\n`);
}
