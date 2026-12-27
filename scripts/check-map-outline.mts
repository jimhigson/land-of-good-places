/**
 * **`check:map-outline` — the open map is outlined only when a controller's
 * button opened it.** Jim, 27 December 2026: *"The outline for focus on the map
 * should only appear when it was opened with a controller button; otherwise, it
 * should have no border."*
 *
 * ```
 * pnpm run check:served-map-outline                    # starts its own server
 * MUTATE=always pnpm run check:served-map-outline      # outlined whoever opened it, as it was: must go red
 * MUTATE=never pnpm run check:served-map-outline       # outlined for nobody: must go red
 * ```
 *
 * It also reads every name the map drew or had no room for: none begins with
 * "The" (Jim, 27 December 2026: *"remove all "The" from the map"*).
 * `MUTATE=the` puts one back: must go red.
 *
 * One page with a controller connected all the while. The map is opened by the
 * mouse, a finger, the M key and the controller's Select, the controller coming
 * between each of the others, so an answer left over from the last opening, or
 * taken from "is one connected", is caught. Each time: is anything drawn round
 * the map, or round the game's half once that has the controls; and does the
 * map still have the controls and answer them?
 *
 * Not covered: the rainbow on the map *button* under a mouse, which is the
 * HIGHLIGHT RULE's. `CHECK_MAP_OUTLINE_SHOTS` names a folder for a picture of each.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';

const BASE = (process.env['CHECK_MAP_OUTLINE_URL'] ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const SHOTS = process.env['CHECK_MAP_OUTLINE_SHOTS'];
const MUTATE = process.env['MUTATE'] ?? '';
const BOOT_TIMEOUT_MS = 240_000;
const WAIT_MS = 30_000;
/** Select, on a standard pad. */
const SELECT = 8;

type Way = 'mouse' | 'touch' | 'keyboard' | 'controller';
const WAYS: readonly Way[] = ['mouse', 'controller', 'touch', 'controller', 'keyboard', 'controller', 'mouse'];

interface Pad {
  buttons: { pressed: boolean; touched: boolean; value: number }[];
}
interface Page$ {
  checkPad: Pad;
  game: { parkMap: { isOpen: boolean; focused: boolean; close(): void } };
}

