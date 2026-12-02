import { chromium, webkit } from '/Users/jim/dev/landOfGoodPlaces/.claude/worktrees/review-793-r3/node_modules/playwright-core/index.mjs';
export const SITES = {
  preview: 'https://pr-793-f76858a-land-of-good-places.blockstack.workers.dev',
  live: 'https://landofgoodplaces.blockstack.ing',
};
export const SCREENS = {
  desktop: { name: 'desktop', engine: 'chromium', width: 1280, height: 800, dpr: 1, touch: false },
  iphone: { name: 'iphone', engine: 'chromium', width: 390, height: 844, dpr: 3, touch: true },
  'iphone-webkit': { name: 'iphone-webkit', engine: 'webkit', width: 390, height: 844, dpr: 3, touch: true },
};
export async function launch(engine) {
  if (engine === 'webkit') return webkit.launch({ headless: true });
  return chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
}
/** Opens a page on a deployed site with ONE instrument: the Game chunk's
 * `this.camera.update(this.frameContext,` becomes `(window.game=this).camera.update(this.frameContext,`
 * so the measuring code can read the live game. Nothing else in the bundle changes. */
export async function open(browser, screen, site, path, log) {
  const ctx = await browser.newContext({
    viewport: { width: screen.width, height: screen.height },
    deviceScaleFactor: screen.dpr,
    isMobile: screen.touch,
    hasTouch: screen.touch,
    serviceWorkers: 'block',
  });
  let patched = 0;
  await ctx.route(/\/assets\/Game-[A-Za-z0-9_-]+\.js$/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    const needle = 'this.camera.update(this.frameContext,';
    const count = body.split(needle).length - 1;
    if (count !== 1) log.push(`INSTRUMENT: expected 1 camera.update site, found ${count}`);
    patched += count;
    await route.fulfill({ response, body: body.replace(needle, '(window.game=this).camera.update(this.frameContext,') });
  });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') log.push(`${m.type()}: ${m.text().slice(0, 300)}`);
  });
  page.on('pageerror', (e) => log.push(`pageerror: ${String(e).slice(0, 300)}`));
  const url = `${SITES[site]}${path}${path.includes('?') ? '&' : '?'}seed=5`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.game?.player, undefined, { timeout: 240000, polling: 200 });
  return { ctx, page, url, patched: () => patched };
}
export async function gameTime(page) { return page.evaluate(() => window.game.frameContext.elapsed); }
export async function waitGame(page, seconds) {
  const start = await gameTime(page);
  const deadline = Date.now() + 120000;
  while ((await gameTime(page)) - start < seconds) {
    if (Date.now() > deadline) throw new Error('game clock stalled');
    await page.waitForTimeout(30);
  }
}
export async function nextFrames(page, n) {
  const f = () => page.evaluate(() => window.game.frameContext.frame);
  const s = await f();
  while ((await f()) < s + n) await page.waitForTimeout(8);
}
/** Per-frame recorder wrapped round camera.update — reads the frame being drawn. Breath and drawing untouched. */
export async function install(page) {
  await page.evaluate(() => {
    const g = window.game;
    const cam = g.camera;
    if (cam.__qa) return;
    cam.__qa = true;
    window.__frames = [];
    window.__rec = false;
    window.__anchor = g.player.position.clone();
    const P = g.player.position.clone();
    const Q = g.player.position.clone();
    const orig = cam.update;
    cam.update = function (...args) {
      orig.apply(this, args);
      if (!window.__rec) return;
      const lens = this.camera;
      lens.updateMatrixWorld();
      const up = this.frameUp ?? { x: 0, y: 1, z: 0 };
      P.copy(g.player.position).project(lens);
      const feet = { x: P.x, y: P.y };
      P.copy(g.player.position).addScaledVector(up, g.player.topHeight).project(lens);
      const head = { x: P.x, y: P.y };
      const sprite = g.player.label?.sprite;
      let labelTop = null;
      if (sprite && sprite.visible) {
        sprite.getWorldPosition(Q);
        const sy = new Q.constructor(); sprite.getWorldScale(sy);
        const su = new Q.constructor().setFromMatrixColumn(lens.matrixWorld, 1);
        labelTop = (1 - Q.addScaledVector(su, sy.y / 2).project(lens).y) / 2;
      }
      const a = P.copy(window.__anchor).project(lens);
      const fp = this.focusPoint ?? this.focus;
      const pp = g.player.position;
      const lift = (fp.x - pp.x) * up.x + (fp.y - pp.y) * up.y + (fp.z - pp.z) * up.z;
      window.__frames.push({
        lift, fpx: fp.x, fpy: fp.y, fpz: fp.z, vw: window.innerWidth, vh: window.innerHeight, tz: this.targetZoom,
        t: args[0].elapsed, dt: args[0].dt,
        fx: (feet.x + 1) / 2, fy: (1 - feet.y) / 2, hx: (head.x + 1) / 2, hy: (1 - head.y) / 2,
        lt: labelTop, ax: a.x, ay: a.y,
        sp: Math.hypot(g.player.velocity.x, g.player.velocity.z),
        zoom: this.zoom, look: this.lookDistance ?? 0,
        exc: !!g.cameraOverride || !!g.player.riding || !!this.focusOverrideActive,
        x: g.player.position.x, y: g.player.position.y, z: g.player.position.z,
      });
    };
  });
}
export async function record(page, run) {
  await page.evaluate(() => { window.__frames = []; window.__anchor.copy(window.game.player.position); window.__rec = true; });
  try { await run(); } finally { await page.evaluate(() => { window.__rec = false; }); }
  return page.evaluate(() => window.__frames);
}
/** Summary: extremes and smoothness of a run's follow frames. */
export function summarise(frames) {
  const live = frames.filter((f) => !f.exc);
  if (live.length < 3) return { n: live.length, note: 'too few follow frames' };
  let feetMax = -Infinity, feetMin = Infinity, headMin = Infinity, side = 0, labelMin = Infinity, maxStep = 0, maxFeetStep = 0, zig = 0, walked = 0;
  for (let i = 0; i < live.length; i++) {
    const f = live[i];
    feetMax = Math.max(feetMax, f.fy); feetMin = Math.min(feetMin, f.fy); headMin = Math.min(headMin, f.hy);
    side = Math.max(side, Math.abs(f.fx * 2 - 1), Math.abs(f.hx * 2 - 1));
    if (f.lt != null) labelMin = Math.min(labelMin, f.lt);
    if (i > 0) {
      const p = live[i - 1];
      walked += Math.hypot(f.x - p.x, f.z - p.z);
      // anchor step in fraction of screen height (y) / width (x)
      const onScreen = (q) => Math.abs(q.ax) <= 1 && Math.abs(q.ay) <= 1;
      const step = Math.hypot((f.ax - p.ax) / 2, (f.ay - p.ay) / 2);
      if (onScreen(f) && onScreen(p)) maxStep = Math.max(maxStep, step);
      maxFeetStep = Math.max(maxFeetStep, Math.abs(f.fy - p.fy));
      if (i > 1) {
        const q = live[i - 2];
        const d1 = (p.ay - q.ay) / 2, d2 = (f.ay - p.ay) / 2;
        if (onScreen(f) && onScreen(q) && Math.sign(d1) !== Math.sign(d2) && Math.abs(d1) > 0.002 && Math.abs(d2) > 0.002) zig++;
      }
    }
  }
  // Shake, in CSS px: the fixed point against the chord from ~33 ms before to ~33 ms after (time, not frames,
  // so it does not shrink with the frame rate), less her own deviation; reversals of sign over 1 px inside 0.25 s.
  let chordMax = 0, chordRev = 0;
  {
    const H = 1 / 30;
    const px = (f, ax) => (ax === 'x' ? (f.ax * f.vw) / 2 : (f.ay * f.vh) / 2);
    const herPx = (f, ax) => (ax === 'x' ? ((f.fx * 2 - 1) * f.vw) / 2 : ((1 - 2 * f.fy) * f.vh) / 2) - px(f, ax);
    const steadyRun = (i, j) => { for (let k = Math.min(i, j) + 1; k <= Math.max(i, j); k++) { const a = live[k - 1], b = live[k]; if (Math.abs(a.zoom - b.zoom) > 1e-4 || a.vw !== b.vw || a.vh !== b.vh || !(b.dt > 0)) return false; } return true; };
    for (const ax of ['x', 'y']) {
      const revs = []; let last = 0;
      let j = 0, k = 0;
      for (let i = 1; i < live.length - 1; i++) {
        const f = live[i];
        while (j < i - 1 && live[j + 1].t <= f.t - H) j++;
        if (k < i + 1) k = i + 1;
        while (k < live.length - 1 && live[k].t < f.t + H) k++;
        const b = live[j], c = live[k];
        if (!(c.t > b.t) || !steadyRun(j, k) || Math.abs(f.ax) > 1 || Math.abs(f.ay) > 1) { last = 0; continue; }
        const u = (f.t - b.t) / (c.t - b.t);
        const off = (of) => of(f, ax) - (of(b, ax) + (of(c, ax) - of(b, ax)) * u);
        const d = off(px), dh = off(herPx);
        const beyond = Math.abs(d) - Math.abs(dh);
        chordMax = Math.max(chordMax, beyond);
        if (beyond <= 1) continue;
        const side = Math.sign(d);
        if (last !== 0 && side !== last) {
          revs.push(f.t);
          let n = 0; for (let r = revs.length - 1; r >= 0 && f.t - revs[r] <= 0.25; r--) n++;
          chordRev = Math.max(chordRev, n);
        }
        last = side;
      }
    }
  }
  const dts = live.map((f) => f.dt).filter((d) => d > 0);
  const fps = dts.length ? dts.length / dts.reduce((a, b) => a + b, 0) : 0;
  return {
    n: live.length, fps: +fps.toFixed(0), zoom: +live[live.length - 1].zoom.toFixed(2),
    feetMin: +feetMin.toFixed(3), feetMax: +feetMax.toFixed(3), headMin: +headMin.toFixed(3), side: +side.toFixed(3),
    labelTopMin: labelMin === Infinity ? null : +labelMin.toFixed(3),
    maxSceneStep: +maxStep.toFixed(4), maxFeetStep: +maxFeetStep.toFixed(4), reversals: zig, walked: +walked.toFixed(1),
    lookMax: +Math.max(...live.map((f) => f.look)).toFixed(1),
    shakeChordPxMax: +chordMax.toFixed(2), shakeReversals: chordRev,
  };
}
