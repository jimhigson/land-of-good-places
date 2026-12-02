// QA #793: walk her about on a deployed site, record where her feet / hat / label land on every drawn frame.
// usage: node run.mjs <site preview|live> <screen desktop|iphone|iphone-webkit> <part park|bridge|interiors|ride|keychain>
import { writeFileSync, mkdirSync } from 'node:fs';
import { launch, open, SCREENS, install, record, summarise, waitGame, nextFrames } from './lib.mjs';

const [site, screenName, partName] = process.argv.slice(2);
const screen = SCREENS[screenName];
const log = [];
const results = [];
mkdirSync('results', { recursive: true });
const tag = `${site}-${screenName}`;
const shot = async (page, name) => {
  const path = `shots/${partName}-${name}-${tag}.png`;
  await page.screenshot({ path });
  return path;
};
const out = () => writeFileSync(`results/${tag}-${partName}${process.env.RIDES ? '-' + process.env.RIDES.replace(/\W+/g, '') : ''}.json`, JSON.stringify({ site, screen: screenName, part: partName, results, log }, null, 1));
const add = (label, frames, extra = {}) => {
  if (process.env.DUMP) { mkdirSync('frames', { recursive: true }); writeFileSync(`frames/${tag}-${partName}-${label.replace(/[^\w.-]+/g, '_')}.json`, JSON.stringify(frames)); }
  const s = { label, ...summarise(frames), ...extra };
  results.push(s);
  console.log(`${tag} ${label}: ${JSON.stringify(s)}`);
  out();
  return s;
};

const KEYS = { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], 'down-left': ['KeyS', 'KeyA'], 'down-right': ['KeyS', 'KeyD'], 'up-left': ['KeyW', 'KeyA'], 'up-right': ['KeyW', 'KeyD'] };
const VEC = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0], 'down-left': [-1, -1], 'down-right': [1, -1], 'up-left': [-1, 1], 'up-right': [1, 1] };

async function holdKeys(page, keys, seconds) {
  for (const k of keys) await page.keyboard.down(k);
  try { await waitGame(page, seconds); } finally { for (const k of [...keys].reverse()) await page.keyboard.up(k); }
}

