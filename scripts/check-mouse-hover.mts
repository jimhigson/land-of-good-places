/**
 * **Whatever the mouse is over is lit, named and under a hand, and a click does it.**
 *
 * ```
 * pnpm run check:served-mouse-hover                        # serves the game itself
 * CHECK_MOUSE_HOVER_URL=http://127.0.0.1:5948 pnpm run check:mouse-hover
 * CHECK_MOUSE_HOVER_ONLY=hat,tree pnpm run check:mouse-hover
 * ```
 *
 * Jim, 27 Dec 2026, with a mouse at the hat stall: *"hovering over different hats
 * with the mouse doesn't show a rainbow outline on hover; cursor keys don't
 * change the currently selected hat … hovering over any item in park or elsewhere
 * that has an action associated should show the rainbow outline and also the name
 * of the action, and show the hand cursor, and clicking then should perform the
 * action. Touch and controller interactions not impacted."*
 *
 * In a real browser, with a real mouse, real keys and real taps:
 *
 * - at **every stall**: over each thing in turn, that one is outlined, its chip
 *   says it and the cursor is a hand; the arrows then move the choice though the
 *   mouse still lies where it was; and a click takes the thing;
 * - at **a thing of each kind** in the park and indoors: the same, off it all
 *   three go at once, and the click's action runs, after a walk where it is far;
 * - in **her wardrobe**: a row with more than fits has an arrow at each end, one
 *   that fits has none, and the arrows alone bring every choice into the clear,
 *   changing nothing she has on;
 * - with **a finger** none of it: no hand, and a tap chooses and does nothing yet.
 *
 * What ran is read from the zones' own actions, wrapped here, so a chip that only
 * looks right does not pass.
 */
import { chromium, type Browser, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { uncovered } from './lib/drawing.mts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';
import { SHOP_UNITS } from '../src/world/building/layout.ts';

const BASE = (process.env.CHECK_MOUSE_HOVER_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const ONLY = process.env.CHECK_MOUSE_HOVER_ONLY?.split(',') ?? null;
const BOOT_TIMEOUT_MS = 240_000;
/** Long enough for a slow runner to draw a few frames; a pass does not wait for it. */
const SOON_MS = 10_000;
/** A walk across a room, and what it was for. */
const WALK_MS = 90_000;

const STALLS: readonly { readonly name: string; readonly link: string }[] = [
  ...SHOP_UNITS.map(({ id }) => ({ name: id, link: `/castle?stall=${id}` })),
  { name: 'keyring', link: '/keychain-stall' },
  { name: 'chips', link: '/chips' },
];

/** One thing of each kind: `id` begins its zone's; `from` stands her that far from it in the park. */
const THINGS: readonly { readonly name: string; readonly link: string; readonly id: string; readonly from?: number }[] = [
  { name: 'tree', link: '/spawn?pos=0,20', id: 'tree-', from: 9 },
  { name: 'flower', link: '/spawn?pos=0,20', id: 'flower:', from: 5 },
  { name: 'booth', link: '/spawn?pos=0,20', id: 'stall:dodgems', from: 8 },
  { name: 'mall', link: '/castle?deck=0', id: 'shop-balloon' },
  { name: 'reception', link: '/hotel', id: 'hotel-reception' },
  { name: 'breakfast', link: '/hotel', id: 'hotel-chair-lobby' },
  { name: 'bed', link: '/hotel-suite', id: 'hotel-bed-bed-0' },
  { name: 'cat', link: '/library', id: 'library-cat' },
  { name: 'claw', link: '/arcade', id: 'arcade:claw-machine' },
  { name: 'reptile', link: '/reptile-house', id: 'reptile:' },
  { name: 'projector', link: '/planetarium', id: 'planetarium-projector' },
  { name: 'companion', link: '/spawn?pos=0,20', id: 'pet:' },
];

/** The game, as far as this looks into it. */
interface Peek {
  game: {
    enterDebugSpawn(x: number, z: number): void;
    currentZones(): Zone[];
    petPrompt: { pointedAt?(): Zone[] };
    cameraOverride: object | null;
    camera: { camera: object };
    player: { riding: boolean; position: { x: number; z: number; constructor: new (x: number, y: number, z: number) => { x: number; y: number; z: number; project(camera: object): { x: number; y: number; z: number } } } };
    selection: { selected: Zone | null; deps: { zones(): Zone[]; pointedAtOnly?(): Zone[] } };
    highlights: { lit: { id: string } | null; ring: { visible: boolean } };
    world: { stallView: { greeting?: boolean; looks?: { arrived: boolean } | null } | null };
  };
  ran: string[];
}
interface Zone {
  id: string;
  x: number;
  y: number;
  z: number;
  standX: number;
  standZ: number;
  selectableWhileRiding?: boolean;
  actions?: () => { id: string; label: string; run(): void }[];
}
interface Shown {
  selected: string | null;
  lit: string | null;
  chip: string;
  wants: string;
  ring: boolean;
  hand: boolean;
  ran: string[];
}

const problems: string[] = [];
const notes: string[] = [];

/** Remembers which actions ran, by the id of the thing. */
const listenIn = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const it = window as unknown as Peek;
    it.ran = [];
    const { deps } = it.game.selection;
    const heard = (zones: Zone[]): Zone[] =>
      zones.map((zone) => {
        const { actions } = zone;
        if (!actions) return zone;
        return { ...zone, actions: () => actions().map((action) => ({ ...action, run: () => (it.ran.push(zone.id), action.run()) })) };
      });
    const { zones, pointedAtOnly } = deps;
    deps.zones = () => heard(zones.call(deps));
    if (pointedAtOnly) deps.pointedAtOnly = () => heard(pointedAtOnly.call(deps));
  });

