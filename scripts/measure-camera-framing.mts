/**
 * Probe for #790: where on screen is she, every frame, while she walks?
 *
 * Not a check — a measurement tool. Prints per-scenario extremes of her feet
 * and head as a fraction of the screen's height from the top (0 = top edge,
 * 1 = bottom edge) and writes every frame to JSON.
 *
 *   MEASURE_URL=http://127.0.0.1:5821 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/measure-camera-framing.mts
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { writeSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';

const BASE = (process.env.MEASURE_URL ?? 'http://127.0.0.1:5821').replace(/\/$/, '');
const OUT = process.env.MEASURE_OUT ?? '/tmp/measure-camera-framing';
const SEED = Number(process.env.MEASURE_SEED ?? 5);
const ONLY = process.env.MEASURE_ONLY ?? '';
mkdirSync(OUT, { recursive: true });
const say = (line: string): void => void writeSync(1, `${line}\n`);

type Viewport = { name: string; width: number; height: number; dpr: number; mobile: boolean };
const VIEWPORTS: Viewport[] = [
  { name: 'desktop', width: 1280, height: 800, dpr: 1, mobile: false },
  { name: 'iphone', width: 390, height: 844, dpr: 3, mobile: true },
];

async function install(page: Page): Promise<void> {
  if (process.env.MEASURE_STILL) await page.evaluate(() => { (window as any).__still = true; });
  await page.evaluate(() => {
    const w = window as unknown as { game: any; __frames: any[]; __rec: boolean; __installed?: boolean };
    if (w.__installed) return;
    w.__installed = true;
    w.__frames = [];
    w.__rec = false;
    const g = w.game;
    const cam = g.camera;
    if ((window as any).__still) cam.breath = (_s: number, out: any) => { out.yawDegrees = 0; out.pitchDegrees = 0; out.reach = 0; return out; };
    const original = cam.update;
    const feet = g.player.position.clone();
    const head = g.player.position.clone();
    cam.update = function (this: any, ctx: any, target: any, velocity: any, ...rest: any[]) {
      original.call(this, ctx, target, velocity, ...rest);
      if (!w.__rec) return;
      const p = g.player.position;
      feet.copy(p).project(this.camera);
      head.copy(p).addScaledVector(this.frameUp, g.player.topHeight).project(this.camera);
      w.__frames.push({
        t: ctx.elapsed,
        dt: ctx.dt,
        feetX: feet.x,
        feetY: (1 - feet.y) / 2,
        headY: (1 - head.y) / 2,
        speed: Math.hypot(velocity.x, velocity.z),
        zoom: this.zoomValue,
        look: this.lookOffset.length(),
        override: this.focusOverrideActive,
        riding: g.player.riding,
        camOverride: !!g.cameraOverride,
        x: p.x,
        y: p.y,
        z: p.z,
        fy: this.focus.y,
        alt: this.focusAltitude,
      });
    };
  });
}

async function gameTime(page: Page): Promise<number> {
  return page.evaluate(() => (window as any).game.frameContext.elapsed as number);
}

async function waitGame(page: Page, seconds: number): Promise<void> {
  const start = await gameTime(page);
  for (;;) {
    await page.waitForTimeout(50);
    if ((await gameTime(page)) - start >= seconds) return;
  }
}

async function record<T>(page: Page, run: () => Promise<T>): Promise<any[]> {
  await page.evaluate(() => {
    (window as any).__frames = [];
    (window as any).__rec = true;
  });
  await run();
  return page.evaluate(() => {
    (window as any).__rec = false;
    return (window as any).__frames;
  });
}

function summarise(label: string, frames: any[]): Record<string, number | string> {
  const live = frames.filter((f) => !f.camOverride);
  const maxFeet = Math.max(...live.map((f) => f.feetY));
  const minHead = Math.min(...live.map((f) => f.headY));
  const maxSpeed = Math.max(...live.map((f) => f.speed));
  const rest = live[0];
  const fps = live.length / Math.max(1e-6, (live.at(-1)?.t ?? 0) - (live[0]?.t ?? 0));
  const row = {
    label,
    frames: live.length,
    fps: Number(fps.toFixed(1)),
    restFeet: Number((rest?.feetY ?? NaN).toFixed(3)),
    maxFeet: Number(maxFeet.toFixed(3)),
    minHead: Number(minHead.toFixed(3)),
    maxAbsX: Number(Math.max(...live.map((f) => Math.abs(f.feetX))).toFixed(3)),
    maxSpeed: Number(maxSpeed.toFixed(1)),
    maxLook: Number(Math.max(...live.map((f) => f.look)).toFixed(2)),
    zoom: Number((rest?.zoom ?? NaN).toFixed(2)),
  };
  say(`  ${JSON.stringify(row)}`);
  return row;
}

const KEY_DIRS: Record<string, string[]> = {
  up: ['KeyW'],
  'up-right': ['KeyW', 'KeyD'],
  right: ['KeyD'],
  'down-right': ['KeyS', 'KeyD'],
  down: ['KeyS'],
  'down-left': ['KeyS', 'KeyA'],
  left: ['KeyA'],
  'up-left': ['KeyW', 'KeyA'],
};

async function keyWalk(page: Page, keys: string[], holdSeconds: number, afterSeconds: number, sprint = false): Promise<void> {
  if (sprint) await page.keyboard.down('ShiftLeft');
  for (const key of keys) await page.keyboard.down(key);
  try {
    await waitGame(page, holdSeconds);
  } finally {
    for (const key of keys) await page.keyboard.up(key);
    if (sprint) await page.keyboard.up('ShiftLeft');
  }
  await waitGame(page, afterSeconds);
}

async function standAt(page: Page, x: number, z: number): Promise<void> {
  await page.evaluate(({ x, z }) => {
    const g = (window as any).game;
    g.player.teleport(x, z);
    g.camera.snapTo(g.player.position);
  }, { x, z });
  await waitGame(page, 0.6);
}

/** A start point from which a body can walk `length` metres along screen direction (sx, sy). */
async function runwayFor(page: Page, sx: number, sy: number, length: number): Promise<{ x: number; z: number } | null> {
  return page.evaluate(({ sx, sy, length, height }) => {
    const g = (window as any).game;
    const f = g.camera.forward;
    const r = g.camera.right;
    const n = Math.hypot(sx, sy);
    const dx = (r.x * sx + f.x * sy) / n;
    const dz = (r.z * sx + f.z * sy) / n;
    const col = g.world.physics;
    const clearRun = (x: number, z: number): boolean => {
      for (let s = 0; s <= length; s += 0.5) if (!col.groundClear(x + dx * s, z + dz * s, 1.2, height)) return false;
      return true;
    };
    for (let ring = 0; ring <= 60; ring += 2) {
      const around = Math.max(1, Math.round(ring * 1.5));
      for (let k = 0; k < around; k += 1) {
        const a = (k / around) * Math.PI * 2;
        const x = Math.cos(a) * ring;
        const z = Math.sin(a) * ring;
        if (clearRun(x, z)) return { x, z };
      }
    }
    return null;
  }, { sx, sy, length, height: KID_HEIGHT });
}

