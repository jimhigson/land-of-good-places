/**
 * **`check:every-device`: everything in the game, with one device at a time**
 * (#1067). *"The aim should be that the game is playable with a controller only,
 * keyboard only, or mouse only, for all features."* And a finger, as ever.
 *
 * For each thing in `lib/inputCases.mts`, and each of the four devices, with
 * nothing else ever touched: it is opened; if it is a screen, **every button on
 * it is reached** (walked to by the stick or the arrows until the outline has
 * been on it; or, for a mouse and a finger, uncovered and on the window); and
 * then she gets out, or on where there is only on.
 *
 * It asks the layer what is on top (`core/input/Screens.ts`), so a screen left
 * out of the layer cannot pass. `check:input-layer` is the half that stops
 * something being left out of the list.
 *
 * NOT COVERED, and said on every run: a real controller, phone or their browsers.
 */
import { chromium, type Browser, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { CASES, type Device, type InputCase } from './lib/inputCases.mts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';

const BASE = (process.env['CHECK_EVERY_DEVICE_URL'] ?? 'http://127.0.0.1:5936').replace(/\/$/, '');
const DEVICES = (process.env['CHECK_EVERY_DEVICE'] ?? 'pad,key,mouse,touch').split(',') as Device[];
const ONLY = process.env['CHECK_EVERY_DEVICE_ONLY']?.split(',');
const BOOT_MS = 240_000;
const SETTLE_MS = 30_000;

const failures: string[] = [];
let proved = 0;

/** A controller the page cannot tell from a real one, or an empty socket. */
function plugIn(on: boolean): void {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
  const pad = { id: 'check (STANDARD GAMEPAD)', index: 0, connected: on, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons };
  Object.assign(window, { __pad: pad });
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [on ? pad : null] });
}

const ARROWS = [
  { key: 'ArrowRight', button: 15, x: 1, y: 0 },
  { key: 'ArrowLeft', button: 14, x: -1, y: 0 },
  { key: 'ArrowDown', button: 13, x: 0, y: 1 },
  { key: 'ArrowUp', button: 12, x: 0, y: -1 },
] as const;

/** Lets the page have whole frames, however slow the machine: the game reads its devices once a frame. */
const frames = (page: Page, count: number): Promise<void> =>
  page.evaluate(
    (n) =>
      new Promise<void>((done) => {
        const next = (left: number): void => void (left === 0 ? done() : requestAnimationFrame(() => next(left - 1)));
        next(n);
      }),
    count,
  );

async function padButton(page: Page, index: number): Promise<void> {
  const set = (down: boolean): Promise<void> =>
    page.evaluate(([at, on]) => {
      const button = (window as unknown as { __pad: { buttons: { pressed: boolean; value: number }[] } }).__pad.buttons[at as number]!;
      button.pressed = on as boolean;
      button.value = on ? 1 : 0;
    }, [index, down] as const);
  await set(true);
  await frames(page, 2);
  await set(false);
  await frames(page, 2);
}

async function key(page: Page, code: string): Promise<void> {
  await page.keyboard.down(code);
  await frames(page, 2);
  await page.keyboard.up(code);
  await frames(page, 2);
}

/** Presses what is in the middle of `selector`, as a hand would: whatever is really on top there gets it. */
async function point(page: Page, device: Device, selector: string): Promise<void> {
  if (device === 'mouse') {
    // The buttons a mouse needs show once it has moved.
    await page.mouse.move(400, 300);
    await page.mouse.move(420, 320);
    await frames(page, 3);
  }
  const target = page.locator(selector).first();
  await target.waitFor({ state: 'visible', timeout: SETTLE_MS });
  const box = await target.boundingBox();
  if (!box) throw new Error(`${selector} has no box`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  if (device === 'touch') await page.touchscreen.tap(x, y);
  else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await frames(page, 2);
    await page.mouse.up();
  }
  await frames(page, 3);
}

/** The layer's own answer, in the page: what is on top, and everything on it that could be pressed. */
const LAYER = `
  const { screens } = await import('/src/core/input/Screens.ts');
  const top = screens.top();
  const shown = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('[aria-hidden="true"], [inert]');
  const things = top ? [...top.root.querySelectorAll('button, a[href], input, [role="slider"]')].filter((e) => !e.disabled && shown(e)) : [];
  const name = (e) => (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().replace(/\\s+/g, ' ').slice(0, 40) || e.className;
`;
const inLayer = <T,>(page: Page, body: string): Promise<T> => page.evaluate(`(async () => {${LAYER}${body}})()`) as Promise<T>;

const topScreen = (page: Page): Promise<string | null> => inLayer(page, 'return top?.name ?? null;');

