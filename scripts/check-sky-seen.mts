/**
 * **`check:sky-seen`: the sky is missing from no picture it belongs in.** It is drawn behind what is solid, and not at
 * all while the ground fills the picture (`Sky.render`, `horizon.ts`'s `groundFillsView`).
 *
 * ```
 * pnpm run check:served-sky-seen                         # serves the game itself
 * CHECK_SKY_SEEN_URL=http://127.0.0.1:5953 pnpm run check:sky-seen
 * MARGIN=-9 pnpm run check:served-sky-seen               # red: the ball no longer smaller than the ground
 * ```
 *
 * In a real browser, the same moment is drawn three ways from cameras all over the park, high and low, level and tilted,
 * wide and tall, as high as each can look without a sky, and from the walking one: as the game draws it; with the sky never skipped; and as it used to be, the
 * sky first over the whole screen. The first two are the same to the last pixel, and so is the third.
 */
import { chromium } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';

const BASE = (process.env.CHECK_SKY_SEEN_URL ?? process.env.CHECK_BASE_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const MARGIN = process.env.MARGIN === undefined ? null : Number(process.env.MARGIN);

const problems: string[] = [];
const say = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) problems.push(what);
};

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Result { views: number; skipped: number; seen: number; same: number; gaps: string[]; order: string[] }