// ---- touch / pointer gestures -------------------------------------------------
const px = (ndcX, ndcY) => [((ndcX + 1) / 2) * screen.width, ((1 - ndcY) / 2) * screen.height];
async function synthPointer(page, type, id, x, y, primary) {
  await page.evaluate(({ type, id, x, y, primary }) => {
    const canvas = document.querySelector('canvas');
    const target = type === 'pointerdown' ? canvas : (document.elementFromPoint(x, y) ?? canvas);
    canvas.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: primary, clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
  }, { type, id, x, y, primary });
}
async function tap(page, ndcX, ndcY) {
  const [x, y] = px(ndcX, ndcY);
  if (!screen.touch) return page.mouse.click(x, y);
  if (screen.engine === 'chromium') return page.touchscreen.tap(x, y);
  // WebKit: Playwright's touchscreen, which is what a finger produces there.
  return page.touchscreen.tap(x, y);
}
async function drag(page, x0, y0, x1, y1, steps = 14) {
  if (!screen.touch) {
    await page.mouse.move(x0, y0); await page.mouse.down();
    for (let k = 1; k <= steps; k++) { await page.mouse.move(x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps); await nextFrames(page, 1); }
    await page.mouse.up();
    return;
  }
  if (screen.engine === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
    for (let k = 1; k <= steps; k++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * k) / steps, y: y0 + ((y1 - y0) * k) / steps, id: 1 }] });
      await nextFrames(page, 1);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    return;
  }
  await synthPointer(page, 'pointerdown', 7, x0, y0, true);
  for (let k = 1; k <= steps; k++) { await synthPointer(page, 'pointermove', 7, x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps, true); await nextFrames(page, 1); }
  await synthPointer(page, 'pointerup', 7, x1, y1, true);
}
/** One two-finger pinch about the middle: spread (zoom in) when `outward`. */
async function pinch(page, outward) {
  const cx = screen.width / 2, cy = screen.height / 2;
  const r0 = outward ? 40 : 170, r1 = outward ? 170 : 40, steps = 10;
  const pts = (r) => [{ x: cx, y: cy - r, id: 1 }, { x: cx, y: cy + r, id: 2 }];
  if (screen.engine === 'chromium' && screen.touch) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(r0) });
    for (let k = 1; k <= steps; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(r0 + ((r1 - r0) * k) / steps) }); await nextFrames(page, 1); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    return;
  }
  const [a, b] = pts(r0);
  await synthPointer(page, 'pointerdown', 21, a.x, a.y, true);
  await synthPointer(page, 'pointerdown', 22, b.x, b.y, false);
  for (let k = 1; k <= steps; k++) {
    const [p, q] = pts(r0 + ((r1 - r0) * k) / steps);
    await synthPointer(page, 'pointermove', 21, p.x, p.y, true);
    await synthPointer(page, 'pointermove', 22, q.x, q.y, false);
    await nextFrames(page, 1);
  }
  const [p, q] = pts(r1);
  await synthPointer(page, 'pointerup', 21, p.x, p.y, true);
  await synthPointer(page, 'pointerup', 22, q.x, q.y, false);
}
const targetZoom = (page) => page.evaluate(() => window.game.camera.targetZoom);
/** Zoom all the way, the way this screen's player would: + / - keys on desktop, pinches on touch. */
async function zoomAll(page, inward) {
  let stuck = 0;
  for (let i = 0; i < 120 && stuck < 4; i++) {
    const before = await targetZoom(page);
    if (screen.touch) await pinch(page, inward);
    else { await page.keyboard.press(inward ? 'Equal' : 'Minus'); await nextFrames(page, 2); }
    const after = await targetZoom(page);
    stuck = Math.abs(after - before) > 1e-6 ? 0 : stuck + 1;
  }
  await waitGame(page, 1.5);
  return page.evaluate(() => window.game.camera.zoom);
}
async function standAt(page, s) {
  if (await selectionOpen(page)) await clearUi(page);
  await ensureRunning(page);
  await page.evaluate((s) => { const g = window.game; g.player.teleport(s.x, s.z); if (g.camera.snapToPlayer) g.camera.snapToPlayer(g.player.position); else g.camera.snapTo(g.player.position); }, s);
  await waitGame(page, 1.2);
}
/** A clear spot near `near` from which she can walk `len` m in screen direction (sx, sy). */
function runway(page, near, sx, sy, len) {
  return page.evaluate(({ near, sx, sy, len }) => {
    const g = window.game; const f = g.camera.forward; const r = g.camera.right; const n = Math.hypot(sx, sy);
    const dx = (r.x * sx + f.x * sy) / n, dz = (r.z * sx + f.z * sy) / n;
    const clear = (x, z) => { for (let s = 0; s <= len; s += 0.5) if (!g.world.collision.isClearCircle(x + dx * s, z + dz * s, 1.0)) return false; return true; };
    for (let ring = 0; ring <= 60; ring += 2) {
      const around = Math.max(1, Math.round(ring * 1.5));
      for (let k = 0; k < around; k++) { const a = (k / around) * Math.PI * 2; const x = near.x + Math.cos(a) * ring, z = near.z + Math.sin(a) * ring; if (clear(x, z)) return { x, z }; }
    }
    return null;
  }, { near, sx, sy, len });
}
/** Walk one way: keys on desktop; taps on touch (a tap every second, at 0.7 of the way to the edge). */
async function walk(page, dir, seconds, how = screen.touch ? 'tap' : 'key') {
  if (how === 'key') return holdKeys(page, KEYS[dir], seconds);
  const [vx, vy] = VEC[dir]; const n = Math.hypot(vx, vy);
  const end = (await page.evaluate(() => window.game.frameContext.elapsed)) + seconds;
  while ((await page.evaluate(() => window.game.frameContext.elapsed)) < end) {
    await tap(page, (vx / n) * 0.7, (vy / n) * 0.7);
    await waitGame(page, 1.0);
  }
}
const selectionOpen = (page) => page.evaluate(() => {
  const g = window.game;
  return [g.shopping?.uiOpen && 'shop', g.world?.facePaintStall?.uiOpen && 'facepaint', (g.miniGames?.active || g.miniGames?.frozen) && 'minigame', g.player?.riding && 'riding', g.selection?.sticky?.id].filter(Boolean).join(',');
});
async function clearUi(page) {
  // Escape toggles the pause menu in this game, so press it only for something actually open,
  // then make sure the park is running again.
  await page.evaluate(() => { const g = window.game; if (g.miniGames?.active || g.miniGames?.frozen) g.miniGames.abandon(); });
  for (let i = 0; i < 4; i++) {
    const open = await page.evaluate(() => { const g = window.game; return !!(g.shopping?.uiOpen || g.world?.facePaintStall?.uiOpen || g.selection?.sticky); });
    if (!open) break;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  }
  for (let i = 0; i < 40; i++) {
    const busy = await page.evaluate(() => { const g = window.game; return !!(g.miniGames?.active || g.miniGames?.frozen || g.player?.riding); });
    if (!busy) break;
    await page.waitForTimeout(250);
  }
  await ensureRunning(page);
}
async function ensureRunning(page) {
  for (let tries = 0; tries < 3; tries++) {
    let moving = false;
    for (let k = 0; k < 6 && !moving; k++) { await page.waitForTimeout(30); moving = await page.evaluate(() => window.game.frameContext.dt > 0); }
    if (moving) return;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  }
  log.push('WARNING: the park stayed paused');
}