const shown = (page: Page): Promise<Shown> =>
  page.evaluate(() => {
    const { game, ran } = window as unknown as Peek;
    const zone = game.selection.selected;
    const canvas = document.querySelector<HTMLElement>('#game-canvas')!;
    return {
      selected: zone?.id ?? null,
      lit: game.highlights.lit?.id ?? null,
      chip: document.querySelector('.action-chips[data-show="true"] .action-chip')?.getAttribute('aria-label') ?? '',
      wants: zone?.actions?.()[0]?.label ?? '',
      ring: game.highlights.ring.visible,
      hand: /\bpointer$/.test(getComputedStyle(canvas).cursor),
      ran,
    };
  });

/** What she can use, by zone id, with where it is on the screen. */
const things = (page: Page, prefix: string): Promise<{ id: string; x: number; y: number; far: number }[]> =>
  page.evaluate((begins) => {
    const { game } = window as unknown as Peek;
    const V = game.player.position.constructor;
    const camera = game.cameraOverride ?? game.camera.camera;
    const canvas = document.querySelector('#game-canvas')!.getBoundingClientRect();
    return [...game.selection.deps.zones(), ...(game.selection.deps.pointedAtOnly?.() ?? [])]
      .filter((zone) => zone.id.startsWith(begins) && (!game.player.riding || zone.selectableWhileRiding === true) && (zone.actions?.().length ?? 0) > 0)
      .map((zone) => {
        const at = new V(zone.x, zone.y, zone.z).project(camera);
        const far = Math.hypot(zone.x - game.player.position.x, zone.z - game.player.position.z);
        return { id: zone.id, x: canvas.left + ((at.x + 1) / 2) * canvas.width, y: canvas.top + ((1 - at.y) / 2) * canvas.height, far };
      })
      .filter(({ x, y, far }) => far < 60 && x > canvas.left + 4 && x < canvas.right - 4 && y > canvas.top + 4 && y < canvas.bottom - 4)
      .sort((a, b) => a.far - b.far);
  }, prefix);

async function until(page: Page, what: (now: Shown) => boolean, ms = SOON_MS): Promise<Shown> {
  const end = Date.now() + ms;
  let now = await shown(page);
  while (!what(now) && Date.now() < end) {
    await page.waitForTimeout(40);
    now = await shown(page);
  }
  return now;
}