const browser = await launchServedBrowser(chromium, { args: ['--mute-audio', ...(process.platform === 'darwin' ? ['--use-angle=metal', '--ignore-gpu-blocklist'] : [])] });
try {
  for (const [shape, width, height] of [['wide', 480, 300], ['tall', 200, 430]] as const) {
    const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, serviceWorkers: 'block' })).newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(`${BASE}/spawn?seed=5&pos=0,20&facing=0`);
    await page.waitForFunction(() => {
      const { game } = window as any;
      return game?.world && !game.transitions.wiping && !game.revealHold.holding && game.parkWarmup.ready && game.sky.count.skipped > 5;
    }, null, { timeout: 240_000 });
    for (const [when, clock] of [['by day', 0.5], ['at night', 0.95]] as const) {
      const found: Result = await page.evaluate(async ([time, margin]) => {
        const { game } = window as any;
        const horizon = await import(/* @vite-ignore */ '/src/world/horizon.ts' as string);
        const { gameStore } = await import(/* @vite-ignore */ '/src/state/index.ts' as string);
        const frame = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
        const { renderer } = game.engine;
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const { sky } = game;
        const V = game.player.position.constructor;
        const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
        const shot = (): Uint8Array => {
          game.draw(game.noteView());
          const px = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
          return px;
        };
        const apart = (a: Uint8Array, b: Uint8Array): number => {
          let n = 0;
          for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n += 1;
          return n;
        };
        const render = sky.render.bind(sky);
        const materials = [sky.material, sky.stars.points.material];
        /** Sky first, all of it, and the depth cleared after: how it was drawn before. */
        const asBefore = (): Uint8Array => {
          const clear = renderer.clear.bind(renderer);
          sky.render = () => undefined;
          renderer.clear = (...how: boolean[]) => {
            clear(...how);
            if (!how[0] || renderer.getRenderTarget() !== null) return;
            for (const material of materials) material.depthTest = false;
            render(renderer, game.view, false);
            for (const material of materials) material.depthTest = true;
          };
          try {
            return shot();
          } finally {
            renderer.clear = clear;
            delete sky.render;
          }
        };
        const result = { views: 0, skipped: 0, seen: 0, same: 0, gaps: [] as string[], order: [] as string[] };
        const look = (what: string): void => {
          result.views += 1;
          const before = sky.count.skipped;
          sky.skips = true;
          if (margin !== null) sky.render = (r: any, camera: any, ground: boolean) => (ground && horizon.groundFillsView(camera, margin) ? void (sky.count.skipped += 1) : ((sky.skips = false), render(r, camera, ground)));
          const now = shot();
          if (margin !== null) delete sky.render;
          const skipped = sky.count.skipped > before;
          sky.skips = false;
          const whole = shot();
          const again = shot();
          sky.skips = true;
          const old = asBefore();
          if (skipped) result.skipped += 1;
          if (apart(whole, again) === 0) result.same += 1;
          const gap = apart(now, whole);
          if (gap > 0) result.gaps.push(`${what}: ${gap} pixels`);
          const order = apart(whole, old);
          if (order > 0) result.order.push(`${what}: ${order} pixels`);
          // Is there any sky in it? Its colour is what changes when it is not drawn over another clear colour.
          sky.render = () => undefined;
          const none = shot();
          delete sky.render;
          if (apart(none, whole) > 0) result.seen += 1;
        };
        game.world.dayNight.setTimeOfDay(time);
        gameStore.setPaused(true);
        try {
          for (const [x, z] of [[0, 20], [-30, 0], [35, -25], [0, -60], [68, 10], [-50, 50]] as const) {
            for (const up of [2.5, 9, 30, 90]) {
              for (const tilt of [15, -4, -26, -80]) {
                const turn = (x * 7 + z * 3 + up * 11 + tilt * 5) * 0.31;
                const eye = new V(x, 0, z);
                eye.y = -273;
                eye.y = Math.sqrt(273 * 273 - x * x - z * z) - 273;
                const out = new V(x, eye.y + 273, z).normalize();
                eye.addScaledVector(out, up);
                const flat = (tilt * Math.PI) / 180;
                const along = new V(Math.sin(turn), 0, Math.cos(turn));
                along.addScaledVector(out, -along.dot(out)).normalize();
                const aim = (angle: number): void => game.enterDebugView(eye, eye.clone().addScaledVector(along, Math.cos(angle) * 10).addScaledVector(out, Math.sin(angle) * 10));
                aim(flat);
                await frame();
                look(`${up} m up at (${x}, ${z}), ${tilt} degrees`);
                if (tilt !== -26) continue;
                // The highest it can look and still go without: where a gap would show first.
                let [without, drawn] = [-1.5, 0.2];
                const goes = (angle: number): boolean => {
                  aim(angle);
                  game.view.updateMatrixWorld(true);
                  return horizon.groundFillsView(game.view, margin ?? undefined);
                };
                if (!goes(without)) continue;
                for (let i = 0; i < 20; i += 1) {
                  const middle = (without + drawn) / 2;
                  if (goes(middle)) without = middle;
                  else drawn = middle;
                }
                aim(without);
                await frame();
                look(`${up} m up at (${x}, ${z}), as high as it looks without a sky, ${((without * 180) / Math.PI).toFixed(1)} degrees`);
              }
            }
          }
          game.cameraOverride = null;
          for (const [x, z] of [[0, 20], [-30, 0], [35, -25], [0, -60], [55, 10]] as const) {
            for (const zoom of [0.35, 1, 2]) {
              game.player.teleport(x, z, 0);
              game.camera.setZoomTarget(zoom);
              for (let i = 0; i < 20; i += 1) await frame();
              look(`walking at (${x}, ${z}), zoom ${zoom}`);
            }
          }
        } finally {
          gameStore.setPaused(false);
        }
        return result;
      }, [clock, MARGIN] as const);
      const { views, skipped, seen, same, gaps, order } = found;
      say(same === views, `${shape}, ${when}: a moment drawn twice is the same twice (${same} of ${views})`);
      say(skipped > 20 && seen > 20, `${shape}, ${when}: of ${views} pictures the sky was skipped in ${skipped}, and is seen in ${seen}`);
      say(gaps.length === 0, `${shape}, ${when}: skipping it changes no pixel: ${gaps.length} pictures${gaps.slice(0, 6).map((line) => `\n      ${line}`).join('')}`);
      say(order.length === 0, `${shape}, ${when}: nor does drawing it after what is solid: ${order.length} pictures${order.slice(0, 6).map((line) => `\n      ${line}`).join('')}`);
    }
    say(errors.length === 0, `${shape}: no errors: ${errors.slice(0, 3).join('; ') || 'none'}`);
    await page.close();
  }
} finally {
  await browser.close();
}
process.exitCode = problems.length > 0 ? 1 : 0;
console.log(problems.length === 0 ? 'check:sky-seen: ok' : `check:sky-seen: ${problems.length} FAILED`);