async function park(page) {
  const SPAWN = { x: 2.1, z: 44 };
  await install(page);
  add('rest at spawn, zoom 1', await record(page, () => waitGame(page, 1.5)));
  await shot(page, 'rest-z1');
  // 1. zoom 1, all eight directions.
  const how = screen.touch ? 'tap' : 'key';
  for (const dir of Object.keys(KEYS)) {
    const [sx, sy] = VEC[dir];
    const spot = (await runway(page, SPAWN, sx, sy, 14)) ?? SPAWN;
    await standAt(page, spot);
    const fr = await record(page, async () => { await walk(page, dir, 2.5, how); await waitGame(page, 0.8); });
    const sel = await selectionOpen(page);
    add(`zoom 1, ${how} ${dir}`, fr, sel ? { tapSelected: sel } : {});
    if (sel) await clearUi(page);
  }
  // 2. Long walk towards the bottom of the screen, from the spawn, at zoom 1 (slopes, whatever is there).
  await standAt(page, SPAWN);
  {
    const fr = await record(page, async () => { await walk(page, 'down', 14, 'key'); });
    add('zoom 1, long walk down the screen (key S, 14 s) from spawn', fr);
    await shot(page, 'long-down-z1');
  }
  if (screen.touch) {
    await standAt(page, SPAWN);
    const fr = await record(page, async () => { await walk(page, 'down', 10, 'tap'); });
    const sel = await selectionOpen(page);
    add('zoom 1, long walk down by repeated taps at the bottom (10 s) from spawn', fr, sel ? { tapSelected: sel } : {});
    if (sel) await clearUi(page);
  }
  // 3. Closest zoom.
  await standAt(page, SPAWN);
  const closest = await zoomAll(page, true);
  add(`closest zoom reached (${closest.toFixed(2)}), rest`, await record(page, () => waitGame(page, 1.2)));
  await shot(page, 'closest-rest');
  for (const dir of ['down', 'up', 'left', 'right', 'down-right']) {
    const [sx, sy] = VEC[dir];
    const spot = (await runway(page, SPAWN, sx, sy, 12)) ?? SPAWN;
    await standAt(page, spot);
    let midShot = null;
    const fr = await record(page, async () => {
      if (dir === 'down') {
        for (const k of KEYS.down) await page.keyboard.down(k);
        await waitGame(page, 1.4);
        midShot = await shot(page, 'closest-walk-down');
        await waitGame(page, 1.4);
        for (const k of KEYS.down) await page.keyboard.up(k);
      } else await walk(page, dir, 2.8, 'key');
      await waitGame(page, 0.8);
    });
    add(`closest zoom ${closest.toFixed(2)}, key ${dir}`, fr, midShot ? { shot: midShot } : {});
  }
  if (screen.touch) {
    const spot = (await runway(page, SPAWN, 0, -1, 12)) ?? SPAWN;
    await standAt(page, spot);
    const fr = await record(page, async () => { await walk(page, 'down', 4, 'tap'); });
    const sel = await selectionOpen(page);
    add(`closest zoom ${closest.toFixed(2)}, taps down`, fr, sel ? { tapSelected: sel } : {});
    if (sel) await clearUi(page);
  }
  await standAt(page, SPAWN);
  {
    const fr = await record(page, async () => { await walk(page, 'down', 12, 'key'); });
    add(`closest zoom ${closest.toFixed(2)}, long walk down the screen (12 s) from spawn`, fr);
  }
  // 4. Zoomed right out.
  await standAt(page, SPAWN);
  const furthest = await zoomAll(page, false);
  add(`furthest zoom (${furthest.toFixed(2)}), rest`, await record(page, () => waitGame(page, 1.0)));
  for (const dir of ['down', 'up', 'left', 'right']) {
    const [sx, sy] = VEC[dir];
    const spot = (await runway(page, SPAWN, sx, sy, 12)) ?? SPAWN;
    await standAt(page, spot);
    const fr = await record(page, async () => { await walk(page, dir, 2.5, 'key'); await waitGame(page, 0.6); });
    add(`furthest zoom ${furthest.toFixed(2)}, key ${dir}`, fr);
    if (dir === 'down') await shot(page, 'furthest-after-down');
  }
  // 5. Back to zoom 1 the player's way, then drag the view and walk.
  for (let i = 0; i < 60; i++) {
    const z = await targetZoom(page);
    if (Math.abs(z - 1) < 0.06) break;
    if (screen.touch) await pinch(page, z < 1); else { await page.keyboard.press(z < 1 ? 'Equal' : 'Minus'); await nextFrames(page, 2); }
  }
  await waitGame(page, 1);
  const z1 = await page.evaluate(() => window.game.camera.zoom);
  for (const [name, dx, dy] of [['down', 0, 1], ['right', 1, 0], ['up', 0, -1], ['left', -1, 0]]) {
    await standAt(page, SPAWN);
    await waitGame(page, 1.0);
    const x0 = screen.width / 2 - (dx * screen.width) / 4, y0 = screen.height / 2 - (dy * screen.height) / 4;
    const x1 = x0 + (dx * screen.width) / 2, y1 = y0 + (dy * screen.height) / 2;
    let after = null;
    const fr = await record(page, async () => {
      await drag(page, x0, y0, x1, y1);
      await waitGame(page, 0.3);
      if (name === 'down' || name === 'right') after = await shot(page, `drag-${name}-released`);
      // Then walk on, towards the bottom of the screen (the worst way), by key; on touch by taps too.
      await walk(page, 'down', 2.5, 'key');
      if (name === 'down') await shot(page, `drag-down-then-walked`);
      await waitGame(page, 3.5);
    });
    add(`zoom ${z1.toFixed(2)}, half-screen drag ${name}, release, walk down`, fr, after ? { shot: after } : {});
  }
  if (screen.touch) {
    await standAt(page, SPAWN);
    const fr = await record(page, async () => {
      await drag(page, screen.width / 2, screen.height / 4, screen.width / 2, (3 * screen.height) / 4);
      await waitGame(page, 0.3);
      await walk(page, 'down', 3, 'tap');
      await waitGame(page, 3);
    });
    const sel = await selectionOpen(page);
    add(`zoom ${z1.toFixed(2)}, half-screen drag down, release, taps down`, fr, sel ? { tapSelected: sel } : {});
    if (sel) await clearUi(page);
  }
}