/** Puts the mouse on a thing: at its middle, or a little round it where that is behind something. */
async function pointAt(page: Page, id: string): Promise<{ now: Shown; x: number; y: number } | null> {
  let now: Shown | null = null;
  for (const [dx, dy] of [[0, 0], [0, -14], [0, -34], [18, -18], [-18, -18], [0, 14], [30, 0], [-30, 0], [0, -60]] as const) {
    const at = (await things(page, id)).find((one) => one.id === id);
    if (!at) return null;
    await page.mouse.move(at.x + dx + 3, at.y + dy);
    await page.mouse.move(at.x + dx, at.y + dy, { steps: 3 });
    now = await until(page, (one) => one.selected === id && one.hand, dx === 0 && dy === 0 ? 1500 : 500);
    if (now.selected === id && now.hand) return { now: await until(page, (one) => one.selected !== id || (one.lit === id && one.chip === one.wants), 3000), x: at.x + dx, y: at.y + dy };
  }
  return null;
}

/** Outlined, named and under a hand, or says which not. */
function lacks(now: Shown, id: string): string[] {
  const out: string[] = [];
  if (now.selected !== id) out.push(`${now.selected ?? 'nothing'} is chosen instead`);
  if (now.lit !== id) out.push(`the outline is round ${now.lit ?? 'nothing'}`);
  if (now.ring) out.push('there is a ring on the floor and no outline round it');
  if (now.chip === '' || now.chip !== now.wants) out.push(`the button says "${now.chip}", not "${now.wants}"`);
  if (!now.hand) out.push('the cursor is no hand');
  return out;
}

async function open(browser: Browser, link: string, touch = false): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: touch, isMobile: touch });
  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(`${link}: the page threw ${String(error)}`));
  await page.goto(`${BASE}${link}${link.includes('?') ? '&' : '?'}seed=${CANONICAL_PARK_SEED}`);
  await page.waitForFunction(() => (window as unknown as Partial<Peek>).game?.selection !== undefined, null, { timeout: BOOT_TIMEOUT_MS });
  await uncovered(page, BOOT_TIMEOUT_MS);
  return page;
}

/** Looking in, with the welcome over and the camera at rest. */
async function openStall(browser: Browser, link: string, touch = false): Promise<Page> {
  const page = await open(browser, link, touch);
  await page.waitForFunction(() => {
    const { game } = window as unknown as Peek;
    const view = game.world.stallView;
    return view !== null && !view.greeting && view.looks?.arrived !== false && game.currentZones().some((zone) => zone.selectableWhileRiding && zone.actions?.().length);
  }, null, { timeout: BOOT_TIMEOUT_MS });
  await page.waitForTimeout(1500);
  await listenIn(page);
  return page;
}

async function stall(browser: Browser, name: string, link: string): Promise<void> {
  const page = await openStall(browser, link);
  const all = await things(page, '');
  let last: string | null = null;
  for (const { id } of all) {
    const on = await pointAt(page, id);
    const missing = on ? lacks(on.now, id) : lacks(await shown(page), id);
    if (missing.length > 0) problems.push(`${name}: with the mouse over ${id}, ${missing.join('; ')}`);
    else last = id;
  }
  if (all.length === 0) problems.push(`${name}: nothing on it to point at`);
  if (all.length > 1) {
    // The mouse lies on the last of them: every one can still be got to with the arrows, and stays chosen.
    const reached = new Set<string>();
    for (const key of ['ArrowLeft', 'ArrowLeft', 'ArrowUp', 'ArrowUp', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowLeft', 'KeyW', 'KeyD', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowRight', 'ArrowDown']) {
      const before = (await shown(page)).selected;
      await page.keyboard.press(key, { delay: 50 });
      await until(page, (one) => one.selected !== before, 250);
      await page.waitForTimeout(150);
      const now = await shown(page);
      if (now.selected) reached.add(now.selected);
      if (now.selected !== before && now.lit !== now.selected) problems.push(`${name}: ${key} chose ${now.selected} and the outline is round ${now.lit}`);
    }
    const missed = all.filter(({ id }) => !reached.has(id));
    if (reached.size < 2) problems.push(`${name}: the arrows do not move the choice while the mouse lies on ${last}: always ${[...reached].join()}`);
    else if (missed.length > 0) problems.push(`${name}: the arrows never reach ${missed.map(({ id }) => id).join(', ')}`);
  }
  const target = all.at(-1);
  const on = target ? await pointAt(page, target.id) : null;
  if (target && on) {
    await page.mouse.click(on.x, on.y);
    const now = await until(page, (one) => one.ran.includes(target.id));
    if (now.ran.join() !== target.id) problems.push(`${name}: a click on ${target.id} did ${now.ran.join() || 'nothing'}`);
  }
  notes.push(`${name}: ${all.length} things`);
  await page.context().close();
}

