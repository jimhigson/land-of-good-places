/**
 * **`check:ferris-choice` — she picks her car on the Space Ferris Wheel**, in a
 * real browser on the running game (Jim, 28 Dec 2026: *"When getting on you
 * should be able to choose which kind of car"*).
 *
 * With touch alone (a phone upright and on its side), a mouse alone, keys alone
 * and a controller alone: `/ferris` shows the four cars, all of each on the
 * screen and big enough for a finger; backing out leaves her standing at the
 * wheel with her controls; and each kind chosen is the kind that comes round to
 * the launch pad and that she then sits in. `/ferris?car=moon` does not ask.
 */
import { chromium, type Page } from 'playwright-core';
import { CAR_KINDS, carKindAt, type CarKind } from '../src/minigames/ferrisWheel/carPlan.ts';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { uncovered } from './lib/drawing.mts';

const BASE = (process.env.CHECK_FERRIS_CHOICE_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const BOOT_MS = 240_000;
const WAIT_MS = 120_000;
/** CSS pixels: twice what a finger needs. */
const BIG = 88;

const failures: string[] = [];
const say = (ok: boolean, line: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`);
  if (!ok) failures.push(line);
};

interface Now {
  readonly up: boolean;
  readonly lit: string | null;
  readonly riding: boolean;
  readonly held: boolean;
  readonly car: number;
}
const now = (page: Page): Promise<Now> =>
  page.evaluate(() => {
    const { game } = window as unknown as { game: any };
    const ride = game.world.ferrisWheel;
    return {
      up: document.querySelector('.picture-choice') !== null,
      lit: (document.activeElement as HTMLElement | null)?.dataset.choice ?? null,
      riding: ride.isRiding && ride.rideView !== null,
      held: game.player.riding,
      car: ride.car,
    };
  });

interface Pad {
  timestamp: number;
  axes: number[];
  buttons: { pressed: boolean; touched: boolean; value: number }[];
}
const plugPad = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const pad = { index: 0, id: 'check', connected: true, mapping: 'standard', timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
    (window as unknown as { checkPad: typeof pad }).checkPad = pad;
    navigator.getGamepads = () => [pad as unknown as Gamepad];
    window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: pad }));
  });
/** Until the game has looked at its keys and its controller twice more: it does so once a frame, however long that is. */
const looked = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    for (let i = 0; i < 3; i += 1) await new Promise((done) => requestAnimationFrame(done));
  });
const pressPad = async (page: Page, index: number): Promise<void> => {
  for (const down of [true, false]) {
    await page.evaluate(([at, on]) => {
      const { checkPad } = window as unknown as { checkPad: Pad };
      checkPad.buttons[at as number] = { pressed: on as boolean, touched: on as boolean, value: on ? 1 : 0 };
      checkPad.timestamp += 1;
    }, [index, down] as const);
    await looked(page);
  }
};

/** Each way of working it: how to choose a kind, and how to go back. */
interface Way {
  choose(page: Page, kind: CarKind): Promise<void>;
  back(page: Page): Promise<void>;
}
/** Steps the lit one along until it is this kind, as a child would. */
const stepTo = async (page: Page, kind: CarKind, along: () => Promise<void>, begin: () => Promise<void>): Promise<void> => {
  for (let i = 0; i < 10; i += 1) {
    const { lit } = await now(page);
    if (lit === kind) return;
    // Two by two or all in a row, right goes to the end; then back to the left and down.
    await (lit === null ? begin() : along());
    await looked(page);
  }
};
const WAYS: Record<'touch' | 'mouse' | 'keys' | 'pad', Way> = {
  touch: {
    choose: (page, kind) => page.tap(`[data-choice=${kind}]`),
    back: (page) => page.tap('.picture-choice-close'),
  },
  mouse: {
    choose: (page, kind) => page.click(`[data-choice=${kind}]`),
    // Beside the card.
    back: (page) => page.click('.picture-choice', { position: { x: 6, y: 300 } }),
  },
  keys: {
    async choose(page, kind) {
      const order = CAR_KINDS.indexOf(kind);
      await stepTo(page, kind, async () => {
        const at = CAR_KINDS.indexOf((await now(page)).lit as CarKind);
        await page.keyboard.press(at < order ? 'ArrowRight' : 'ArrowLeft', { delay: 80 });
      }, () => page.keyboard.press('ArrowRight', { delay: 80 }));
      await page.keyboard.press('Enter', { delay: 80 });
    },
    back: (page) => page.keyboard.press('Escape', { delay: 80 }),
  },
  pad: {
    async choose(page, kind) {
      const order = CAR_KINDS.indexOf(kind);
      await stepTo(page, kind, async () => {
        const at = CAR_KINDS.indexOf((await now(page)).lit as CarKind);
        await pressPad(page, at < order ? 15 : 14);
      }, () => pressPad(page, 15));
      await pressPad(page, 0);
    },
    back: (page) => pressPad(page, 1),
  },
};

const ask = async (page: Page): Promise<void> => {
  await page.evaluate(() => void (window as unknown as { game: any }).game.world.ferrisWheel.requestBoard());
  await page.waitForSelector('.picture-choice', { timeout: WAIT_MS });
  await looked(page);
};

const browser = await launchServedBrowser(chromium, { draws: 'when pictured', channel: 'chromium', headless: true, args: ['--mute-audio'] });
try {
  for (const { name, width, height, touch, way } of [
    { name: 'touch, upright', width: 390, height: 844, touch: true, way: 'touch' },
    { name: 'touch, on its side', width: 844, height: 390, touch: true, way: 'touch' },
    { name: 'mouse', width: 1280, height: 800, touch: false, way: 'mouse' },
    { name: 'keys', width: 1280, height: 800, touch: false, way: 'keys' },
    { name: 'controller', width: 1280, height: 800, touch: false, way: 'pad' },
  ] as const) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    const page = await context.newPage();
    await page.goto(`${BASE}/ferris`);
    await page.waitForSelector('.picture-choice', { timeout: BOOT_MS });
    await uncovered(page, BOOT_MS);
    if (way === 'pad') await plugPad(page);
    await looked(page);

    const boxes = await page.$$eval('[data-choice], .picture-choice-close', (all) =>
      all.map((one) => {
        const { left, top, right, bottom } = one.getBoundingClientRect();
        const picture = one.querySelector('img');
        const [seen, name] = [picture?.getBoundingClientRect(), one.querySelector('.picture-choice-name')?.getBoundingClientRect()];
        const clear = !seen || !name || (seen.top >= top && seen.bottom <= name.top + 1 && name.bottom <= bottom);
        return { is: (one as HTMLElement).dataset.choice ?? null, left, top, right, bottom, picture: picture ? picture.naturalWidth : 0, clear };
      }),
    );
    const cars = boxes.filter((box) => box.is !== null);
    say(cars.length === CAR_KINDS.length && cars.every((box) => box.picture > 0 && box.clear), `${name}: ${cars.length} cars, each with its picture and its name clear under it${cars.filter((box) => !box.clear).map((box) => `; not the ${box.is}`).join('')}`);
    say(boxes.every((box) => box.left >= 0 && box.top >= 0 && box.right <= width && box.bottom <= height), `${name}: all of it is on the ${width}x${height} screen`);
    const least = Math.min(...cars.map((box) => Math.min(box.right - box.left, box.bottom - box.top)));
    say(least >= BIG, `${name}: the smallest is ${least.toFixed(0)} px across (at least ${BIG})`);

    await WAYS[way].back(page);
    await page.waitForSelector('.picture-choice', { state: 'detached', timeout: WAIT_MS });
    await looked(page);
    const left = await now(page);
    say(!left.up && !left.riding && !left.held, `${name}: backing out leaves her standing`);

    for (const kind of CAR_KINDS) {
      await ask(page);
      await WAYS[way].choose(page, kind);
      const sat = await page
        .waitForFunction(() => {
          const ride = (window as unknown as { game: any }).game.world.ferrisWheel;
          return ride.isRiding && ride.rideView !== null;
        }, null, { timeout: WAIT_MS })
        .then(() => true, () => false);
      const { car } = await now(page);
      say(sat && carKindAt(car) === kind, `${name}: chose the ${kind}, sat in ${sat ? `the ${carKindAt(car)}` : 'nothing'}`);
      await page.evaluate(() => (window as unknown as { game: any }).game.world.ferrisWheel.endRide());
      await page.waitForFunction(() => !(window as unknown as { game: any }).game.player.riding, null, { timeout: WAIT_MS });
      await uncovered(page, WAIT_MS);
    }
    await context.close();
  }

  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`${BASE}/ferris?car=moon`);
  await page.waitForFunction(() => (window as unknown as { game?: any }).game?.world?.ferrisWheel?.rideView, null, { timeout: BOOT_MS });
  const straight = await now(page);
  say(!straight.up && carKindAt(straight.car) === 'moon', '/ferris?car=moon puts her in the moon without asking');
} finally {
  await browser.close();
}
if (failures.length > 0) {
  console.error(`check:ferris-choice: ${failures.length} failed.`);
  process.exit(1);
}
console.log('check:ferris-choice: she gets the car she chose, whatever she chose it with.');