async function bridge(page) {
  await install(page);
  await waitGame(page, 1);
  const along = await page.evaluate(() => {
    const g = window.game; const f = g.player.facing; const dx = Math.sin(f), dz = Math.cos(f);
    return { x: dx * g.camera.right.x + dz * g.camera.right.z, y: dx * g.camera.forward.x + dz * g.camera.forward.z, at: g.player.position.toArray() };
  });
  const snap = (v) => (Math.abs(v) < 0.38 ? 0 : Math.sign(v));
  const keysFor = (x, y) => [...(y > 0 ? ['KeyW'] : y < 0 ? ['KeyS'] : []), ...(x > 0 ? ['KeyD'] : x < 0 ? ['KeyA'] : [])];
  const start = await page.evaluate(() => ({ x: window.game.player.position.x, z: window.game.player.position.z }));
  for (const zoomIn of [false, true]) {
    let zl = '1';
    if (zoomIn) zl = (await zoomAll(page, true)).toFixed(2);
    await standAt(page, start);
    for (const [name, sign] of [['along the deck', 1], ['back again', -1]]) {
      const keys = keysFor(snap(along.x) * sign, snap(along.y) * sign);
      const fr = await record(page, async () => { await holdKeys(page, keys, 2.6); await waitGame(page, 0.8); });
      add(`bridge zoom ${zl}, ${name} (${keys.join('+')})`, fr);
      if (name === 'along the deck') await shot(page, `bridge-z${zoomIn ? 'max' : '1'}`);
    }
    // And a long walk straight down the screen from the bridge, over whatever slopes lie that way.
    await standAt(page, start);
    const fr = await record(page, async () => { await holdKeys(page, ['KeyS'], 10); await waitGame(page, 0.6); });
    const ys = fr.map((f) => f.y);
    add(`bridge zoom ${zl}, long walk down the screen (10 s)`, fr, { climb: +(Math.max(...ys) - Math.min(...ys)).toFixed(2) });
    await standAt(page, start);
    const fr2 = await record(page, async () => { await holdKeys(page, ['KeyW'], 10); await waitGame(page, 0.6); });
    const ys2 = fr2.map((f) => f.y);
    add(`bridge zoom ${zl}, long walk up the screen (10 s)`, fr2, { climb: +(Math.max(...ys2) - Math.min(...ys2)).toFixed(2) });
  }
}