async function thing(browser: Browser, { name, link, id: begins, from }: (typeof THINGS)[number]): Promise<void> {
  const page = await open(browser, link);
  await page.waitForTimeout(3000);
  await listenIn(page);
  let on: Awaited<ReturnType<typeof pointAt>> = null;
  let id = '';
  // The first of them she can see: one may stand behind a hedge, or a ride's trestles.
  for (let nth = 0; nth < (from === undefined ? 1 : 6) && !on; nth += 1) {
    if (from !== undefined) {
      const there = await page.evaluate(({ begins, from, nth }) => {
        const { game } = window as unknown as Peek;
        const zone = game.currentZones().filter((one) => one.id.startsWith(begins) && (one.actions?.().length ?? 0) > 0)[nth];
        if (!zone) return false;
        const dx = zone.standX - zone.x || 0.01;
        const dz = zone.standZ - zone.z || 0.01;
        const long = Math.hypot(dx, dz);
        game.enterDebugSpawn(zone.x + (dx / long) * from, zone.z + (dz / long) * from);
        return true;
      }, { begins, from, nth });
      if (!there) break;
      await page.waitForTimeout(2500);
    }
    for (const one of (await things(page, begins)).slice(0, 4)) {
      id = one.id;
      on = await pointAt(page, id);
      if (on) break;
    }
  }
  if (!on) {
    problems.push(`${name}: nothing whose id begins "${begins}" lights up under the mouse (last tried ${id || 'none: not one on the screen'})`);
    await page.context().close();
    return;
  }
  const missing = lacks(on.now, id);
  if (missing.length > 0) problems.push(`${name}: with the mouse over ${id}, ${missing.join('; ')}`);

  // Off it, onto the sky or a corner with nothing in it.
  let off: Shown | null = null;
  for (const [x, y] of [[1272, 792], [8, 792], [1272, 300], [640, 792]] as const) {
    await page.mouse.move(x, y, { steps: 2 });
    off = await until(page, (one) => !one.hand, 1000);
    if (!off.hand) break;
  }
  if (off?.hand) problems.push(`${name}: no corner of the screen without a hand, so leaving ${id} was not tried`);

  // Her pet walks about, and its button with it. Clicked where it stands: once it has kept its place on the screen
  // for 15 frames, and at a point with the park under the mouse, not its button.
  const aimed = (await pointAt(page, id)) ?? on;
  const middle = (await things(page, id)).find((one) => one.id === id);
  // flat-ok: pixels on the screen
  const round = [middle ? { x: aimed.x - middle.x, y: aimed.y - middle.y } : { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: -14 }, { x: 0, y: -34 }, { x: 18, y: -18 }, { x: -18, y: -18 }];
  const frames = (count: number): Promise<void> =>
    page.evaluate((count) => new Promise<void>((done) => {
      const next = (left: number): void => void (left > 0 ? requestAnimationFrame(() => next(left - 1)) : done());
      next(count);
    }), count);
  const place = async () => (await things(page, id)).find((one) => one.id === id);
  let clicked = false;
  for (let go = 0; go < 120 && !clicked; go += 1) {
    const was = await place();
    await frames(15);
    const at = await place();
    // flat-ok: pixels on the screen
    if (!was || !at || Math.hypot(at.x - was.x, at.y - was.y) > 1) continue;
    const by = round[go % round.length]!;
    await page.mouse.move(at.x + by.x, at.y + by.y);
    await frames(2);
    const lit = await shown(page);
    const park = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.id === 'game-canvas', [at.x + by.x, at.y + by.y]);
    if (lit.selected !== id || !lit.hand || !park) continue;
    await page.mouse.click(at.x + by.x, at.y + by.y);
    clicked = true;
  }
  if (!clicked) {
    problems.push(`${name}: ${id} never stood still and lit under the mouse a second time, so no click on it was tried`);
    await page.context().close();
    return;
  }
  const now = await until(page, (one) => one.ran.length > 0, WALK_MS);
  if (now.ran[0] !== id) problems.push(`${name}: a click on ${id} did ${now.ran.join() || 'nothing'}`);
  notes.push(`${name}: ${id}, "${on.now.wants}"`);
  await page.context().close();
}

