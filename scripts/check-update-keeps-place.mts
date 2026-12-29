/** PROBE, not for main: the joined page, with and without what opens it again, reloaded in turn under their service workers. */
import { chromium } from 'playwright-core';
import type { BrowserContext, Page } from 'playwright-core';
import { spawnSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
if (process.platform === 'darwin' && !process.env.PROBE_HERE) process.exit(0);
const MINUTES = Number(process.env.PROBE_MINUTES ?? 16);
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'probe-'));
const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain' };
interface Side { name: string; origin: string; ctx: BrowserContext; page: Page; boots: number; bad: number; failed: string[]; splash: string[]; ms: number; pages: number; again: number }
const sides: Side[] = [];
for (const [i, name] of ['plain', 'again'].entries()) {
  const dir = path.join(out, name); const env: NodeJS.ProcessEnv = { ...process.env, APP_VERSION: `probe-${name}` };
  if (spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', dir, '--emptyOutDir'], { stdio: 'ignore', env }).status !== 0) throw new Error('build failed');
  let html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const guard = /<script>(?:(?!<\/script>)[^])*lgp-opened-again(?:(?!<\/script>)[^])*<\/script>/;
  if (!guard.test(html)) throw new Error('nothing in the page opens it again');
  if (name === 'plain') fs.writeFileSync(path.join(dir, 'index.html'), (html = html.replace(guard, '')));
  console.log(`${name}: opens itself again: ${html.includes('lgp-opened-again')}`);
  console.log(`${name}: ${html.split('rel="modulepreload"').length - 1} modulepreload, ${html.split('as="script"').length - 1} preload as script`);
  const port = 5487 + i;
  const server = http.createServer((q, r) => {
    const u = new URL(q.url ?? '/', 'http://x'); let f = path.join(dir, decodeURIComponent(u.pathname));
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dir, 'index.html');
    r.writeHead(200, { 'content-type': MIME[path.extname(f)] ?? 'application/octet-stream', 'cache-control': 'public, max-age=0, must-revalidate' }); fs.createReadStream(f).pipe(r);
  });
  await new Promise<void>((d) => server.listen(port, '127.0.0.1', () => d())); server.unref();
  const ctx = await chromium.launchPersistentContext(path.join(out, `prof-${name}`), { headless: true, viewport: { width: 640, height: 400 }, args: ['--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'] });
  ctx.setDefaultTimeout(60_000); ctx.setDefaultNavigationTimeout(120_000);
  const page = await ctx.newPage(); const origin = `http://127.0.0.1:${port}`;
  const side: Side = { name, origin, ctx, page, boots: 0, bad: 0, failed: [], splash: [], ms: 0, pages: 0, again: 0 };
  const cdp = await ctx.newCDPSession(page); await cdp.send('Network.enable'); const urls = new Map<string, string>();
  cdp.on('Network.requestWillBeSent', (e: any) => urls.set(e.requestId, e.request.url.split('/').pop()));
  cdp.on('Network.loadingFailed', (e: any) => side.failed.push(`${urls.get(e.requestId)} ${e.errorText}`));
  page.on('request', (q) => { if (q.isNavigationRequest() && q.frame() === page.mainFrame()) side.pages += 1; });
  await page.goto(`${origin}/?seed=5`); await page.evaluate(() => navigator.serviceWorker.ready.then(() => 1)); await page.reload();
  await page.evaluate(() => localStorage.setItem('lgp:save', JSON.stringify({ v: 2, purchases: 0, game: {}, at: 1, flags: { createdCharacter: true, arrivedByBus: true } })));
  sides.push(side);
}
const until = Date.now() + MINUTES * 60_000;
while (Date.now() < until) for (const side of sides) {
  side.failed = []; side.boots += 1; side.pages = 0; const s = Date.now();
  try {
    await side.page.reload();
    const how = await side.page.waitForFunction(() => (document.querySelector('.welcome-keep') ? 'up' : /could not open/.test(document.getElementById('boot-splash')?.innerText ?? '') ? 'FAILED' : null), null, { timeout: 20_000 }).then((h) => h.jsonValue(), () => 'HUNG');
    if (how !== 'up') { side.bad += 1; console.log(`${side.name} boot ${side.boots}: ${how}; cancelled: ${side.failed.slice(0, 12).join(', ')}`); }
    else { if (side.pages > 1) { side.again += 1; console.log(`${side.name} boot ${side.boots}: ${side.pages} pages and up in ${Date.now() - s} ms; cancelled: ${side.failed.slice(0, 6).join(', ')}`); } side.ms += Date.now() - s; if (side.failed.length) side.splash.push(String(side.failed.length)); }
  } catch (e) { console.log(`${side.name} boot ${side.boots}: ${String(e).slice(0, 200)}`); }
}
for (const s of sides) console.log(`PROBE ${s.name}: ${s.bad} bad of ${s.boots} boots; ${s.splash.length} good boots with cancelled loads; ${s.again} opened again; ${(s.ms / Math.max(1, s.boots - s.bad)).toFixed(0)} ms a boot`);
process.exit(0);
