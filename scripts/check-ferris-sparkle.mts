/**
 * **`check:ferris-sparkle` — the nebula made of sweets sparkles when the game says
 * it does**, in a real browser, from the pictures the game draws (Jim, 29 Dec 2026:
 * *"The sweetie nebula also doesn't really sparkle when the game says it does"*).
 *
 * What is white-hot on the screen is counted, moment by moment, as the nebula
 * hangs before her: a little before she taps it, a great deal more once she has,
 * all over it, coming and going from one place to another; and then little
 * again. The one Jim saw had none, before or after. And it never flashes: the
 * whole picture is never much brighter or darker than a moment before.
 */
import { chromium } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';

const BASE = (process.env.CHECK_FERRIS_SPARKLE_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const BOOT_MS = 240_000;
const RIDE_MS = 300_000;
/** Hundredths of a percent of the picture that must be white-hot: before, and at the middle of the burst. */
const TWINKLES = 2;
const BURSTS = 60;
/** Of the 256 parts of the picture, sixteen each way, how many have some of it at once. */
const SPREAD = 30;
/** Of what is lit in one picture, the most that may still be lit a quarter of a second on. */
const STAYS = 0.6;
/** The most the whole picture's brightness may change in a tenth of a second or so, of 255. */
const FLASH = 4;

const failures: string[] = [];
const say = (ok: boolean, line: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`);
  if (!ok) failures.push(line);
};

/** One look at the picture: the ride's clock, how much of it is white-hot, over how many sixteenths, how much of that was a quarter of a second ago, and how bright it all is. */
interface Look {
  readonly at: number;
  readonly hot: number;
  readonly wide: number;
  readonly stays: number;
  readonly mean: number;
}

const browser = await launchServedBrowser(chromium, { channel: 'chromium', headless: true, args: ['--mute-audio'] });
try {
  for (const { width, height, car } of [
    { width: 390, height: 844, car: 'rocket' },
    { width: 844, height: 390, car: 'saucer' },
  ]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.goto(`${BASE}/ferris?see=nebula&car=${car}`);
    await page.waitForFunction(() => {
      const ride = (window as unknown as { game?: any }).game?.world?.ferrisWheel;
      return ride?.rideView && ride.nebula?.root.visible;
    }, null, { timeout: BOOT_MS });
    page.setDefaultTimeout(RIDE_MS);
    const looks = await page.evaluate(async ({ width, height }) => {
      const { game } = window as unknown as { game: any };
      const ride = game.world.ferrisWheel;
      const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
      const copy = Object.assign(document.createElement('canvas'), { width, height });
      const pen = copy.getContext('2d', { willReadFrequently: true })!;
      const looks: Look[] = [];
      const kept: { at: number; hot: Set<number> }[] = [];
      const frame = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => done()));
      const look = (): void => {
        pen.drawImage(canvas, 0, 0, width, height);
        const { data } = pen.getImageData(0, 0, width, height);
        const hot = new Set<number>();
        const parts = new Set<number>();
        let sum = 0;
        for (let i = 0; i < width * height; i += 1) {
          const [r, g, b] = [data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!];
          sum += (r + g + b) / 3;
          if (Math.min(r, g, b) < 225) continue;
          hot.add(i);
          parts.add(Math.floor(((i % width) / width) * 16) * 16 + Math.floor((Math.floor(i / width) / height) * 16));
        }
        const at = ride.clock as number;
        const was = kept.filter((one) => one.at <= at - 0.25).at(-1);
        let still = 0;
        if (was) for (const i of was.hot) if (hot.has(i)) still += 1;
        kept.push({ at, hot });
        if (kept.length > 60) kept.shift();
        looks.push({ at, hot: (hot.size / (width * height)) * 1e4, wide: parts.size, stays: was && was.hot.size > 0 ? still / was.hot.size : 0, mean: sum / (width * height) });
      };
      const until = async (ready: () => boolean): Promise<void> => {
        let last = -1;
        while (!ready()) {
          await frame();
          if (ride.clock - last < 0.09) continue;
          last = ride.clock;
          look();
        }
      };
      // Once it is named, and nearly two seconds more.
      const words = ride.sightings.find((one: any) => one.of === 'nebula');
      while (words.saidAt < 0) await frame();
      const begins = ride.clock as number;
      // A slow machine is still fading the picture in: until it is as bright as it will be.
      const steady = (): boolean => {
        const bright = looks.slice(-8).map(({ mean }) => mean);
        return bright.length === 8 && Math.max(...bright) - Math.min(...bright) < 2.5;
      };
      await until(() => ride.clock > begins + 1.8 && steady());
      const taps = ride.clock as number;
      ride.greet(ride.nebula);
      await until(() => ride.clock > taps + 4);
      return { looks, taps };
    }, { width, height });

    const between = (from: number, to: number): Look[] => looks.looks.filter(({ at }) => at > looks.taps + from && at <= looks.taps + to);
    const mean = (some: readonly Look[], part: 'hot' | 'wide' | 'stays'): number => some.reduce((sum, one) => sum + one[part], 0) / some.length;
    const [before, burst, after] = [between(-1.7, 0), between(0.7, 2), between(3.2, 4)];
    const name = `${width}x${height}, ${car}`;
    if (Math.min(before.length, burst.length, after.length) < 4) throw new Error(`check:ferris-sparkle: ${name}: only ${before.length}, ${burst.length} and ${after.length} looks before, during and after`);
    const share = (some: readonly Look[]): string => `${mean(some, 'hot').toFixed(1)}`;
    say(mean(before, 'hot') >= TWINKLES, `${name}: before she taps it ${share(before)} parts in ten thousand of the picture are white-hot (${TWINKLES} is the least)`);
    say(mean(burst, 'hot') >= BURSTS && mean(burst, 'hot') > 3 * mean(before, 'hot'), `${name}: once she has, ${share(burst)} (${BURSTS} is the least, and three times what it was)`);
    say(mean(burst, 'wide') >= SPREAD, `${name}: in ${mean(burst, 'wide').toFixed(0)} of the picture's 256 parts at once (${SPREAD} is the least)`);
    say(mean(burst, 'hot') > 0 && mean(burst, 'stays') <= STAYS, `${name}: of what is lit, ${(mean(burst, 'stays') * 100).toFixed(0)}% still is a quarter of a second on (${STAYS * 100}% is the most)`);
    say(mean(after, 'hot') < mean(burst, 'hot') / 2, `${name}: and ${share(after)} when it is over (less than half)`);
    // From just before the tap: the picture fades in before that.
    const lit = between(-0.3, 4);
    const jump = Math.max(...lit.slice(1).map(({ mean: now }, i) => Math.abs(now - lit[i]!.mean)));
    say(jump <= FLASH, `${name}: the whole picture's brightness changes by at most ${jump.toFixed(1)} of 255 from one look to the next (${FLASH} may be)`);
    await context.close();
  }
} finally {
  await browser.close();
}
if (failures.length > 0) {
  console.error(`check:ferris-sparkle: ${failures.length} failed.`);
  process.exit(1);
}
console.log('check:ferris-sparkle: the nebula sparkles, and sparkles back at her.');