/**
 * The sauces, by finger and by key: whichever is chosen its one button is where
 * it was; a tap on each does it there and then, and no other; and each key's
 * cap is by its thing, over no other, and only while keys are what she uses.
 */
async function sauces(browser: Browser): Promise<void> {
  const page = await openStall(browser, '/chips', true);
  for (const [width, height] of [[390, 844], [360, 640], [844, 390], [1280, 800]] as const) {
    const at = `sauces, ${width}x${height}`;
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(3000);
    // The counter is looked at afresh on the new screen, and the buttons with it: from when they have come to rest.
    await page.evaluate(() => {
      (window as unknown as { rest: object }).rest = { at: '', frames: 0 };
    });
    await page.waitForFunction(() => {
      const { rest } = window as unknown as { rest: { at: string; frames: number } };
      const at = [...document.querySelectorAll('.action-chips[data-show="true"] .action-chip')].map((chip) => Math.round(chip.getBoundingClientRect().left)).join();
      rest.frames = at !== '' && at === rest.at ? rest.frames + 1 : 0;
      rest.at = at;
      return rest.frames >= 60;
    }, null, { timeout: BOOT_TIMEOUT_MS, polling: 'raf' });
    const places = new Set<string>();
    const all = await things(page, 'stall-chips:');
    if (all.length !== 5) problems.push(`${at}: ${all.length} things on it, not four and the chips`);
    for (const { id, x, y } of all.filter((one) => !one.id.endsWith(':take'))) {
      const before = (await shown(page)).ran.length;
      await page.touchscreen.tap(x, y);
      const now = await until(page, (one) => one.ran.length > before);
      if (now.ran.slice(before).join() !== id) problems.push(`${at}: a tap on ${id} did ${now.ran.slice(before).join() || 'nothing'}`);
      await page.waitForTimeout(400);
      const buttons = await page.evaluate(() => [...document.querySelectorAll('.action-chips[data-show="true"] .action-chip')].map((chip) => (({ left, top, right, bottom }) => [left, top, right, bottom].map(Math.round).join())(chip.getBoundingClientRect())));
      if (buttons.length !== 1) problems.push(`${at}: ${buttons.length} buttons at ${id}, not one`);
      places.add(buttons[0] ?? '');
    }
    if (places.size > 1) problems.push(`${at}: the button moves: ${[...places].join(' / ')}`);
    if ((await keycaps(page)).length > 0) problems.push(`${at}: keycaps under a finger`);
  }
  // The stall finds a key's own thing itself, so what is on the chips is read, not what ran.
  const put = (): Promise<string[]> => page.evaluate(() => [...(window as unknown as { game: { world: { chipStall: { sauces: { put: string[] } } } } }).game.world.chipStall.sauces.put]);
  const before = (await put()).length;
  for (const key of ['s', 'k', 'a', 'm']) await page.keyboard.press(key, { delay: 60 });
  await page.waitForTimeout(400);
  const did = (await put()).slice(before).join();
  if (did !== 'spicy,ketchup,salt,mayo') problems.push(`sauces: S K A M put on ${did || 'nothing'}`);
  await page.waitForTimeout(600);
  const caps = await keycaps(page);
  if (caps.length !== 5) problems.push(`sauces: ${caps.length} keycaps, not five, once a key is pressed`);
  for (const [i, a] of caps.entries()) for (const b of caps.slice(i + 1)) if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) problems.push(`sauces: the ${a.says} cap is over the ${b.says} one`);
  const [last] = (await things(page, 'stall-chips:take'));
  if (last) await page.touchscreen.tap(last.x, last.y);
  const took = await until(page, (one) => one.ran.at(-1) === 'stall-chips:take');
  if (took.ran.at(-1) !== 'stall-chips:take') problems.push(`sauces: a tap on the chips did ${took.ran.at(-1) ?? 'nothing'}`);
  notes.push('sauces: a tap each on four screens, S K A M, and the chips taken');
  await page.context().close();
}

