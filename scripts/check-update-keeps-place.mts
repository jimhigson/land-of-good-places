/** PROBE, not for main: reloads a real build under its service worker until a boot never reaches the game, and says why. */
import { chromium } from 'playwright-core';
import { spawnSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const ROOT = process.cwd();
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'probe-'));
for (const v of ['a', 'b']) {
  const r = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', path.join(out, v), '--emptyOutDir'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, APP_VERSION: `probe-${v}` } });
  if (r.status !== 0) throw new Error('build failed');
}
const PORT = 5487; const O = `http://127.0.0.1:${PORT}`;
const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain' };
let root = path.join(out, 'a'); let served: string[] = [];
const server = http.createServer((q, r) => {
  const u = new URL(q.url ?? '/', O); let f = path.join(root, decodeURIComponent(u.pathname));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) {
    if (u.pathname.startsWith('/assets/')) { served.push('404 ' + u.pathname); r.writeHead(404).end(); return; }
    f = path.join(root, 'index.html');
  }
  served.push('200 ' + u.pathname);
  r.writeHead(200, { 'content-type': MIME[path.extname(f)] ?? 'application/octet-stream', 'cache-control': 'public, max-age=0, must-revalidate' }); fs.createReadStream(f).pipe(r);
});
await new Promise<void>((d) => server.listen(PORT, '127.0.0.1', () => d()));
const until = Date.now() + 15 * 60_000; let bad = 0; let boots = 0; const t0 = Date.now();
const T = (): string => ((Date.now() - t0) / 1000).toFixed(2);
for (let life = 0; Date.now() < until && bad < 6; life += 1) {
  root = path.join(out, 'a');
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(out, 'prof-')), { headless: true, viewport: { width: 640, height: 400 }, args: ['--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'] });
  ctx.setDefaultTimeout(60_000); ctx.setDefaultNavigationTimeout(120_000);
  const page = await ctx.newPage(); let ev: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') ev.push(`${T()} console ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => ev.push(`${T()} pageerror ${e}`));
  page.on('crash', () => ev.push(`${T()} CRASH`));
  const cdp = await ctx.newCDPSession(page); await cdp.send('Network.enable'); await cdp.send('Log.enable'); await cdp.send('ServiceWorker.enable').catch(() => {});
  const open = new Map<string, string>();
  cdp.on('Network.requestWillBeSent', (e: any) => open.set(e.requestId, `${T()} ${e.request.url.slice(O.length)} ${e.type} ${e.initiator.type}`));
  cdp.on('Network.responseReceived', (e: any) => open.has(e.requestId) && open.set(e.requestId, open.get(e.requestId) + ` headers@${T()} ${e.response.status} sw=${e.response.fromServiceWorker} src=${e.response.serviceWorkerResponseSource ?? ''}`));
  cdp.on('Network.loadingFinished', (e: any) => open.delete(e.requestId));
  cdp.on('Network.loadingFailed', (e: any) => { ev.push(`${T()} loadingFailed ${open.get(e.requestId) ?? e.requestId}: ${e.errorText} canceled=${e.canceled} ${e.blockedReason ?? ''} ${JSON.stringify(e.corsErrorStatus ?? '')}`); open.delete(e.requestId); });
  cdp.on('Log.entryAdded', (e: any) => ev.push(`${T()} log ${e.entry.source} ${e.entry.text.slice(0, 200)} ${e.entry.url ?? ''}`));
  cdp.on('ServiceWorker.workerVersionUpdated', (e: any) => { for (const v of e.versions) ev.push(`${T()} worker ${v.versionId} ${v.status} ${v.runningStatus}`); });
  cdp.on('ServiceWorker.workerErrorReported', (e: any) => ev.push(`${T()} worker error ${JSON.stringify(e.errorMessage).slice(0, 300)}`));
  const boot = async (what: string, wanted: string): Promise<boolean> => {
    boots += 1;
    let ok = true;
    try {
      await page.waitForFunction((w) => document.querySelector<HTMLScriptElement>('script[type=module][src]')?.src.endsWith(w), wanted, { timeout: 60_000 });
      await page.waitForSelector('.welcome-keep', { timeout: 40_000 });
    } catch { ok = false; }
    if (ok) return true;
    bad += 1;
    const say = await Promise.race([page.evaluate(async () => {
      const got = new Set(performance.getEntriesByType('resource').map((e) => e.name));
      const wantedLinks = [...document.querySelectorAll<HTMLLinkElement>('link[rel=modulepreload]')].map((l) => l.href);
      const main = wantedLinks.find((h) => h.includes('/main-'))!;
      const timed = async (f: () => Promise<unknown>): Promise<string> => { const s = performance.now(); return Promise.race([f().then(String, (e) => 'threw ' + e), new Promise<string>((d) => setTimeout(() => d('no answer in 8 s'), 8000))]).then((x) => `${x} after ${(performance.now() - s).toFixed(0)} ms`); };
      return {
        splash: document.getElementById('boot-splash')?.innerText.slice(0, 200), gate: document.querySelector<HTMLElement>('.update-gate')?.dataset.show, state: document.readyState, visible: document.visibilityState,
        controller: navigator.serviceWorker.controller?.state, now: performance.now(), neverFinished: wantedLinks.filter((h) => !got.has(h)).map((h) => h.split('/').pop()),
        entries: performance.getEntriesByType('resource').filter((e) => /main-|Game-|rapier|parks|farSh|version/.test(e.name)).map((e: any) => `${e.name.split('/').pop()} ${e.initiatorType} ${e.startTime.toFixed(0)}-${e.responseEnd.toFixed(0)} ${e.responseStatus}`),
        fetchMain: await timed(() => fetch(main).then((r) => r.status + ' ' + r.headers.get('content-length'))), importMain: await timed(() => import(/* @vite-ignore */ main).then(() => 'imported')), rapier: await timed(() => import(/* @vite-ignore */ wantedLinks.find((h) => h.includes('/rapier-'))!).then(() => 'imported')),
      };
    }), new Promise((d) => setTimeout(() => d('the page does not answer'), 40_000))]).catch((e) => String(e));
    console.log(`\n==== BAD life ${life} ${what} at ${T()}\n${JSON.stringify(say, null, 1)}\nstill open:\n  ${[...open.values()].slice(0, 30).join('\n  ')}\nevents:\n  ${ev.slice(-60).join('\n  ')}\nserved: ${served.slice(-25).join(' | ')}`);
    return false;
  };
  const entry = (v: string): string => /index-[^"]+\.js/.exec(fs.readFileSync(path.join(out, v, 'index.html'), 'utf8'))![0];
  try {
    await page.goto(`${O}/?seed=5`); await page.evaluate(() => navigator.serviceWorker.ready.then(() => 1)); await page.reload(); await page.evaluate(() => navigator.serviceWorker.ready.then(() => 1));
    await page.evaluate(() => localStorage.setItem('lgp:save', JSON.stringify({ v: 2, purchases: 0, game: {}, at: 1, flags: { createdCharacter: true, arrivedByBus: true } })));
    ev = []; served = []; open.clear(); await page.reload();
    if (await boot('second reload at once', entry('a'))) {
      ev = []; served = []; open.clear(); await page.reload();
      if (await boot('reload from the picker', entry('a'))) {
        await page.click('.welcome-keep'); await page.waitForTimeout(9000);
        await page.keyboard.press('Shift');
        root = path.join(out, 'b'); ev = []; served = []; open.clear(); await page.reload();
        await boot('the swap to B from a playing page', entry('b'));
      }
    }
  } catch (e) { console.log(`life ${life}: ${String(e).slice(0, 300)}`); }
  await Promise.race([ctx.close(), new Promise((d) => setTimeout(d, 20_000))]);
}
console.log(`PROBE: ${bad} bad of ${boots} boots in ${T()} s`);
server.close(); process.exit(0);