const results: any[] = [];

for (const viewport of VIEWPORTS) {
  if (ONLY && !ONLY.split(',').includes(viewport.name)) continue;
  say(`=== ${viewport.name} ${viewport.width}x${viewport.height} @${viewport.dpr} ===`);
  const browser = await chromium.launch({ channel: 'chromium', headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: viewport.dpr,
      isMobile: viewport.mobile,
      hasTouch: viewport.mobile,
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => say(`  pageerror: ${String(e).slice(0, 200)}`));
    await page.goto(`${BASE}/spawn?pos=0,0&seed=${SEED}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!(window as any).game?.player, undefined, { timeout: 240000 });
    await page.waitForTimeout(3000);
    await install(page);

    // Rest.
    const restFrames = await record(page, () => waitGame(page, 1));
    results.push({ viewport: viewport.name, ...summarise('rest', restFrames) });

    const SCEN = process.env.MEASURE_SCEN ?? 'keys,taps';
    if (SCEN.includes('taps')) for (const [name, keys] of Object.entries(KEY_DIRS)) {
      const sx = (keys.includes('KeyD') ? 1 : 0) - (keys.includes('KeyA') ? 1 : 0);
      const sy = (keys.includes('KeyW') ? 1 : 0) - (keys.includes('KeyS') ? 1 : 0);
      for (const reach of [0.5, 0.9]) {
        const spot = await runwayFor(page, sx, sy, 30);
        if (!spot) { say(`  no runway for tap ${name}`); continue; }
        await standAt(page, spot.x, spot.z);
        const n = Math.hypot(sx, sy);
        const ndcX = (sx / n) * reach;
        const ndcY = (sy / n) * reach;
        const px = ((ndcX + 1) / 2) * viewport.width;
        const py = ((1 - ndcY) / 2) * viewport.height;
        const label = `tap ${name} r${reach}`;
        const frames = await record(page, async () => {
          if (viewport.mobile) await page.touchscreen.tap(px, py);
          else await page.mouse.click(px, py);
          await waitGame(page, 5);
        });
        writeFileSync(`${OUT}/${viewport.name}-${label.replace(/\s+/g, '_')}.json`, JSON.stringify(frames));
        results.push({ viewport: viewport.name, ...summarise(label, frames) });
      }
    }
    if (SCEN.includes('drag')) {
      // One finger dragged down the screen (to look further up it), then a tap to walk.
      const cdp = await context.newCDPSession(page);
      const swipe = async (x0: number, y0: number, x1: number, y1: number): Promise<void> => {
        if (!viewport.mobile) {
          await page.mouse.move(x0, y0);
          await page.mouse.down();
          for (let k = 1; k <= 12; k += 1) await page.mouse.move(x0 + ((x1 - x0) * k) / 12, y0 + ((y1 - y0) * k) / 12);
          await page.mouse.up();
          return;
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
        for (let k = 1; k <= 12; k += 1) {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * k) / 12, y: y0 + ((y1 - y0) * k) / 12 }] });
          await page.waitForTimeout(16);
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      };
      for (const [name, dy] of [['drag-down-quarter', 0.25], ['drag-down-half', 0.5]] as const) {
        const spot = await runwayFor(page, 0, 1, 20);
        if (!spot) continue;
        await standAt(page, spot.x, spot.z);
        const frames = await record(page, async () => {
          await swipe(viewport.width / 2, viewport.height * 0.3, viewport.width / 2, viewport.height * (0.3 + dy));
          await waitGame(page, 0.5);
          // A tap to walk up the screen while the view is still dragged out.
          const px = viewport.width / 2;
          const py = viewport.height * 0.2;
          if (viewport.mobile) await page.touchscreen.tap(px, py);
          else await page.mouse.click(px, py);
          await waitGame(page, 7);
        });
        writeFileSync(`${OUT}/${viewport.name}-${name}.json`, JSON.stringify(frames));
        results.push({ viewport: viewport.name, ...summarise(name, frames) });
      }
    }
    if (SCEN.includes('zoom')) {
      for (const zoom of [2, 3.5, 99]) {
        const spot = await runwayFor(page, 0, -1, 30);
        if (!spot) continue;
        // The player's own zoom path (pinch, wheel, +): nudged from 1, so any cap it has applies.
        await page.evaluate((z) => { const c = (window as any).game.camera; c.snapZoomTarget(1); c.nudgeZoom(z - 1); c.snapZoomTarget(c.targetZoom); }, zoom);
        await standAt(page, spot.x, spot.z);
        const label = `zoom ${zoom} key down`;
        const frames = await record(page, () => keyWalk(page, ['KeyS'], 3, 1.5));
        writeFileSync(`${OUT}/${viewport.name}-${label.replace(/\s+/g, '_')}.json`, JSON.stringify(frames));
        results.push({ viewport: viewport.name, ...summarise(label, frames) });
      }
      await page.evaluate(() => (window as any).game.camera.snapZoomTarget(1));
    }
    if (SCEN.includes('tour')) {
      // A wander: random taps all over the screen, the way a child walks a phone round the park.
      let s = 12345;
      const rnd = (): number => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
      const frames = await record(page, async () => {
        for (let i = 0; i < Number(process.env.MEASURE_TOUR_TAPS ?? 30); i += 1) {
          const ndcX = rnd() * 1.8 - 0.9;
          const ndcY = rnd() * 1.8 - 0.9;
          const px = ((ndcX + 1) / 2) * viewport.width;
          const py = ((1 - ndcY) / 2) * viewport.height;
          if (viewport.mobile) await page.touchscreen.tap(px, py);
          else await page.mouse.click(px, py);
          await waitGame(page, 2.5 + rnd() * 2);
        }
      });
      writeFileSync(`${OUT}/${viewport.name}-tour.json`, JSON.stringify(frames));
      results.push({ viewport: viewport.name, ...summarise('tour', frames) });
    }
    if (SCEN.includes('keys')) for (const [name, keys] of Object.entries(KEY_DIRS)) {
      const sx = (keys.includes('KeyD') ? 1 : 0) - (keys.includes('KeyA') ? 1 : 0);
      const sy = (keys.includes('KeyW') ? 1 : 0) - (keys.includes('KeyS') ? 1 : 0);
      for (const sprint of [false, true]) {
        const speed = sprint ? 11.1 : 7.4;
        const spot = await runwayFor(page, sx, sy, speed * 4 + 4);
        if (!spot) {
          say(`  no runway for ${name}`);
          continue;
        }
        await standAt(page, spot.x, spot.z);
        const label = `key ${name}${sprint ? ' sprint' : ''}`;
        const frames = await record(page, () => keyWalk(page, keys, 4, 1.5, sprint));
        writeFileSync(`${OUT}/${viewport.name}-${label.replace(/\s+/g, '_')}.json`, JSON.stringify(frames));
        results.push({ viewport: viewport.name, ...summarise(label, frames) });
      }
    }
  } finally {
    await browser.close();
  }
}
writeFileSync(`${OUT}/summary.json`, JSON.stringify(results, null, 1));
