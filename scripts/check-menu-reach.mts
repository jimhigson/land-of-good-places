/**
 * **Every button in the HUD's top row is on the screen, big enough for a
 * small thumb, and a tap on it lands on it — on a phone either way up, and on
 * a desktop.**
 *
 * ```
 * pnpm run check:served-menu-reach                       # serves the game itself
 * CHECK_MENU_REACH_URL=http://127.0.0.1:5948 pnpm run check:menu-reach
 * ```
 *
 * It began as a check on the ☰ menu's drawer (QA on PR #721, 17 October 2026:
 * on a phone held sideways the drawer pushed 📖 Cute-o-dex to an 11 px sliver
 * and 🗺️ Map off the screen, and nothing measured it). The ☰ button went on
 * 19 December 2026 — Jim: *"With just three the menu is redundant and
 * simplified, icon-only buttons can show all the time"* — so the row it
 * measures is now always shown, and the questions are the same ones asked of
 * a row nobody has to open.
 *
 * In a real Chromium against the served game, at each {@link VIEWPORTS} size —
 * beside the lobby café, stood up from breakfast (`/hotel-cafe`, then "Leave
 * breakfast"), so the "Have breakfast" chip floats over the chair beside her:
 * a busy HUD, not an empty one — and for every item in the row it asks
 * (a label — the purse — only the first: it is read, not pressed, and lets a
 * tap through to the park):
 *
 * 1. **all of it is on the screen** — its whole box inside the viewport, not a
 *    sliver of it;
 * 2. **it is big enough to hit** — at least {@link MIN_TARGET_PX} CSS px each
 *    way, since an icon-only button is only as big as its target;
 * 3. **nothing covers it** — `elementFromPoint` at its middle, and a quarter
 *    in from each corner, is the button or something inside it;
 * 4. **a tap there reaches it** — a real tap (a touchscreen tap on the phones,
 *    a mouse click on the desktop) at its centre, caught by a capturing
 *    listener that records which button the click landed on and stops it
 *    there, so nothing actually opens.
 *
 * And that the buttons are at least {@link MIN_GAP_PX} apart, and **the row covers
 * nothing else of the HUD** — no chip or other pill under it, in the gaps
 * between its buttons, or within one such gap of it. The chip is asked at every
 * place on the screen, not only where the park happens to put it: `ActionChips`
 * is told its item is there, and says where it would hang the row.
 *
 * And then, the Cute-o-dex opened from it, that **every button in the row is
 * under the book**: the row is lifted over the floating chips, and must not be
 * lifted over the panels too.
 *
 * And so it cannot pass by measuring nothing, the buttons every park has —
 * Cute-o-dex, Next day and map — must each be among them. Screenshots of the
 * row at every size go to `CHECK_MENU_REACH_SHOTS` (`/tmp/check-menu-reach` by
 * default).
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Browser } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';

const BASE = (process.env.CHECK_MENU_REACH_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const SEED = Number(process.env.CHECK_MENU_REACH_SEED ?? CANONICAL_PARK_SEED);
const SHOT_DIR = process.env.CHECK_MENU_REACH_SHOTS ?? '/tmp/check-menu-reach';
/** A park boots in seconds on a laptop and in minutes on a hosted runner's software renderer. */
const BOOT_TIMEOUT_MS = 240_000;

interface Viewport {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly touch: boolean;
  readonly scale: number;
}
/** QA's two sideways phones, an upright one, and a desktop. */
const VIEWPORTS: readonly Viewport[] = [
  { name: 'phone sideways 844x390 (iPhone 14/15)', width: 844, height: 390, touch: true, scale: 3 },
  { name: 'phone sideways 667x375 (iPhone SE)', width: 667, height: 375, touch: true, scale: 2 },
  { name: 'phone upright 390x844', width: 390, height: 844, touch: true, scale: 3 },
  { name: 'desktop 1280x800', width: 1280, height: 800, touch: false, scale: 1 },
];
/** Buttons every park's top row carries — the check is vacuous without them. */
const MUST_SHOW = ['pill--dex', 'pill--map', 'pill--selfie'] as const;
/**
 * The smallest a button in the row may be, each way, in CSS px. The shops'
 * rule — *"Everything a finger can hit is at least 56 px tall"* — and below
 * the 3rem the row's buttons are at the root scale's 20 px floor.
 */
const MIN_TARGET_PX = 56;
/**
 * The least clear air between two buttons in the row, CSS px (Jim, 25 Dec 2026:
 * *"Space the menu buttons in the top left further apart. Children are having
 * difficulty hitting the right one"*). They were 10 px apart.
 */
const MIN_GAP_PX = 24;

