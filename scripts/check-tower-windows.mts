/**
 * **`check:tower-windows`: the hotel's windows are lit one by one, and are bright at night.**
 *
 * Jim, 31 December 2026: *"make the light in the window of the land hotel flip
 * on and off at random intervals, not all on all the time, and also make the
 * lights being on more obvious at night than in the day"*.
 *
 * In a real browser, with the hotel's own windows and shader: each pane's
 * colour through a day, second by second.
 *
 * ```
 * pnpm run check:served-tower-windows
 * ```
 */
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { modelsReachedBy } from './lib/modelClosure.mjs';

const BASE = (process.env.CHECK_TOWER_WINDOWS_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const DAY_SECONDS = 180;
/** The most that may change in a second, of them all: under half can be seen from anywhere. */
const AT_ONCE = 14;

const failures: string[] = [];
const browser = await launchServedBrowser(chromium, {
  args: ['--mute-audio', ...(process.env.SWIFTSHADER === '1' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', (error) => failures.push(`page: ${error.message}`));
  await page.route('**/tower-windows-blank*', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><script type="module" src="/@vite/client"></script>' }));
  await page.goto(`${BASE}/tower-windows-blank${process.env.PLAIN === '1' ? '?plain' : ''}`);
  const models = modelsReachedBy([fileURLToPath(new URL('./lib/towerWindowsPage.ts', import.meta.url))]).map((file) => `/${relative(fileURLToPath(new URL('..', import.meta.url)), file)}`);
  await page.evaluate(async ([loader, urls, scenes]) => {
    await ((await import(loader as string)) as { loadModels(urls: readonly string[]): Promise<void> }).loadModels(urls as string[]);
    await import(scenes as string);
  }, ['/src/core/modelFile.ts', models, '/scripts/lib/towerWindowsPage.ts'] as const);
  type Tools = { towerWindows: { own: boolean; look(day: number, time: number, night: number, light: number): number[][] } };
  const look = (day: number, time: number, night: number, light: number): Promise<number[][]> =>
    page.evaluate(([d, t, n, l]) => (window as unknown as Tools).towerWindows.look(d, t, n, l), [day, time, night, light] as const);
  if (!(await page.evaluate(() => (window as unknown as Tools).towerWindows.own))) failures.push('the panes are not four corners each, one after another: they are numbered wrongly');

  const bright = ([r, g, b]: readonly number[]): number => 0.3 * r! + 0.59 * g! + 0.11 * b!;
  const mean = (all: readonly number[][]): number => all.reduce((sum, one) => sum + bright(one), 0) / all.length;
  // A lamp is yellow, glass is blue: by night, and by day less so.
  const lit = (all: readonly number[][]): boolean[] => all.map(([r, , b]) => r! > b!);
  const night = await look(3, 0.9, 1, 0.8);
  const late = await look(4, 0.15, 1, 0.8);
  const share = (all: readonly boolean[]): number => all.filter(Boolean).length / all.length;
  // By day the same windows, by night's light, to know which are lit, then by day's.
  const byDay = lit(await look(3, 0.5, 1, 0.8));
  const noon = await look(3, 0.5, 0, 2.6);
  const contrast = (all: readonly number[][], on: readonly boolean[]): number => mean(all.filter((_, i) => on[i])) / mean(all.filter((_, i) => !on[i]));
  const [atNight, atNoon] = [contrast(night, lit(night)), contrast(noon, byDay)];
  console.log(`${night.length} windows: ${(100 * share(lit(night))).toFixed(0)}% lit in the evening, ${(100 * share(lit(late))).toFixed(0)}% late, ${(100 * share(byDay)).toFixed(0)}% by day; a lit one is ${atNight.toFixed(2)} times as bright as an unlit one by night, ${atNoon.toFixed(2)} by day`);
  const within = (what: string, value: number, from: number, to: number): void => {
    if (!(value >= from && value <= to)) failures.push(`${what} is ${value.toFixed(2)}, not ${from} to ${to}`);
  };
  within('the share lit in the evening', share(lit(night)), 0.5, 0.68);
  within('the share lit late at night', share(lit(late)), 0.3, 0.5);
  within('the share lit by day', share(byDay), 0.03, 0.2);
  within('how much brighter a lit window is by night', atNight, 3, 50);
  within('how much brighter a lit window is by day', atNoon, 1.03, 1.6);
  const shades = new Set(night.filter((_, i) => lit(night)[i]).map((one) => one.join())).size;
  if (!(shades >= 8)) failures.push(`the lit ones have ${shades} shades between them`);

  // A whole day and a minute more, a second at a time.
  let before: boolean[] | null = null;
  let most = 0;
  let quiet = 0;
  const flips = new Array<number>(night.length).fill(0);
  let minute = 0;
  for (let s = 0; s <= DAY_SECONDS + 60; s += 1) {
    const t = 0.5 + s / DAY_SECONDS;
    const on = lit(await look(3 + Math.floor(t), t % 1, 1, 0.8));
    if (before) {
      const changed = on.map((one, i) => one !== before![i]);
      const count = changed.filter(Boolean).length;
      changed.forEach((one, i) => { if (one) flips[i]! += 1; });
      most = Math.max(most, count);
      if (count === 0) quiet += 1;
      // The minute after the evening's lighting-up.
      if (s > 72 && s <= 90) minute += count;
    }
    before = on;
  }
  console.log(`over ${DAY_SECONDS + 60} s: ${flips.reduce((sum, n) => sum + n, 0)} changes, ${most} at most in a second, ${quiet} s with none; ${(minute / 18).toFixed(1)} a second once the evening's are on; ${flips.filter((n) => n === 0).length} windows never changed, the busiest ${Math.max(...flips)} times`);
  if (!(most <= AT_ONCE)) failures.push(`${most} change in one second, more than ${AT_ONCE}`);
  within('changes a second in the evening', minute / 18, 0.5, 5);
  if (!(Math.max(...flips) >= 3)) failures.push('no window changes often');
  // Round the end of the clock's days, and with the clock stopped.
  const last = lit(await look(63, 0.9999, 1, 0.8));
  const first = lit(await look(64, 0.0001, 1, 0.8));
  const jumped = last.filter((one, i) => one !== first[i]).length;
  if (!(jumped <= 5)) failures.push(`${jumped} change at once when the clock's days go round`);
  const again = await look(3, 0.9, 1, 0.8);
  if (JSON.stringify(again) !== JSON.stringify(night)) failures.push('at the same time they are not the same');
} finally {
  await browser.close();
}
if (failures.length > 0) {
  console.error(`check:tower-windows FAILED:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('check:tower-windows: each has its own light, and by night they shine.');
