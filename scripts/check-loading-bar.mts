/**
 * **From the first thing drawn to the first frame she can play, there is always
 * something to see, and the loading bar goes on moving.**
 *
 * ```
 * pnpm run check:served-loading-bar                          # serves the game itself
 * CHECK_LOADING_BAR_URL=http://127.0.0.1:5953 pnpm run check:loading-bar
 * ```
 *
 * Jim, 31 Dec 2026: *"after the game shows a loading bar, and starts, there's
 * still a pale blue screen shown for quite a long time before gameplay
 * starts"*. The splash went away as the game's script ran, and the park was
 * still to be built: 3.4 s of the page's bare background on an M4 Pro, 15 s on
 * one four times slower, on every link and for every game carried on with.
 *
 * Each way into the park is filmed as the browser shows it: a link, a new game
 * (her character, the bus, off it early), and that game carried on with. No
 * picture may be one flat colour for longer than {@link FLAT_AT_MOST_MS}. On
 * the splash the bar may not go back, stand still for {@link STILL_AT_MOST_MS},
 * or be full.
 */
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';

const BASE = (process.env.CHECK_LOADING_BAR_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const SOON_MS = 300_000;
const FLAT_AT_MOST_MS = 100;
/** A runner without a graphics card shares its few cores between the page and what draws it. */
const STILL_AT_MOST_MS = 5_000;
/** A picture is one flat colour when this much of it is. */
const FLAT = 0.98;
const SIZE = { width: 1280, height: 800 };

interface Picture {
  /** Milliseconds since the page was asked for. */
  readonly at: number;
  readonly data: string;
}
interface Seen {
  readonly at: number;
  /** How much of the picture is its commonest colour, 0 to 1. */
  readonly flat: number;
  readonly colour: string;
  /** How full the bar is drawn, 0 to 1, or -1 while its card is still on its way in, or going. */
  readonly bar: number;
}

const problems: string[] = [];
const say = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) problems.push(what);
};