const keycaps = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.stall-key[data-show="true"]')].map((cap) => {
      const { left, right, top, bottom } = cap.getBoundingClientRect();
      return { says: cap.innerText, left, right, top, bottom };
    }),
  );

interface Row {
  arrows: number;
  long: boolean;
  /** The choices in the clear: wholly between the arrows. */
  clear: string[];
  every: string[];
  chosen: string;
  chosenClear: boolean;
}

/** Every row of the open tab. */
const rowsShown = (page: Page): Promise<Row[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.charcreate-tabpanel:not([hidden]) .option-carousel')]
      .filter((row) => row.getClientRects().length > 0)
      .map((row) => {
        const arrows = [...row.parentElement!.querySelectorAll('.option-carousel-arrow')].map((one) => one.getBoundingClientRect()).filter(({ width }) => width > 0);
        const from = arrows[0]?.right ?? row.getBoundingClientRect().left;
        const to = arrows[1]?.left ?? row.getBoundingClientRect().right;
        const buttons = [...row.querySelectorAll<HTMLElement>('button')].filter((one) => one.getClientRects().length > 0);
        const own = buttons.filter((one) => !one.matches('.option-carousel-copy'));
        const name = (one: HTMLElement): string => one.dataset.carouselOf ?? String([...row.querySelectorAll('.option-carousel-track > button:not(.option-carousel-copy)')].indexOf(one));
        const inTheClear = buttons.filter((one) => {
          const at = one.getBoundingClientRect();
          return at.left >= from - 1 && at.right <= to + 1;
        }).map(name);
        const chosen = own.find((one) => one.dataset.selected === 'true');
        const span = own[own.length - 1]!.getBoundingClientRect().right - own[0]!.getBoundingClientRect().left;
        return {
          arrows: arrows.length,
          long: span > row.parentElement!.clientWidth + 1,
          clear: inTheClear,
          every: own.map(name),
          chosen: chosen ? name(chosen) : '',
          chosenClear: !chosen || inTheClear.includes(name(chosen)),
        };
      }),
  );

/** Her wardrobe's rows, by mouse alone: arrows where there is more, none where there is not. */
async function wardrobeArrows(browser: Browser): Promise<void> {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(`wardrobe: the page threw ${String(error)}`));
  await page.goto(`${BASE}/wardrobe?seed=${CANONICAL_PARK_SEED}`);
  await page.waitForSelector('.charcreate--scene [role="tab"]', { timeout: BOOT_TIMEOUT_MS });
  await uncovered(page, BOOT_TIMEOUT_MS);
  let round = 0;
  let plain = 0;
  for (const [width, height] of [[390, 844], [1280, 800]] as const) {
    await page.setViewportSize({ width, height });
    for (const tab of await page.locator('.charcreate--scene [role="tab"]').all()) {
      if (!(await tab.isVisible())) continue;
      await tab.click();
      await page.waitForTimeout(900);
      const label = `wardrobe, ${width} wide, ${(await tab.getAttribute('id')) ?? 'a tab'}`;
      const rows = await rowsShown(page);
      for (const [nth, row] of rows.entries()) {
        const where = `${label}, row ${nth + 1}`;
        if (row.arrows !== (row.long ? 2 : 0)) problems.push(`${where}: ${row.arrows} arrows, and its ${row.every.length} choices ${row.long ? 'do not fit' : 'all fit'}`);
        if (!row.chosenClear) problems.push(`${where}: what she has on is under an arrow`);
        if (!row.long) {
          plain += 1;
          continue;
        }
        round += 1;
        if (row.arrows !== 2) continue;
        const frame = page.locator('.charcreate-tabpanel:not([hidden]) .option-carousel-frame:visible').nth(nth);
        for (const end of [1, 0]) {
          const seen = new Set((await rowsShown(page))[nth]!.clear);
          for (let press = 0; press < row.every.length && seen.size < row.every.length; press += 1) {
            await frame.locator('.option-carousel-arrow').nth(end).click();
            await page.waitForTimeout(600);
            for (const one of (await rowsShown(page))[nth]!.clear) seen.add(one);
          }
          if (seen.size < row.every.length) problems.push(`${where}: the ${end ? '>' : '<'} brought ${seen.size} of ${row.every.length} choices into the clear`);
        }
        const chosen = (await rowsShown(page))[nth]!.chosen;
        if (chosen !== row.chosen) problems.push(`${where}: the arrows changed what she has on, from ${row.chosen} to ${chosen}`);
      }
    }
  }
  if (round === 0 || plain === 0) problems.push(`wardrobe: ${round} rows with more than fits and ${plain} that fit, so half of this was not looked at`);
  notes.push(`wardrobe: arrows on ${round} rows with more than fits, none on ${plain} that fit`);
  await context.close();
}

