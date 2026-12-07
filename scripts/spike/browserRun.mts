/**
 * SPIKE, measurement 8: runs `browserBench.mts` in headless Chromium at 1x,
 * 4x and 6x CPU throttle (Chrome's own phone-class presets), on its own Vite
 * dev server (port 5917, strict), and prints what each run measured. Kills its
 * own server by PID and closes its own browser.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 5917;
const server = spawn(path.join(ROOT, 'node_modules/.bin/vite'), ['--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
process.stderr.write(`vite pid ${server.pid}\n`);
const base = `http://localhost:${PORT}`;
try {
  for (let i = 0; i < 120; i += 1) {
    try {
      const r = await fetch(`${base}/spike-physics.html`);
      if (r.ok) break;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--mute-audio'] });
  try {
    for (const rate of (process.env.RATES ?? '1,4,6').split(',').map(Number)) {
      const page = await browser.newPage();
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      page.on('pageerror', (e) => process.stderr.write(`page error: ${e.message}\n`));
      await page.goto(`${base}/spike-physics.html?seed=5`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => (window as unknown as { __bench?: unknown }).__bench !== undefined, undefined, { timeout: 30 * 60_000, polling: 1000 });
      const result = await page.evaluate(() => (window as unknown as { __bench: unknown }).__bench);
      console.log(`CPU throttle ${rate}x: ${JSON.stringify(result)}`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
} finally {
  server.kill('SIGTERM');
}
