/**
 * **`check:path-snow`: a little snow lies on the paths, and they are mostly clear.**
 *
 * Jim, 31 December 2026, of snow on the paths: *"yes, but make still mostly
 * clear since they have more footfall"*.
 *
 * In a real browser, on the park as it runs: the paving is drawn from straight
 * above, dry and snowed on, and the dots that turned white are counted.
 *
 * ```
 * pnpm run check:served-path-snow
 * ```
 */
import { chromium } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import type { PathSnow } from './lib/pathSnowPage.ts';

const BASE = (process.env.CHECK_PATH_SNOW_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
/** The share of the paving that is white under a full fall. */
const ALL = [0.15, 0.25] as const;
/** The most of its middle that may be. */
const MIDDLE_MOST = 0.12;
/** It is gone from the paths while this much still lies on the lawn. */
const GONE_AT = 0.3;

const failures: string[] = [];
const share = ([dots, white]: readonly [number, number]): number => white / dots;
const say = (part: number): string => `${(100 * part).toFixed(1)}%`;
const browser = await launchServedBrowser(chromium, {
  args: ['--mute-audio', ...(process.env.SWIFTSHADER === '1' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', (error) => failures.push(`page: ${error.message}`));
  await page.goto(`${BASE}/spawn?pos=0,10&seed=5`);
  await page.waitForFunction(() => 'game' in window && (window as unknown as { game: { world?: unknown } }).game?.world !== undefined, null, { timeout: 180_000 });
  await page.evaluate((scenes) => import(scenes), '/scripts/lib/pathSnowPage.ts');
  const measured = (lying: number): Promise<PathSnow> => page.evaluate((l) => (window as unknown as { pathSnow(lying: number): PathSnow }).pathSnow(l), lying);
  const [full, half, late] = [await measured(1), await measured(0.65), await measured(GONE_AT)];
  if (Math.min(full.all[0], full.middle[0], full.doors[0]) < 1000) failures.push(`only ${full.all[0]} dots of paving, ${full.middle[0]} of its middle and ${full.doors[0]} at doors: too few to judge by`);
  console.log(`paths under a full fall: ${say(share(full.all))} white, ${say(share(full.middle))} of the middle, ${say(share(full.doors))} at doors; half melted ${say(share(half.all))}; at ${GONE_AT} ${say(share(late.all))} (${full.all[0]} dots)`);
  if (!(share(full.all) >= ALL[0] && share(full.all) <= ALL[1])) failures.push(`${say(share(full.all))} of the paving is white under a full fall, not ${say(ALL[0])} to ${say(ALL[1])}`);
  if (!(share(full.middle) <= MIDDLE_MOST)) failures.push(`${say(share(full.middle))} of the middle of the paths is white, more than ${say(MIDDLE_MOST)}`);
  if (!(share(full.doors) <= 0.002)) failures.push(`${say(share(full.doors))} of the paving at doors, stalls, stations and the gate is white`);
  if (!(share(half.all) < share(full.all))) failures.push('there is no less when it has half melted');
  if (!(share(late.all) === 0)) failures.push(`${say(share(late.all))} is still white with ${GONE_AT} lying: it should be gone before the lawn's`);
} finally {
  await browser.close();
}
if (failures.length > 0) {
  console.error(`check:path-snow FAILED:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('check:path-snow: a little on the paths, none at doors, and the first to go.');