/** A finger chooses with a tap and does nothing yet, and never makes a hand. */
async function finger(browser: Browser): Promise<void> {
  const at = await openStall(browser, '/castle?stall=hat', true);
  const hats = await things(at, '');
  const chosen = (await shown(at)).selected;
  const other = hats.find(({ id }) => id !== chosen);
  if (!other) problems.push('finger: only one hat');
  else {
    await at.touchscreen.tap(other.x, other.y);
    const now = await until(at, (one) => one.selected === other.id);
    if (now.selected !== other.id) problems.push(`finger: a tap on ${other.id} chose ${now.selected}`);
    if (now.hand) problems.push('finger: a tap made a hand cursor');
    if (now.ran.length > 0) problems.push(`finger: a first tap at a stall did ${now.ran.join()}`);
  }
  await at.context().close();

  const mall = await open(browser, '/castle?deck=0', true);
  await mall.waitForTimeout(3000);
  await listenIn(mall);
  const shop = (await things(mall, 'shop-'))[0];
  if (!shop) problems.push('finger: no stall in sight in the mall');
  else {
    const stood = await mall.evaluate(() => ({ ...(window as unknown as Peek).game.player.position }));
    await mall.touchscreen.tap(shop.x, shop.y);
    const now = await until(mall, (one) => one.selected?.startsWith('shop-') === true);
    await mall.waitForTimeout(1000);
    const stands = await mall.evaluate(() => ({ ...(window as unknown as Peek).game.player.position }));
    if (!now.selected?.startsWith('shop-')) problems.push(`finger: a tap on ${shop.id} chose ${now.selected}`);
    if (now.hand) problems.push('finger: a tap in the mall made a hand cursor');
    if (now.ran.length > 0 || Math.hypot(stands.x - stood.x, stands.z - stood.z) > 0.2) problems.push('finger: a first tap on a far stall walked her or did it');
  }
  await mall.context().close();
}

const browser = await launchServedBrowser(chromium, { draws: 'when pictured', args: ['--mute-audio', ...(process.platform === 'darwin' ? ['--use-angle=metal', '--ignore-gpu-blocklist'] : [])] });
try {
  const wanted = (name: string): boolean => !ONLY || ONLY.includes(name);
  for (const { name, link } of STALLS) if (wanted(name)) await stall(browser, name, link).catch((error) => problems.push(`${name}: ${String(error).split('\n')[0]}`));
  for (const one of THINGS) if (wanted(one.name)) await thing(browser, one).catch((error) => problems.push(`${one.name}: ${String(error).split('\n')[0]}`));
  if (wanted('sauces')) await sauces(browser).catch((error) => problems.push(`sauces: ${String(error).split('\n')[0]}`));
  if (wanted('wardrobe')) await wardrobeArrows(browser).catch((error) => problems.push(`wardrobe: ${String(error).split('\n')[0]}`));
  if (wanted('finger')) await finger(browser).catch((error) => problems.push(`finger: ${String(error).split('\n')[0]}`));
} finally {
  await browser.close();
}
for (const note of notes) process.stderr.write(`  ${note}\n`);
if (problems.length > 0) {
  console.error(`check:mouse-hover FAILED (${problems.length}):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`check:mouse-hover: ${notes.length} places lit, named and clicked with a mouse, and none of it for a finger.`);