async function interiors(browser) {
  for (const path of ['/hotel', '/library', '/reptile-house', '/castle?deck=0']) {
    const { ctx, page } = await open(browser, screen, site, path, log);
    try {
      await waitGame(page, 3);
      await install(page);
      const where = path.replace(/[^a-z0-9]+/g, '');
      add(`${path} rest`, await record(page, () => waitGame(page, 1.5)));
      await shot(page, `${where}-rest`);
      const home = await page.evaluate(() => ({ x: window.game.player.position.x, z: window.game.player.position.z }));
      for (const dir of ['down', 'up', 'left', 'right']) {
        const fr = await record(page, async () => { await holdKeys(page, KEYS[dir], 1.6); await waitGame(page, 0.6); });
        add(`${path} zoom 1 key ${dir}`, fr);
        await page.evaluate((s) => { const g = window.game; g.player.teleport(s.x, s.z); }, home);
        await waitGame(page, 0.8);
      }
      const closest = await zoomAll(page, true);
      add(`${path} closest zoom ${closest.toFixed(2)} rest`, await record(page, () => waitGame(page, 1.0)));
      const fr = await record(page, async () => { await holdKeys(page, KEYS.down, 1.6); await waitGame(page, 0.6); });
      add(`${path} closest zoom ${closest.toFixed(2)} key down`, fr);
      await shot(page, `${where}-closest`);
      // Did she end up still inside? (a play-bound or room change would show here)
      log.push(`${path}: place after walks = ${await page.evaluate(() => JSON.stringify({ indoor: window.game.player.position.toArray().map((v) => +v.toFixed(1)) }))}`);
    } catch (e) {
      log.push(`${path}: THREW ${String(e).slice(0, 300)}`);
    } finally { await ctx.close(); }
  }
}

async function ride(browser) {
  for (const path of (process.env.RIDES ?? '/slide,/rail-race').split(',')) {
    const { ctx, page } = await open(browser, screen, site, path, log);
    try {
      await waitGame(page, 1);
      await install(page);
      const riding = () => page.evaluate(() => ({ riding: !!window.game.player.riding, override: !!window.game.cameraOverride }));
      log.push(`${path}: at start ${JSON.stringify(await riding())}`);
      await waitGame(page, 3);
      const name = path.slice(1);
      await shot(page, `${name}-onboard`);
      // Get off: let the slide finish on its own; Escape off the rail race.
      let off = false;
      const t0 = Date.now();
      if (path === '/rail-race') {
        const level = page.getByRole('button', { name: /Level 1/ }).first();
        if (await level.isVisible().catch(() => false)) { await level.click(); log.push('/rail-race: chose Level 1'); }
      }
      const fr = await record(page, async () => {
        for (let i = 0; i < 150; i++) {
          if (path === '/rail-race') for (let k = 0; k < 6; k++) { await tap(page, 0, -0.3); await page.waitForTimeout(80); }
          const r = await riding();
          if (!r.riding && !r.override) { off = true; break; }
          if (i % 3 === 2) {
            const chip = page.getByRole('button', { name: /get off|off|leave|exit/i }).first();
            if (await chip.isVisible().catch(() => false)) { log.push(`${path}: pressed "${await chip.innerText().catch(() => '?')}"`); await chip.click().catch(() => {}); }
          }
          await waitGame(page, 1);
        }
        await waitGame(page, 2.5);
      });
      const live = fr.filter((f) => !f.exc);
      add(`${path}: frames after getting off`, live, { gotOff: off, secs: ((Date.now() - t0) / 1000).toFixed(0), ...afterHandback(fr) });
      await shot(page, `${name}-off`);
      const after = await record(page, async () => { await holdKeys(page, KEYS.down, 2); await waitGame(page, 0.6); });
      add(`${path}: walk down after getting off`, after);
    } catch (e) {
      log.push(`${path}: THREW ${String(e).slice(0, 300)}`);
    } finally { await ctx.close(); }
  }
}