const browser = await launchServedBrowser(chromium, { args: ['--mute-audio', ...(process.platform === 'darwin' && process.env['SWIFTSHADER'] !== '1' ? ['--use-angle=metal', '--ignore-gpu-blocklist'] : [])] });
try {
  /** Somebody who has never been here. */
  const somebody = (): Promise<BrowserContext> => browser.newContext({ viewport: SIZE, deviceScaleFactor: 1 });
  const looker = await browser.newPage();

  /** What each picture shows. `barBox`: where the bar is on the splash. */
  const look = (pictures: readonly Picture[], barBox: { x: number; y: number; width: number; height: number }): Promise<Seen[]> =>
    looker.evaluate(
      async ([all, box, size]) => {
        const out: Seen[] = [];
        const canvas = new OffscreenCanvas(size.width, size.height);
        const context = canvas.getContext('2d', { willReadFrequently: true })!;
        for (const { at, data } of all) {
          const image = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob());
          context.drawImage(image, 0, 0, size.width, size.height);
          image.close();
          const { data: pixels } = context.getImageData(0, 0, size.width, size.height);
          const step = 4 * 37;
          const counts = new Map<number, number>();
          for (let i = 0; i < pixels.length; i += step) {
            const key = ((pixels[i]! >> 3) << 10) | ((pixels[i + 1]! >> 3) << 5) | (pixels[i + 2]! >> 3);
            counts.set(key, (counts.get(key) ?? 0) + 1);
          }
          const [common] = [...counts].sort((a, b) => b[1] - a[1])[0]!;
          const colour = [common >> 10, (common >> 5) & 31, common & 31].map((part) => part << 3);
          let near = 0;
          let of = 0;
          for (let i = 0; i < pixels.length; i += step) {
            of += 1;
            if (colour.every((part, k) => Math.abs(pixels[i + k]! - part) < 14)) near += 1;
          }
          const row = context.getImageData(Math.round(box.x), Math.round(box.y + box.height / 2), Math.round(box.width), 1).data;
          const last = 4 * (Math.round(box.width) - 12);
          let end = [233, 224, 217].some((part, k) => Math.abs(row[last + k]! - part) > 12) ? -1 : 0;
          // The bar is a colour and what it runs in is not.
          for (let i = 0; end >= 0 && i < row.length; i += 4) if (Math.max(row[i]!, row[i + 1]!, row[i + 2]!) - Math.min(row[i]!, row[i + 1]!, row[i + 2]!) > 30) end = (i / 4 + 1) / box.width;
          out.push({ at, flat: near / of, colour: colour.join(','), bar: end });
        }
        return out;
      },
      [pictures, barBox, SIZE] as const,
    );

  /** Films `way` into the park, from the page being asked for to a while into play. */
  async function film(context: BrowserContext, name: string, way: (page: Page) => Promise<void>, { splashOnly = false } = {}): Promise<void> {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.addInitScript(() => {
      const hidden: number[] = ((window as unknown as { splashHidden: number[] }).splashHidden = []);
      document.addEventListener('DOMContentLoaded', () => {
        const splash = document.getElementById('boot-splash');
        if (splash) new MutationObserver(() => splash.classList.contains('hidden') && hidden.push(performance.timeOrigin + performance.now())).observe(splash, { attributes: true });
      });
    });
    const film = await context.newCDPSession(page);
    const pictures: Picture[] = [];
    const began = Date.now();
    film.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      pictures.push({ at: (metadata.timestamp ?? 0) * 1000 - began, data });
      film.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
    });
    await film.send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: SIZE.width, maxHeight: SIZE.height, everyNthFrame: 1 });
    await way(page);
    await page.waitForFunction(() => performance.getEntriesByName('playing').length > 0, null, { timeout: SOON_MS, polling: 250 });
    await page.waitForTimeout(1_000);
    const { hidden, box } = await page.evaluate(() => {
      const { x, y, width, height } = (document.querySelector('.boot-bar') ?? document.querySelector('.boot-hint'))!.getBoundingClientRect();
      return { hidden: (window as unknown as { splashHidden: number[] }).splashHidden.at(-1) ?? 0, box: { x, y, width, height } };
    });
    await film.send('Page.stopScreencast');
    const seen: Seen[] = [];
    for (let i = 0; i < pictures.length; i += 20) seen.push(...(await look(pictures.slice(i, i + 20), box)));
    await page.close();

    // The blank page before the splash is the browser's.
    const from = seen.findIndex(({ flat }) => flat < FLAT);
    const lasts = (i: number): number => (seen[i + 1]?.at ?? seen[i]!.at) - seen[i]!.at;
    let longest = { ms: 0, at: 0, colour: 'none' };
    let run = 0;
    for (let i = Math.max(0, from); i < seen.length; i += 1) {
      run = seen[i]!.flat >= FLAT ? run + lasts(i) : 0;
      if (run > longest.ms) longest = { ms: run, at: seen[i]!.at, colour: seen[i]!.colour };
    }
    const whole = (ms: number): string => `${(ms / 1000).toFixed(2)} s`;
    say(from >= 0 && seen.length > 20, `${name}: ${seen.length} pictures of it, the last ${whole(seen.at(-1)?.at ?? 0)} in`);
    say(longest.ms <= FLAT_AT_MOST_MS, `${name}: at most ${whole(longest.ms)} of one flat colour together (${longest.colour}, ${whole(longest.at)} in; no more than ${whole(FLAT_AT_MOST_MS)})`);
    if (splashOnly) {
      const bars = seen.filter(({ at, bar }) => bar >= 0 && at < hidden - began);
      let back = 0;
      let still = 0;
      let since = bars[0]?.at ?? 0;
      let furthest = 0;
      for (const { at, bar } of bars) {
        back = Math.max(back, furthest - bar);
        still = Math.max(still, at - since);
        if (bar > furthest + 0.002) [furthest, since] = [bar, at];
      }
      const steps = new Set(bars.map(({ bar }) => bar.toFixed(3))).size;
      say(steps > 10 && back < 0.02, `${name}: the bar is seen in ${steps} places, ${(100 * back).toFixed(1)} % back at most`);
      say(still < STILL_AT_MOST_MS, `${name}: it stands still for ${whole(still)} at most (under ${whole(STILL_AT_MOST_MS)})`);
      say(furthest < 0.99, `${name}: it is ${(100 * furthest).toFixed(0)} % full just before the park is on screen`);
    }
    say(errors.length === 0, `${name}: nothing threw${errors.length > 0 ? `: ${errors[0]}` : ''}`);
  }

  const seed = `seed=${CANONICAL_PARK_SEED}`;
  const linked = await somebody();
  await film(linked, 'a link', async (page) => void (await page.goto(`${BASE}/spawn?pos=0,30&${seed}`, { waitUntil: 'commit' })), { splashOnly: true });
  await linked.close();
  const child = await somebody();
  await film(child, 'a new game', async (page) => {
    await page.goto(`${BASE}/?${seed}`, { waitUntil: 'commit' });
    // "How many players?" comes first (`ui/StartScreen.ts`).
    await page.click('.start-one', { timeout: SOON_MS });
    await page.click('.charcreate-go', { timeout: SOON_MS });
    await page.click('.journey-skip__button', { timeout: SOON_MS });
  });
  await film(child, 'the game carried on with', async (page) => {
    await page.goto(`${BASE}/?${seed}`, { waitUntil: 'commit' });
    await page.click('.start-one', { timeout: SOON_MS });
    await page.click('.slot-play', { timeout: SOON_MS });
  });
  await child.close();
} finally {
  await browser.close();
}

if (problems.length > 0) {
  console.error(`\ncheck:loading-bar: ${problems.length} wrong:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('check:loading-bar: every way in is covered until the park is on screen.');
