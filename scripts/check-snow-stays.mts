/**
 * **`check:snow-stays`: the snow on what turns or tips stays where it lies on it.**
 *
 * Jim, 31 December 2026, of the statue: it *"needs the snow to rotate with it"*.
 * Its patches were worked out from the place in the world, and slid over it.
 *
 * In a real browser, with the game's own statue, engine and shader: each is
 * drawn by a camera that turns with it, half covered and wholly, at several
 * angles. The same points must be white at all of them.
 *
 * ```
 * pnpm run check:served-snow-stays
 * ```
 */
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { modelsReachedBy } from './lib/modelClosure.mjs';
import type { Stays } from './lib/snowStaysPage.ts';

const BASE = (process.env.CHECK_SNOW_STAYS_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
/** Of what is white, the share that may differ: edges fall between pixels another way. */
const EDGES = 0.03;

const failures: string[] = [];
const browser = await launchServedBrowser(chromium, {
  args: ['--mute-audio', ...(process.env.SWIFTSHADER === '1' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', (error) => failures.push(`page: ${error.message}`));
  await page.route('**/snow-stays-blank', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><script type="module" src="/@vite/client"></script>' }));
  await page.goto(`${BASE}/snow-stays-blank`);
  const models = modelsReachedBy([fileURLToPath(new URL('./lib/snowStaysPage.ts', import.meta.url))]).map((file) => `/${relative(fileURLToPath(new URL('..', import.meta.url)), file)}`);
  await page.evaluate(async ([loader, urls, scenes]) => {
    await ((await import(loader as string)) as { loadModels(urls: readonly string[]): Promise<void> }).loadModels(urls as string[]);
    await import(scenes as string);
  }, ['/src/core/modelFile.ts', models, '/scripts/lib/snowStaysPage.ts'] as const);
  type Tools = { snowStays: { stays(name: string, lying: number): Stays[]; names: string[] } };
  for (const name of await page.evaluate(() => (window as unknown as Tools).snowStays.names)) {
    for (const lying of [0.5, 1]) {
      const each = await page.evaluate(([n, l]) => (window as unknown as Tools).snowStays.stays(n as string, l as number), [name, lying] as const);
      for (const [i, { snowy, differ }] of each.entries()) {
        console.log(`${name}, snow ${lying}, turned (${i + 1}): ${snowy} pixels white, ${differ} not the same (${((100 * differ) / snowy).toFixed(1)}%)`);
        if (snowy < 800) failures.push(`${name}, snow ${lying}: only ${snowy} pixels are white, too few to judge by`);
        else if (differ > snowy * EDGES) failures.push(`${name}, snow ${lying}: ${differ} of ${snowy} white pixels are elsewhere on it once it has turned (${i + 1})`);
      }
    }
  }
} finally {
  await browser.close();
}
if (failures.length > 0) {
  console.error(`check:snow-stays FAILED:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('check:snow-stays: the snow on what turns turns with it.');