interface Thing {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly lit: boolean;
  /** It uses the arrows itself: a wheel, a slider. */
  readonly steered: boolean;
}

const LIT = `(document.querySelector('[data-pad-focus]') ?? document.activeElement)`;
const look = (page: Page): Promise<Thing[]> =>
  inLayer(page, `
    window.__reached ??= new Set();
    if (${LIT}) window.__reached.add(${LIT});
    return things.map((e) => { const r = e.getBoundingClientRect(); return { name: name(e), x: r.x + r.width / 2, y: r.y + r.height / 2, lit: e === ${LIT}, steered: e.matches('[role="slider"]'), reached: window.__reached.has(e) }; });`);

/** Walks the outline to everything on the screen; answers with what it never got to. */
async function walkEverywhere(page: Page, device: 'pad' | 'key'): Promise<string[]> {
  await page.evaluate('window.__reached = new Set()');
  type Seen = Thing & { readonly reached: boolean };
  const press = (way: (typeof ARROWS)[number]): Promise<void> => (device === 'pad' ? padButton(page, way.button) : key(page, way.key));
  let seen = (await look(page)) as Seen[];
  const tried = new Map<string, number>();
  for (let step = 0; step < seen.length * 12 + 12; step += 1) {
    const left = seen.filter((thing) => !thing.reached);
    if (left.length === 0) return [];
    const at = seen.find((thing) => thing.lit);
    // Towards the nearest thing not yet reached; a way tried from here before goes to the back of the queue.
    const goal = at ? left.toSorted((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))[0]! : left[0]!;
    const here = at ? `${at.name}@${seen.indexOf(at)}` : '';
    const way = ARROWS.toSorted((a, b) => {
      const score = (way: (typeof ARROWS)[number]): number =>
        (tried.get(`${here}${way.key}`) ?? 0) * 1000 - (at ? way.x * (goal.x - at.x) + way.y * (goal.y - at.y) : way.y);
      return score(a) - score(b);
    })[0]!;
    tried.set(`${here}${way.key}`, (tried.get(`${here}${way.key}`) ?? 0) + 1);
    // A wheel or a slider uses the arrows itself; the use button moves on from it.
    if (at?.steered && tried.get(`${here}${way.key}`)! > 1) await (device === 'pad' ? padButton(page, 3) : key(page, 'KeyE'));
    else await press(way);
    seen = (await look(page)) as Seen[];
  }
  return seen.filter((thing) => !thing.reached).map((thing) => thing.name);
}

/** What on the screen a pointer could not press: under something else, or off the window even when scrolled to. */
const covered = (page: Page): Promise<string[]> =>
  inLayer(page, `
    const bad = [];
    for (const e of things) {
      e.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      const r = e.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (!hit || !(e.contains(hit) || hit.closest('label')?.contains(e))) bad.push(name(e) + (hit ? ' (under ' + (hit.className || hit.tagName) + ')' : ' (off the window)'));
    }
    return bad;`);

const isOpen = async (page: Page, it: InputCase): Promise<boolean> =>
  it.screen ? (await topScreen(page)) === it.screen : ((await page.evaluate(`{ const game = window.game; !!(${it.isOpen}); }`)) as boolean);

async function until(page: Page, what: string, holds: () => Promise<boolean>): Promise<void> {
  const by = Date.now() + SETTLE_MS;
  while (!(await holds())) {
    if (Date.now() > by) throw new Error(what);
    await page.waitForTimeout(100);
  }
}