async function keychain(browser) {
  const { ctx, page } = await open(browser, screen, site, '/keychain-stall', log);
  try {
    await waitGame(page, 2);
    await install(page);
    const state = () => page.evaluate(() => ({ override: !!window.game.camera.focusOverrideActive, zoom: +window.game.camera.zoom.toFixed(2), shop: !!window.game.shopping?.uiOpen }));
    let s = await state();
    for (let i = 0; i < 20 && !s.override; i++) { await waitGame(page, 0.5); s = await state(); }
    await waitGame(page, 2.5);
    log.push(`keychain: open ${JSON.stringify(await state())}`);
    await shot(page, 'keychain-open');
    const fr = await record(page, async () => {
      for (let i = 0; i < 3; i++) { if (!(await state()).override && !(await state()).shop) break; await page.keyboard.press('Escape'); await waitGame(page, 0.6); }
      await ensureRunning(page);
      await waitGame(page, 2.5);
    });
    log.push(`keychain: after Escape ${JSON.stringify(await state())}`);
    add('keychain: frames after closing (follow only)', fr);
    await shot(page, 'keychain-closed');
  } finally { await ctx.close(); }
}


/** After a snap (a focus jump over 3 m between frames) or a ride/shot handing back: how the focus lift and her feet move. */
function afterHandback(frames) {
  let at = -1;
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1], b = frames[i];
    const jump = Math.hypot(b.fpx - a.fpx, b.fpy - a.fpy, b.fpz - a.fpz);
    if (jump > 3 || (a.exc && !b.exc)) at = i;
  }
  if (at < 0) return { handback: 'none found' };
  const t0 = frames[at].t;
  const win = frames.slice(at).filter((f) => !f.exc && f.t - t0 <= 0.8);
  const end = frames.slice(at).filter((f) => !f.exc);
  if (win.length < 3) return { handback: 'too few frames after it' };
  const pick = (dt) => { const f = win.reduce((best, g) => (Math.abs(g.t - t0 - dt) < Math.abs(best.t - t0 - dt) ? g : best), win[0]); return { lift: +f.lift.toFixed(3), feetY: +f.fy.toFixed(3) }; };
  const fys = win.map((f) => f.fy), lifts = win.map((f) => f.lift);
  const f0 = frames[at];
  const after15 = frames.slice(at).filter((f) => !f.exc && f.t - t0 <= 1.5);
  let moveMax = 0;
  for (const f of after15) moveMax = Math.max(moveMax, Math.hypot(f.fpx - f0.fpx, f.fpy - f0.fpy, f.fpz - f0.fpz));
  const lifts15 = after15.map((f) => f.lift);
  return {
    focusMoveMax15: +moveMax.toFixed(3), liftAtSnap: +f0.lift.toFixed(3), liftAt15: +after15.at(-1).lift.toFixed(3),
    liftRange15: +(Math.max(...lifts15) - Math.min(...lifts15)).toFixed(3), feetAtSnap: +f0.fy.toFixed(3), feetAt15: +after15.at(-1).fy.toFixed(3),
    handbackAt: +(t0 - frames[0].t).toFixed(2),
    first: pick(0), at0_1: pick(0.1), at0_3: pick(0.3), at0_6: pick(0.6),
    settledLift: +end[end.length - 1].lift.toFixed(3),
    liftRange08: +(Math.max(...lifts) - Math.min(...lifts)).toFixed(3),
    feetYRange08: +(Math.max(...fys) - Math.min(...fys)).toFixed(3),
  };
}