const failures: string[] = [];
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const browser = await launchServedBrowser(chromium, { channel: 'chromium', headless: true, args: ['--mute-audio'] });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
  const page = await context.newPage();
  page.on('pageerror', (error) => failures.push(`the page threw: ${String(error)}`));
  await page.goto(`${BASE}/spawn?pos=0,0&seed=${CANONICAL_PARK_SEED}`);
  await page.waitForSelector('#hud-menu .pill--map', { state: 'visible', timeout: BOOT_TIMEOUT_MS });
  if (MUTATE === 'always' || MUTATE === 'never') {
    const shown = MUTATE === 'always';
    await page.addStyleTag({ content: `.parkmap[data-open='true'] .focus-ring { display: ${shown ? 'block' : 'none'} !important; }` });
  } else if (MUTATE === 'the') {
    await page.evaluate(() => {
      const map = (window as unknown as { game: { parkMap: { ownersCopy(feature: unknown): unknown; featureCopy(feature: unknown): unknown } } }).game.parkMap;
      map.featureCopy = map.ownersCopy;
    });
  } else if (MUTATE) throw new Error(`MUTATE=${MUTATE} is not one of always, never, the`);
  await page.evaluate(() => {
    const pad = { index: 0, id: 'check', connected: true, mapping: 'standard', timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
    (window as unknown as Page$).checkPad = pad;
    navigator.getGamepads = () => [pad as unknown as Gamepad];
    window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: pad }));
  });

  /** The map's two states, waited for, so a slow frame is not a lost press. */
  const until = (open: boolean, focused: boolean): Promise<unknown> =>
    page.waitForFunction(
      ([o, f]) => {
        const map = (window as unknown as Page$).game.parkMap;
        return map.isOpen === o && map.focused === f;
      },
      [open, focused] as const,
      { timeout: WAIT_MS },
    );
  const setSelect = (on: boolean): Promise<void> =>
    page.evaluate(([at, down]) => {
      (window as unknown as Page$).checkPad.buttons[at] = { pressed: down, touched: down, value: down ? 1 : 0 };
    }, [SELECT, on] as const);
  const settle = (): Promise<void> => page.waitForTimeout(400);
  const middleOf = (selector: string): Promise<{ x: number; y: number }> =>
    page.evaluate((what) => {
      const box = document.querySelector(what)!.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    }, selector);

  /** What is drawn round a half: its rainbow, or a border, outline or shadow of its own. */
  const drawnRound = (half: '.parkmap' | '#app'): Promise<string[]> =>
    page.evaluate((what) => {
      const root = document.querySelector(what)!;
      const drawn: string[] = [];
      const ring = root.querySelector(':scope > .focus-ring');
      if (!ring) throw new Error(`${what} has no .focus-ring to measure`);
      const strips = [...ring.children].map((strip) => strip.getBoundingClientRect()).filter((box) => box.width > 0 && box.height > 0);
      if (strips.length > 0) drawn.push(`a rainbow of ${strips.length} strips ${Math.min(...strips.flatMap((box) => [box.width, box.height])).toFixed(1)} px thick`);
      for (const element of [root, ...root.querySelectorAll(':scope > .parkmap-canvas-wrap, .parkmap-canvas')]) {
        const style = getComputedStyle(element);
        if (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) drawn.push(`an outline of ${style.outlineWidth} on ${element.className}`);
        if (parseFloat(style.borderTopWidth) > 0) drawn.push(`a border of ${style.borderTopWidth} on ${element.className}`);
        if (style.boxShadow !== 'none') drawn.push(`a shadow on ${element.className}`);
      }
      return drawn;
    }, half);

  const judge = (where: string, drawn: string[], wanted: boolean): void => {
    console.log(`check:map-outline — ${where}: ${drawn.join(', ') || 'no border'}`);
    if (drawn.length > 0 !== wanted) failures.push(`${where}: ${drawn.join(', ') || 'no border'}, wanted ${wanted ? 'the rainbow' : 'no border'}`);
  };

  for (const [turn, way] of WAYS.entries()) {
    const label = `${turn + 1}. opened by ${way}`;
    const button = await middleOf('#hud-menu .pill--map');
    if (way === 'mouse') await page.mouse.click(button.x, button.y);
    else if (way === 'touch') await page.touchscreen.tap(button.x, button.y);
    else if (way === 'keyboard') await page.keyboard.press('KeyM');
    else await setSelect(true);
    await until(true, true);
    await setSelect(false);
    await settle();
    judge(`${label}, round the map`, await drawnRound('.parkmap'), way === 'controller');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${turn + 1}-${way}.png` });

    if (turn === 0) {
      const names = await page.evaluate(() => {
        const { labelNames, missingLabels } = document.querySelector<HTMLElement>('.parkmap-canvas')!.dataset;
        return [labelNames, missingLabels].flatMap((list) => JSON.parse(list ?? '[]') as string[]);
      });
      console.log(`check:map-outline — ${names.length} names: ${names.join(', ')}`);
      // The castle's sign says "The Castle", so its name here shows the rule at work.
      if (!names.some((name) => name.endsWith('Castle'))) failures.push('the map names no castle, so its names were not read');
      for (const name of names) if (/^the\b/i.test(name)) failures.push(`the map calls something "${name}"`);
    }

    // The map has the controls whoever opened it, outlined or not.
    await page.keyboard.press('ArrowRight', { delay: 200 });
    await page
      .waitForFunction(() => document.querySelector<HTMLElement>('.parkmap-pointer')?.hidden === false, null, { timeout: WAIT_MS })
      .catch(() => failures.push(`${label}: the map does not answer the arrows`));

    // Then the game's half has them: by Select, or by a press on the park.
    if (way === 'controller') await setSelect(true);
    else if (way === 'keyboard') await page.keyboard.press('KeyM');
    else {
      const park = await middleOf('#app');
      if (way === 'mouse') await page.mouse.click(park.x, park.y);
      else await page.touchscreen.tap(park.x, park.y);
    }
    await until(true, false);
    await setSelect(false);
    await settle();
    judge(`${label}, round the game after`, await drawnRound('#app'), way === 'controller');
    await page.evaluate(() => (window as unknown as Page$).game.parkMap.close());
    await until(false, false);
    await settle();
  }
} finally {
  await browser.close().catch(() => {});
}

if (failures.length > 0) {
  for (const failure of failures) console.error(`  ✗ ${failure}`);
  console.error(`check:map-outline FAILED — ${failures.length} problem(s)`);
  process.exit(1);
}
console.log(`check:map-outline OK — outlined for the controller and nobody else, over ${WAYS.length} openings; no name begins with "The"`);