async function run(page: Page, device: Device, it: InputCase): Promise<string> {
  if (it.open) await page.evaluate(`{ const game = window.game; void (${it.open}); }`);
  if (it.openBy) {
    // She has only just been put there: the thing she will press comes up in a moment.
    await page.locator(it.openBy.mouse).first().waitFor({ state: 'visible', timeout: SETTLE_MS });
    await page.waitForTimeout(500);
    const by = it.openBy[device];
    if (device === 'pad') await padButton(page, Number(by));
    else if (device === 'key') await key(page, by);
    else await point(page, device, by);
  }
  await until(page, `never opened (on top: ${await topScreen(page)})`, () => isOpen(page, it));
  await page.waitForTimeout(600); // its way in: a curtain, a sweep, a card sliding up
  let note = '';
  if (it.chosen && (device === 'pad' || device === 'key')) {
    const chosen = (): Promise<unknown> => page.evaluate(`{ const game = window.game; ${it.chosen}; }`);
    const before = await chosen();
    for (const way of ARROWS) if ((await chosen()) === before) await (device === 'pad' ? padButton(page, way.button) : key(page, way.key));
    if ((await chosen()) === before) throw new Error(`no arrow changes what is chosen (${String(before)})`);
    note = 'the arrows choose, ';
  } else if (it.comesAndGoes) note = `not walked round (${it.comesAndGoes}), `;
  else if (it.screen) {
    const missed = device === 'pad' || device === 'key' ? await walkEverywhere(page, device) : await covered(page);
    if (missed.length > 0) throw new Error(`cannot reach: ${missed.join('; ')}`);
    note = `${(await look(page)).length} things reached, `;
  }
  if (it.use) {
    // It may load the page again, which is a press that worked.
    const goes = (press: Promise<void>): Promise<void> => press.catch((error: Error) => { if (!/navigation|Execution context/.test(error.message)) throw error; });
    if (device === 'pad' || device === 'key') {
      await page.evaluate((selector) => (document.querySelector(selector) as HTMLElement | null)?.scrollIntoView(), it.use);
      await until(page, `could not light ${it.use}`, async () => {
        if (await page.evaluate(`${LIT}?.matches(${JSON.stringify(it.use)}) ?? false`)) return true;
        const way = (await page.evaluate(`(() => { const a = ${LIT}?.getBoundingClientRect(), b = document.querySelector(${JSON.stringify(it.use)}).getBoundingClientRect(); return !a || b.y > a.y + 4 ? 2 : b.y < a.y - 4 ? 3 : b.x > a.x ? 0 : 1; })()`)) as number;
        await (device === 'pad' ? padButton(page, ARROWS[way]!.button) : key(page, ARROWS[way]!.key));
        return false;
      });
      await goes(device === 'pad' ? padButton(page, 3) : key(page, 'KeyE'));
    } else await goes(point(page, device, it.use));
    await until(page, `pressing ${it.use} did nothing`, async () => (await page.evaluate('!!window.__used').catch(() => true)) as boolean || !(await isOpen(page, it).catch(() => false)));
    return `${note}used`;
  }
  if (device === 'pad') await padButton(page, 1);
  else if (device === 'key') await key(page, 'Escape');
  else await point(page, device, it.out!);
  await until(page, 'could not get out', async () => !(await isOpen(page, it)) && !(await page.evaluate('!!window.game?.miniGames?.active')));
  return `${note}left`;
}

async function open(browser: Browser, device: Device, path: string): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...(device === 'touch' ? { hasTouch: true } : {}) });
  await context.addInitScript(plugIn, device === 'pad');
  const page = await context.newPage();
  page.on('pageerror', (error) => failures.push(`${device} ${path}: the page threw: ${error.message}`));
  const url = new URL(BASE + path);
  url.searchParams.set('seed', String(CANONICAL_PARK_SEED));
  await page.goto(url.href, { timeout: BOOT_MS });
  if (path === '/' || path === '/slots') await page.waitForSelector('.charcreate-go, .slot-card', { timeout: BOOT_MS });
  else await page.waitForFunction('!!window.game?.player', null, { timeout: BOOT_MS });
  await page.waitForTimeout(1500);
  return page;
}

await fetch(BASE); // no server: say so once, not once a case
const browser = await launchServedBrowser(chromium, { args: process.platform === 'darwin' ? ['--use-angle=metal'] : [] });
try {
  for (const device of DEVICES) {
    let page: Page | null = null;
    let at = '';
    for (const it of CASES) {
      if (ONLY && !ONLY.includes(it.name)) continue;
      const why = it.spared?.[device];
      if (why) {
        console.log(`  --   ${device.padEnd(5)} ${it.name}: not asked: ${why}`);
        continue;
      }
      try {
        if (!page || at !== it.page) {
          await page?.context().close();
          page = await open(browser, device, it.page);
          at = it.page;
        }
        console.log(`  ok   ${device.padEnd(5)} ${it.name}: ${await run(page, device, it)}`);
        proved += 1;
        if (it.use) at = '';
      } catch (error) {
        const line = `${device} ${it.name}: ${(error as Error).message.split('\n')[0]}`;
        failures.push(line);
        console.error(`  FAIL ${line}`);
        const shots = process.env['CHECK_EVERY_DEVICE_SHOTS'];
        if (shots) await page?.screenshot({ path: `${shots}/${device}-${it.name}.png` }).catch(() => {});
        at = ''; // the next one starts clean
      }
    }
    await page?.context().close();
  }
} finally {
  await browser.close();
}
console.log('NOT COVERED: a real controller or phone, and any browser but Chromium.');
if (failures.length > 0 || proved === 0) {
  console.error(`check:every-device FAILED: ${proved} proved, ${failures.length} not:`);
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log(`check:every-device OK: ${proved} (thing, device) pairs, each with that device alone.`);