/** Pinch fully in, upright; then turn the screen on its side and watch the zoom and her framing ease. */
async function rotate(page) {
  const SPAWN = { x: 2.1, z: 44 };
  await install(page);
  const upright = screen.touch ? { width: screen.width, height: screen.height } : { width: screen.height, height: screen.width };
  const turned = { width: upright.height, height: upright.width };
  await page.setViewportSize(upright);
  await waitGame(page, 0.5);
  await standAt(page, SPAWN);
  const closest = await zoomAll(page, true);
  add(`upright ${upright.width}x${upright.height}, pinched fully in (${closest.toFixed(2)}), rest`, await record(page, () => waitGame(page, 1.0)));
  await shot(page, 'rotate-0-upright-closest');
  let turnShot = null;
  const fr = await record(page, async () => {
    await waitGame(page, 0.3);
    await page.setViewportSize(turned);
    turnShot = await shot(page, 'rotate-1-just-turned');
    await waitGame(page, 2.2);
  });
  await shot(page, 'rotate-2-turned-settled');
  // The turn itself is the frame where the viewport changes; judge everything after it.
  const k = fr.findIndex((f, i) => i > 0 && (f.vw !== fr[i - 1].vw || f.vh !== fr[i - 1].vh));
  const after = k < 0 ? [] : fr.slice(k);
  const zs = after.map((f) => f.zoom);
  let maxDz = 0, maxDfy = 0, maxDhy = 0;
  for (let i = 1; i < after.length; i++) {
    maxDz = Math.max(maxDz, Math.abs(after[i].zoom - after[i - 1].zoom) / Math.max(after[i].dt, 1e-3));
    maxDfy = Math.max(maxDfy, Math.abs(after[i].fy - after[i - 1].fy));
    maxDhy = Math.max(maxDhy, Math.abs(after[i].hy - after[i - 1].hy));
  }
  const final = zs[zs.length - 1];
  const t0 = after[0]?.t ?? 0;
  const settle = after.find((f, i) => after.slice(i).every((g) => Math.abs(g.zoom - final) < 0.02));
  const lastSecond = after.filter((f) => f.t - t0 >= 1.2);
  add(`turned to ${turned.width}x${turned.height} after pinching in`, after, {
    zoomBefore: +(fr[0]?.zoom ?? 0).toFixed(2), zoomFirstAfter: +(zs[0] ?? 0).toFixed(2), zoomFinal: +(final ?? 0).toFixed(2), targetFinal: +(after.at(-1)?.tz ?? 0).toFixed(2),
    zoomSettledAfterS: settle ? +(settle.t - t0).toFixed(2) : null,
    maxZoomRatePerS: +maxDz.toFixed(2), maxFeetStepPerFrame: +maxDfy.toFixed(4), maxHeadStepPerFrame: +maxDhy.toFixed(4),
    firstFrame: after[0] ? { feetY: +after[0].fy.toFixed(3), headY: +after[0].hy.toFixed(3) } : null,
    settled: lastSecond.length ? { feetY: +lastSecond.at(-1).fy.toFixed(3), headY: +lastSecond.at(-1).hy.toFixed(3) } : null,
    framesAfterTurn: after.length, shot: turnShot,
  });
  // Then walk towards the camera, turned, at whatever zoom she now has.
  const spot = (await runway(page, SPAWN, 0, -1, 12)) ?? SPAWN;
  await standAt(page, spot);
  let mid = null;
  const walkFr = await record(page, async () => {
    for (const key of KEYS.down) await page.keyboard.down(key);
    await waitGame(page, 1.2);
    mid = await shot(page, 'rotate-3-turned-walk-down');
    await waitGame(page, 1.2);
    for (const key of KEYS.down) await page.keyboard.up(key);
    await waitGame(page, 0.8);
  });
  add(`turned ${turned.width}x${turned.height}, key down`, walkFr, { shot: mid });
  const side = (await runway(page, SPAWN, 1, 0, 12)) ?? SPAWN;
  await standAt(page, side);
  add(`turned ${turned.width}x${turned.height}, key right`, await record(page, async () => { await holdKeys(page, KEYS.right, 2.2); await waitGame(page, 0.8); }));
  await page.setViewportSize({ width: screen.width, height: screen.height });
  await waitGame(page, 0.5);
}

/** Steer by keys towards a world point, re-aiming every quarter second, until a snap happens or time runs out. */
async function steerUntilSnap(page, target, seconds) {
  const start = await page.evaluate(() => window.game.frameContext.elapsed);
  const n0 = await page.evaluate(() => window.__snaps.length);
  let held = [];
  try {
    while (true) {
      const st = await page.evaluate(({ target, n0 }) => {
        const g = window.game; const p = g.player.position;
        const dx = target.x - p.x, dz = target.z - p.z; const d = Math.hypot(dx, dz) || 1;
        const sx = (dx * g.camera.right.x + dz * g.camera.right.z) / d, sy = (dx * g.camera.forward.x + dz * g.camera.forward.z) / d;
        return { sx, sy, t: g.frameContext.elapsed, snapped: window.__snaps.length > n0 };
      }, { target, n0 });
      if (st.snapped || st.t - start > seconds) return st.snapped;
      const q = (v) => (Math.abs(v) < 0.38 ? 0 : Math.sign(v));
      const keys = [...(q(st.sy) > 0 ? ['KeyW'] : q(st.sy) < 0 ? ['KeyS'] : []), ...(q(st.sx) > 0 ? ['KeyD'] : q(st.sx) < 0 ? ['KeyA'] : [])];
      if (keys.join() !== held.join()) { for (const k of held) await page.keyboard.up(k); for (const k of keys) await page.keyboard.down(k); held = keys; }
      await waitGame(page, 0.25);
    }
  } finally { for (const k of held) await page.keyboard.up(k); }
}