interface Item {
  readonly name: string;
  readonly classes: string;
  /** A button (the purse is a label, not a thing to press). */
  readonly pressable: boolean;
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly hitsItself: boolean;
  readonly hit: string;
}

const failures: string[] = [];
const notes: string[] = [];

try {
  const answer = await fetch(BASE);
  if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
} catch (error) {
  console.error(
    `check:menu-reach — nothing is serving ${BASE} (${String(error)}). Run \`pnpm run check:served-menu-reach\`, ` +
      'which serves the game itself, or point CHECK_MENU_REACH_URL at your own dev server.',
  );
  process.exit(1);
}
mkdirSync(SHOT_DIR, { recursive: true });

async function measure(browser: Browser, viewport: Viewport): Promise<void> {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.scale,
    hasTouch: viewport.touch,
    isMobile: viewport.touch,
  });
  try {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    // Beside the lobby café, stood up from breakfast: the "Have breakfast"
    // chip then floats over the chair beside her, in the middle of a phone's
    // screen — a busy HUD, not an empty one.
    await page.goto(`${BASE}/hotel-cafe?seed=${SEED}`);
    const leave = page.locator('.action-chip', { hasText: 'Leave breakfast' }).first();
    await leave.waitFor({ state: 'visible', timeout: BOOT_TIMEOUT_MS });
    if (viewport.touch) await leave.tap();
    else await leave.click();
    await page.locator('.action-chip').first().waitFor({ state: 'visible', timeout: 10_000 });
    await page.waitForSelector('#hud-menu .pill--map', { state: 'visible', timeout: BOOT_TIMEOUT_MS });
    await page.waitForSelector('#hud-menu .pill--dex', { state: 'visible', timeout: BOOT_TIMEOUT_MS });
    // Nothing to open: the row is always there. A moment for the chips to settle.
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOT_DIR}/${viewport.width}x${viewport.height}.png` });

    const items: Item[] = await page.evaluate(() =>
      [...document.querySelectorAll('#hud-menu > *')]
        .filter((element) => {
          const box = element.getBoundingClientRect();
          return getComputedStyle(element).display !== 'none' && box.width > 0 && box.height > 0;
        })
        .map((element) => {
          const box = element.getBoundingClientRect();
          // Its middle and four points a quarter in from its corners: a chip
          // across one corner of a pill is a pill a finger can miss.
          let hit: Element | null = null;
          for (const [fx, fy] of [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]] as const) {
            const at = document.elementFromPoint(box.left + box.width * fx, box.top + box.height * fy);
            if (!at || !element.contains(at)) {
              hit = at;
              break;
            }
            hit = at;
          }
          return {
            // An icon-only button's name is its label; the purse's is its text.
            name: element.getAttribute('aria-label') || (element.textContent ?? '').replace(/\s+/g, ' ').trim() || '?',
            classes: element.className,
            pressable: element instanceof HTMLButtonElement || element.getAttribute('role') === 'button',
            left: box.left,
            top: box.top,
            right: box.right,
            bottom: box.bottom,
            hitsItself: hit !== null && element.contains(hit),
            hit: hit ? `${hit.tagName.toLowerCase()}.${String(hit.className).split(' ').join('.')}` : 'nothing',
          };
        }),
    );
    const screen = { width: viewport.width, height: viewport.height };
    for (const pill of MUST_SHOW) {
      if (!items.some((item) => item.classes.split(' ').includes(pill))) {
        failures.push(`${viewport.name}: the top row shows no ${pill} — the check cannot vouch for a row it cannot find`);
      }
    }

    // The row covers nothing else of the HUD — over it, under it, or in the
    // gaps between its buttons: no chip, no other pill. The row's area is the
    // box round all its buttons; anything there is partly hidden by it.
    const intruders: string[] = await page.evaluate((GAP) => {
      const pills = [...document.querySelectorAll('#hud-menu > *')].map((element) => element.getBoundingClientRect());
      const shownPills = pills.filter((box) => box.width > 0 && box.height > 0);
      if (shownPills.length === 0) return [];
      const area = {
        left: Math.min(...shownPills.map((box) => box.left)) - GAP,
        top: Math.min(...shownPills.map((box) => box.top)) - GAP,
        right: Math.max(...shownPills.map((box) => box.right)) + GAP,
        bottom: Math.max(...shownPills.map((box) => box.bottom)) + GAP,
      };
      const shown = (element: Element): boolean => {
        for (let at: Element | null = element; at; at = at.parentElement) {
          const style = getComputedStyle(at);
          if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.05) return false;
        }
        return true;
      };
      return [...document.querySelectorAll('.action-chip, .pill')]
        .filter((element) => !element.closest('#hud-menu'))
        .filter((element) => {
          const box = element.getBoundingClientRect();
          return box.width > 0 && box.height > 0 && box.left < area.right && box.right > area.left && box.top < area.bottom && box.bottom > area.top;
        })
        .filter(shown)
        .map((element) => {
          const box = element.getBoundingClientRect();
          const name = (element.textContent ?? '').replace(/\s+/g, ' ').trim() || element.className;
          return `${name} (x ${box.left.toFixed(0)}–${box.right.toFixed(0)}, y ${box.top.toFixed(0)}–${box.bottom.toFixed(0)})`;
        });
    }, MIN_GAP_PX);
    for (const intruder of intruders) {
      failures.push(`${viewport.name}: ${intruder} is under the top row, between its buttons, or within ${MIN_GAP_PX} px of it`);
    }
    const inARow = [...items].filter((item) => item.pressable || item.classes.includes('petmenu')).sort((a, b) => a.left - b.left);
    for (const [index, item] of inARow.entries()) {
      const next = inARow[index + 1];
      if (next && next.top < item.bottom && next.left - item.right < MIN_GAP_PX) {
        failures.push(`${viewport.name}: ${item.name} and ${next.name} are ${(next.left - item.right).toFixed(1)} px apart, under ${MIN_GAP_PX}`);
      }
    }
    // The same question of a chip whose item is anywhere on the screen.
    const swept = await page.evaluate((GAP) => {
      interface Innards {
        place(zone: unknown): boolean;
        laidOut: { left: number; top: number; right: number; bottom: number };
        activeCamera(): { position: { clone(): Point } };
        boxCorner: Point;
      }
      interface Point {
        x: number;
        y: number;
        z: number;
        set(x: number, y: number, z: number): Point;
        clone(): Point;
        unproject(camera: unknown): Point;
      }
      const chips = (window as unknown as { game: { actionChips: Innards } }).game.actionChips;
      const boxes = [...document.querySelectorAll('#hud-menu > *')].map((element) => element.getBoundingClientRect()).filter((box) => box.width > 0);
      const right = Math.max(...boxes.map((box) => box.right)) + GAP;
      const bottom = Math.max(...boxes.map((box) => box.bottom)) + GAP;
      const camera = chips.activeCamera();
      let asked = 0;
      let moved = 0;
      const bad: string[] = [];
      for (let px = 4; px < innerWidth; px += 16) {
        for (let py = 4; py < innerHeight; py += 16) {
          const world = chips.boxCorner.clone().set((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2, 0.5).unproject(camera);
          // `place` lifts an item by 1.1 m before it projects it.
          chips.place({ x: world.x, y: world.y - 1.2, z: world.z, pickRadius: 0 });
          asked += 1;
          const box = chips.laidOut;
          if (px < right && py < bottom) moved += 1;
          if (box.left < right - 0.5 && box.top < bottom - 0.5) bad.push(`item at ${px},${py}: chip x ${box.left.toFixed(0)}–${box.right.toFixed(0)}, y ${box.top.toFixed(0)}–${box.bottom.toFixed(0)}`);
          if (box.left < -0.5 || box.right > innerWidth + 0.5 || box.bottom > innerHeight + 0.5) bad.push(`item at ${px},${py}: chip off the screen`);
        }
      }
      return { asked, moved, bad };
    }, MIN_GAP_PX);
    if (swept.moved === 0) failures.push(`${viewport.name}: no item was put in the menu's corner, so nothing was asked of it`);
    if (swept.bad.length > 0) failures.push(`${viewport.name}: ${swept.bad.length} of ${swept.asked} chip places are too near the row — ${swept.bad.slice(0, 3).join('; ')}`);
    notes.push(`${viewport.name}: a chip asked for at ${swept.asked} places, ${swept.moved} of them in the row's corner`);

    // A tap at each button's centre: which did the click land on? Caught on
    // the way down and stopped, so nothing opens.
    await page.evaluate(() => {
      const record = window as unknown as { menuReachTapped: string | null; menuReachCatch: (event: Event) => void };
      record.menuReachTapped = null;
      record.menuReachCatch = (event: Event): void => {
        const target = event.target instanceof Element ? event.target.closest('#hud-menu > *') : null;
        record.menuReachTapped = target ? target.className : `outside the row (${event.target instanceof Element ? event.target.tagName : '?'})`;
        event.stopPropagation();
        event.preventDefault();
      };
      window.addEventListener('click', record.menuReachCatch, { capture: true });
    });
    const lines: string[] = [intruders.length > 0 ? `${intruders.length} OTHER UI UNDER THE ROW` : 'nothing else under the row'];
    for (const item of items) {
      const where = `${item.name} at x ${item.left.toFixed(0)}–${item.right.toFixed(0)}, y ${item.top.toFixed(0)}–${item.bottom.toFixed(0)}`;
      const onScreen = item.left >= 0 && item.top >= 0 && item.right <= screen.width && item.bottom <= screen.height;
      if (!onScreen) {
        failures.push(`${viewport.name}: ${where} is not all on the ${screen.width}×${screen.height} screen`);
        lines.push(`${item.name} OFF-SCREEN`);
        continue;
      }
      // A label (the purse) is read, not pressed: on the
      // screen is all it owes. `pointer-events: none` lets a tap through it
      // to the park, which is the point of it.
      if (!item.pressable) {
        lines.push(`${item.name} (a label, y ${item.top.toFixed(0)}–${item.bottom.toFixed(0)})`);
        continue;
      }
      const width = item.right - item.left;
      const height = item.bottom - item.top;
      if (width < MIN_TARGET_PX || height < MIN_TARGET_PX) {
        failures.push(
          `${viewport.name}: ${where} is ${width.toFixed(0)}×${height.toFixed(0)} px, under the ${MIN_TARGET_PX} px a small thumb needs`,
        );
        lines.push(`${item.name} TOO SMALL`);
        continue;
      }
      if (!item.hitsItself) {
        failures.push(`${viewport.name}: ${where} is covered — part of it is ${item.hit}`);
        lines.push(`${item.name} COVERED`);
        continue;
      }
      const x = (item.left + item.right) / 2;
      const y = (item.top + item.bottom) / 2;
      await page.evaluate(() => {
        (window as unknown as { menuReachTapped: string | null }).menuReachTapped = null;
      });
      if (viewport.touch) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
      const tapped = await page.evaluate(() => (window as unknown as { menuReachTapped: string | null }).menuReachTapped);
      if (tapped !== item.classes) {
        failures.push(`${viewport.name}: a tap on ${where} landed on ${tapped ?? 'nothing at all'}`);
        lines.push(`${item.name} TAP MISSED`);
        continue;
      }
      lines.push(`${item.name} (${width.toFixed(0)}×${height.toFixed(0)} at y ${item.top.toFixed(0)}–${item.bottom.toFixed(0)})`);
    }
    // 5. Under the panels it opens. Lifting the row over the floating chips
    // must not lift it over the Cute-o-dex: a button drawn across the book's
    // corner, and pressable through it.
    await page.evaluate(() => {
      const record = window as unknown as { menuReachCatch: (event: Event) => void };
      window.removeEventListener('click', record.menuReachCatch, { capture: true });
    });
    const dex = await page.$('#hud-menu .pill--dex');
    if (dex) {
      if (viewport.touch) await dex.tap();
      else await dex.click();
      await page.waitForSelector('.cutodex[data-open="true"]', { timeout: 10_000 });
      await page.waitForTimeout(400);
      const over: string[] = await page.evaluate(() =>
        [...document.querySelectorAll('#hud-menu > button')]
          .filter((button) => {
            const box = button.getBoundingClientRect();
            if (box.width === 0 || box.height === 0) return false;
            const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
            return hit !== null && button.contains(hit);
          })
          .map((button) => button.getAttribute('aria-label') ?? button.className),
      );
      for (const name of over) failures.push(`${viewport.name}: "${name}" is drawn over the open Cute-o-dex`);
      lines.push(over.length > 0 ? `${over.length} OVER the Cute-o-dex` : 'row under the Cute-o-dex');
    } else {
      failures.push(`${viewport.name}: no Cute-o-dex button to open`);
    }
    if (errors.length > 0) failures.push(`${viewport.name}: the page threw — ${errors.join(' | ')}`);
    notes.push(`${viewport.name}: ${items.length} in the row — ${lines.join(', ')}`);
  } finally {
    await context.close().catch(() => {});
  }
}

const browser = await launchServedBrowser(chromium, { draws: 'when pictured', channel: 'chromium', headless: true });
try {
  for (const viewport of VIEWPORTS) {
    try {
      await measure(browser, viewport);
    } catch (error) {
      failures.push(`${viewport.name}: ${String(error)}`);
    }
  }
} finally {
  await browser.close().catch(() => {});
}

for (const note of notes) console.log(`check:menu-reach — ${note}`);
console.log(`check:menu-reach — screenshots of the row at every size in ${SHOT_DIR}`);
if (failures.length > 0) {
  for (const failure of failures) console.error(`  ✗ ${failure}`);
  console.error(`check:menu-reach FAILED — ${failures.length} problem(s)`);
  process.exit(1);
}
console.log(`check:menu-reach OK — every button of the top row on-screen, big enough, uncovered and tappable at ${VIEWPORTS.length} sizes`);
