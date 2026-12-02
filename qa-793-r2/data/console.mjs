// Console check with nothing patched and the service worker allowed: what a real visit logs.
import { chromium, webkit } from '/Users/jim/dev/landOfGoodPlaces/.claude/worktrees/review-793-r2/node_modules/playwright-core/index.mjs';
import { SITES } from './lib.mjs';
const [site, engine] = process.argv.slice(2);
const browser = engine === 'webkit' ? await webkit.launch({ headless: true }) : await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const phone = engine === 'webkit';
const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 800 }, deviceScaleFactor: phone ? 3 : 1, isMobile: phone, hasTouch: phone });
const page = await ctx.newPage();
const msgs = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) msgs.push(`${m.type()}: ${m.text().slice(0, 240)}`); });
page.on('pageerror', (e) => msgs.push(`pageerror: ${String(e).slice(0, 240)}`));
const visits = ['/spawn?pos=2.1,44&facing=45&seed=5', '/library-door?seed=5', '/slide?seed=5'];
for (const path of visits) {
  msgs.push(`--- ${path}`);
  await page.goto(`${SITES[site]}${path}`, { waitUntil: 'load' });
  await page.waitForSelector('canvas', { timeout: 120000 });
  await page.waitForTimeout(12000);
  for (const k of ['KeyW', 'KeyS', 'KeyD']) { await page.keyboard.down(k); await page.waitForTimeout(1500); await page.keyboard.up(k); }
  for (let i = 0; i < 30; i++) { await page.keyboard.press('Equal'); await page.waitForTimeout(40); }
  await page.waitForTimeout(1000);
  await page.keyboard.down('KeyS'); await page.waitForTimeout(2000); await page.keyboard.up('KeyS');
  await page.setViewportSize(phone ? { width: 844, height: 390 } : { width: 800, height: 1280 });
  await page.waitForTimeout(2000);
  await page.keyboard.down('KeyW'); await page.waitForTimeout(2000); await page.keyboard.up('KeyW');
  await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1280, height: 800 });
  await page.waitForTimeout(3000);
}
console.log(JSON.stringify({ site, engine, msgs }, null, 1));
await browser.close();