/** Hold keys until a snap happens (a door's iris) or time runs out. */
async function holdUntilSnap(page, keys, seconds) {
  const start = await page.evaluate(() => window.game.frameContext.elapsed);
  const n0 = await page.evaluate(() => window.__snaps.length);
  for (const k of keys) await page.keyboard.down(k);
  try {
    while (true) {
      const st = await page.evaluate((n0) => ({ t: window.game.frameContext.elapsed, snapped: window.__snaps.length > n0 }), n0);
      if (st.snapped) return true;
      if (st.t - start > seconds) return false;
      await page.waitForTimeout(20);
    }
  } finally { for (const k of [...keys].reverse()) await page.keyboard.up(k); }
}

/** Walk in through four doors (seed 5's, the same spots check:first-entry uses) and out again; read where the camera opens. */
async function doors(browser) {
  const DOORS = [
    { name: 'library', path: '/library-door', keys: ['KeyW'] },
    { name: 'reptile', path: '/reptile-house-door', keys: ['KeyW'] },
    { name: 'hotel', path: '/spawn?pos=-7.28,-41.42&facing=225', keys: ['KeyW'] },
    { name: 'castle', path: '/spawn?pos=24.52,-18.17&facing=180', keys: ['KeyW', 'KeyD'] },
  ];
  const opposite = { KeyW: 'KeyS', KeyS: 'KeyW', KeyA: 'KeyD', KeyD: 'KeyA' };
  for (const door of DOORS) {
    const { ctx, page } = await open(browser, screen, site, door.path, log);
    try {
      await waitGame(page, 2.5);
      await install(page);
      await page.evaluate(() => {
        window.__snaps = [];
        const cam = window.game.camera; const prev = { x: NaN, y: NaN, z: NaN };
        const orig = cam.update;
        cam.update = function (...args) {
          orig.apply(this, args);
          const fp = this.focusPoint ?? this.focus;
          if (Math.hypot(fp.x - prev.x, fp.y - prev.y, fp.z - prev.z) > 3) window.__snaps.push(args[0].elapsed);
          prev.x = fp.x; prev.y = fp.y; prev.z = fp.z;
        };
      });
      await waitGame(page, 0.5);
      let inOk = false;
      let early = null;
      const frIn = await record(page, async () => {
        inOk = await holdUntilSnap(page, door.keys, 6);
        if (inOk) { await waitGame(page, 0.12); early = await shot(page, `door-${door.name}-in-0.1s`); }
        await waitGame(page, 1.6);
      });
      add(`${door.name}: walked in through the door`, frIn, { snapped: inOk, ...afterHandback(frIn), earlyShot: early });
      if (inOk) await shot(page, `door-${door.name}-in-settled`);
      if (!inOk) continue;
      let outOk = false;
      const back = door.keys.map((k) => opposite[k]);
      const frOut = await record(page, async () => { outOk = await holdUntilSnap(page, back, 5); await waitGame(page, 1.6); });
      add(`${door.name}: walked out through the door (${back.join('+')})`, frOut, { snapped: outOk, ...afterHandback(frOut) });
      if (outOk) await shot(page, `door-${door.name}-out-settled`);
    } catch (e) {
      log.push(`${door.path}: THREW ${String(e).slice(0, 300)}`);
    } finally { await ctx.close(); }
  }
}

const browser = await launch(screen.engine);
const t0 = Date.now();
try {
  if (partName === 'park' || partName === 'bridge' || partName === 'rotate') {
    const { ctx, page, patched } = await open(browser, screen, site, partName === 'bridge' ? '/bridge' : '/spawn?pos=2.1,44&facing=45', log);
    log.push(`instrument sites patched: ${patched()}`);
    await waitGame(page, 2);
    try {
      if (partName === 'park') await park(page);
      else if (partName === 'bridge') await bridge(page);
      else await rotate(page);
    } finally { await ctx.close(); }
  } else if (partName === 'interiors') await interiors(browser);
  else if (partName === 'ride') await ride(browser);
  else if (partName === 'keychain') await keychain(browser);
  else if (partName === 'doors') await doors(browser);
} catch (e) {
  log.push(`THREW: ${String(e).slice(0, 500)}`);
  console.error(e);
} finally {
  log.push(`wall clock ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  out();
  await browser.close();
}
