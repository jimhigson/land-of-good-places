/**
 * **Every picture of a model shown as an icon has one line round it: the drawn
 * icons' ink, at the drawn icons' thickness** — Jim, 25 December 2026: *"make
 * them outlined in black only to match the icons, with the outline at the same
 * line thickness"*.
 *
 * ```
 * pnpm run check:served-icon-outlines                       # serves the game itself
 * CHECK_ICON_OUTLINES_URL=http://127.0.0.1:5948 pnpm run check:icon-outlines
 * ```
 *
 * In a real Chromium, on a laptop and a phone, it measures pixels:
 *
 * 1. a drawn icon on the character creator's tabs is the ruler: how thick its
 *    line is, for its size;
 * 2. every picture beside it, and every one in the pet menu, has that line at
 *    the size it is shown;
 * 3. every place and face the map paints has it at the size of the map
 *    button's drawing, zoomed out and zoomed in;
 * 4. everything on the Cute-o-dex's shelf she has found has it at the size of
 *    the drawings on that shelf, and nothing she has not found has any;
 * 5. and so does every other thing the Cute-o-dex can ever show.
 *
 * "Has it" is: nearly all the pixels round the picture's edge are ink, and the
 * commonest distance from outside it to the first pixel that is not ink is the
 * thickness.
 */
import { chromium, type Page } from 'playwright-core';
import type { ShelfSectionSpec } from '../src/ui/DexShelfView.ts';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';

const BASE = (process.env.CHECK_ICON_OUTLINES_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const BOOT_TIMEOUT_MS = 240_000;
const SIZES = [
  { name: 'laptop', viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 },
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
] as const;
/** The least of a picture's edge that must be ink. The rest is where two edges meet in a pixel. */
const MIN_INKED = 0.95;
/** How far a line may be from the drawn icons', as a fraction of it: a pixel or two at the size measured. */
const TOLERANCE = 0.25;
/** The same for the shelf's live models, whose line is pushed out from their corners, and is a little off along a short side. */
const TOLERANCE_LIVE = 0.4;

/** Ink this deep, as a share of a picture's ink, is dark hair and not a line: Rosa's 0.64, the next darkest head 0.51 and measured clean, a line's 0. */
const DARK_INSIDE = 0.58;
/** As many dark-haired children as may happen by on the map before the rest are too few to go by. */
const MOST_DARK = 3;

interface Line {
  readonly what: string;
  /** Of the pixels round the edge, how many are ink. */
  readonly inked: number;
  readonly thick: number;
  /** Of its ink-coloured pixels, how many are deeper in than a line half as thick again would reach: hair, never line. */
  readonly deep: number;
  /** What the thickness should be, in the same pixels; `null` for the ruler. */
  readonly want: number | null;
}

const failures: string[] = [];
let measured = 0;

function judge(where: string, lines: readonly Line[], atLeast: number, tolerance = TOLERANCE): void {
  measured += lines.length;
  if (lines.length < atLeast) failures.push(`${where}: only ${lines.length} pictures to measure, wanted ${atLeast}`);
  // A child whose hair is all ink-dark: her line is there, and runs into her hair. Either nothing measures, or
  // the hair does, as line (Rosa, all round her face: 13 px for 10, 26 Dec 2026), and most of her ink is deep inside.
  if (process.env.ICON_OUTLINES_DEEP) console.error(`${where}: deep ${lines.map((line) => line.deep.toFixed(2)).join(' ')}`);
  const dark = lines.filter(({ inked, thick, deep }) => inked >= MIN_INKED && (thick === 0 || deep >= DARK_INSIDE));
  if (dark.length > Math.max(MOST_DARK, lines.length / 10)) failures.push(`${where}: ${dark.length} of ${lines.length} too dark to measure`);
  if (dark.length > 0) console.error(`${where}: ${dark.length} as dark as ink all round, so its line's colour is checked and not its thickness`);
  const bad = lines.filter((line) => !dark.includes(line)).filter(({ inked, thick, want }) => !(inked >= MIN_INKED && want !== null && Math.abs(thick / want - 1) <= tolerance));
  for (const { what, inked, thick, want } of bad) {
    failures.push(`${where}, ${what}: ${(inked * 100).toFixed(0)}% of its edge is ink, ${thick.toFixed(1)} px thick, wanted ${want?.toFixed(1)}`);
  }
  const ratios = lines.filter((line) => !dark.includes(line)).map(({ thick, want }) => thick / (want ?? NaN)).sort((a, b) => a - b);
  console.log(`${where}: ${lines.length} measured, ${lines.length - bad.length} right; thickness ${ratios[0]?.toFixed(2)} to ${ratios.at(-1)?.toFixed(2)} of a drawn icon's`);
}

/** The ruler and the tools, put in the page. */
const TOOLS = `
window.__lines = (() => {
  const measure = (canvas, ink, want = 16) => {
    const { width: w, height: h } = canvas;
    const data = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 127;
    const inky = (x, y) => { const i = (y * w + x) * 4; return Math.hypot(data[i] - ink[0], data[i + 1] - ink[1], data[i + 2] - ink[2]) < 30; };
    let edge = 0, inked = 0;
    const thick = [];
    // Ink-coloured further in than this is dark hair, not the line.
    const REACH = Math.ceil(want * 2) + 1;
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      if (!solid(x, y)) continue;
      const around = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      const isInk = inky(x, y);
      if (around.some(([dx, dy]) => !solid(x + dx, y + dy))) { edge += 1; if (isInk) inked += 1; }
      if (isInk || !around.some(([dx, dy]) => solid(x + dx, y + dy) && inky(x + dx, y + dy))) continue;
      let best = Infinity;
      for (let r = 1; r <= Math.min(REACH, best); r += 1) for (let k = -r; k <= r; k += 1)
        for (const [dx, dy] of [[k, -r], [k, r], [-r, k], [r, k]])
          if (!solid(x + dx, y + dy)) best = Math.min(best, Math.hypot(dx, dy));
      if (best < REACH) thick.push(best - 1);
    }
    // The commonest, within a pixel: a picture dark in places has ink-like pixels inside its line there.
    const near = (t) => thick.reduce((n, other) => n + (Math.abs(other - t) <= 1 ? 1 : 0), 0);
    let commonest = 0, most = 0;
    for (const t of new Set(thick.map((each) => Math.round(each * 4) / 4))) { const n = near(t); if (n > most) [commonest, most] = [t, n]; }
    // Every third pixel each way is plenty to tell a head of dark hair from a line.
    const FAR = Math.ceil(want * 1.6);
    let ink3 = 0, deep3 = 0;
    for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) {
      if (!solid(x, y) || !inky(x, y)) continue;
      ink3 += 1;
      let out = false;
      for (let a = 0; a < 16 && !out; a += 1) for (let r = 1; r <= FAR && !out; r += 1) out = !solid(Math.round(x + Math.cos((a * Math.PI) / 8) * r), Math.round(y + Math.sin((a * Math.PI) / 8) * r));
      if (!out) deep3 += 1;
    }
    return { inked: edge ? inked / edge : 0, thick: commonest, deep: ink3 ? deep3 / ink3 : 0 };
  };
  const canvasOf = (width, height, paint) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width); canvas.height = Math.ceil(height);
    paint(canvas.getContext('2d', { willReadFrequently: true }));
    return canvas;
  };
  return { measure, canvasOf };
})();`;

/** Measured this many times bigger than on the page, so a line is a good few pixels. */
const BLOW_UP = 5;

/** The drawn icon's line, in its font size, measured on the creator's first drawn tab. */
async function ruler(page: Page): Promise<{ em: number; ink: number[] }> {
  return page.evaluate(async (blowUp) => {
    const tools = (window as any).__lines;
    const { INK } = await import('/src/core/icons.ts' as string);
    const ink = [1, 3, 5].map((at) => Number.parseInt((INK as string).slice(at, at + 2), 16));
    const svg = document.querySelector<SVGElement>('.charcreate [role=tablist] svg.lgp-icon')!;
    const em = Number.parseFloat(getComputedStyle(svg).fontSize) * blowUp;
    const copy = svg.cloneNode(true) as SVGElement;
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    copy.setAttribute('width', String(em));
    copy.setAttribute('height', String(em));
    const image = new Image();
    image.src = `data:image/svg+xml,${encodeURIComponent(copy.outerHTML)}`;
    await image.decode();
    const line = tools.measure(tools.canvasOf(em, em, (ctx: CanvasRenderingContext2D) => ctx.drawImage(image, 0, 0)), ink);
    if (line.inked < 0.9) throw new Error(`the ruler is not drawn in ink: ${line.inked}`);
    return { em: line.thick / em, ink };
  }, BLOW_UP);
}

/** Every picture under `selector`, at the size it is shown. */
async function pictures(page: Page, selector: string, rule: { em: number; ink: number[] }): Promise<Line[]> {
  return page.evaluate(
    async ({ selector, rule, blowUp }) => {
      const tools = (window as any).__lines;
      const out: Line[] = [];
      for (const image of document.querySelectorAll<HTMLImageElement>(`${selector} .thing-icon img`)) {
        const box = { w: image.clientWidth * blowUp, h: image.clientHeight * blowUp };
        if (!box.w) continue;
        const canvas = tools.canvasOf(box.w, box.h, (ctx: CanvasRenderingContext2D) => {
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(image, 0, 0, box.w, box.h);
        });
        const em = Number.parseFloat(getComputedStyle(image).fontSize) * blowUp;
        out.push({ what: image.closest('button')?.textContent?.trim() || 'a picture', ...tools.measure(canvas, rule.ink, rule.em * em), want: rule.em * em });
      }
      return out;
    },
    { selector, rule, blowUp: BLOW_UP },
  );
}

/** Every place and face the map paints in its next frame, at the size it paints them. */
async function mapPictures(page: Page, rule: { em: number; ink: number[] }): Promise<Line[]> {
  return page.evaluate(
    async ({ rule, blowUp }) => {
      const tools = (window as any).__lines;
      const canvas = document.querySelector('.parkmap-canvas')!;
      const box = canvas.getBoundingClientRect();
      const seen = new Map<HTMLCanvasElement, { w: number; h: number }>();
      const proto = CanvasRenderingContext2D.prototype;
      const own = proto.drawImage;
      proto.drawImage = function (this: CanvasRenderingContext2D, ...args: any[]) {
        // A picture is a canvas of its own, painted whole into a box on the map.
        if (this.canvas.classList.contains('parkmap-canvas') && args[0] instanceof HTMLCanvasElement && args.length === 5) {
          const m = this.getTransform();
          const css = (Math.hypot(m.a, m.b) * box.width) / this.canvas.width;
          seen.set(args[0], { w: args[3] * css, h: args[4] * css });
        }
        return (own as any).apply(this, args);
      } as typeof own;
      // A nudge in and back, so it paints itself afresh rather than from what it kept.
      for (const deltaY of [-20, 20]) {
        canvas.dispatchEvent(new WheelEvent('wheel', { deltaY, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, bubbles: true, cancelable: true }));
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      proto.drawImage = own;
      const button = document.querySelector('.pill--map svg.lgp-icon')!;
      const want = rule.em * Number.parseFloat(getComputedStyle(button).fontSize) * blowUp;
      return [...seen].map(([source, { w, h }], i): Line => {
        const copy = tools.canvasOf(w * blowUp, h * blowUp, (ctx: CanvasRenderingContext2D) => ctx.drawImage(source, 0, 0, w * blowUp, h * blowUp));
        return { what: `picture ${i + 1} (${w.toFixed(0)}x${h.toFixed(0)})`, ...tools.measure(copy, rule.ink, want), want };
      });
    },
    { rule, blowUp: BLOW_UP },
  );
}

/**
 * The shelf as it stands — or, `asIfFound`, as it will be once she has found
 * everything — drawn without its wood: the found things, and how many of the unfound have
 * any ink.
 */
async function shelf(page: Page, rule: { em: number; ink: number[] }, asIfFound: boolean): Promise<{ found: Line[]; unfound: number; unfoundInk: number }> {
  return page.evaluate(
    async ({ rule, asIfFound }) => {
      const tools = (window as any).__lines;
      const view = (window as any).game.cuteODex.shelf;
      const found: Line[] = [];
      let unfound = 0;
      let unfoundInk = 0;
      const kept = { chosen: view.chosenId, specs: view.specs };
      view.setRunning(false);
      // A book not running gives its picture back, down to one pixel (#1112): measured by hand here, it is wanted whole.
      view.renderer.setSize(view.width, view.height);
      if (asIfFound) {
        view.setShelf((view.specs as ShelfSectionSpec[]).map((spec) => ({ ...spec, cubbies: spec.cubbies.map((each) => ({ ...each, label: each.id, found: true })) })));
        view.measure();
      }
      view.chosenId = null;
      view.hoverId = null;
      const cubbies = [...view.cubbies.values()];
      const ratio = view.renderer.getPixelRatio();
      view.renderer.setPixelRatio(4);
      for (const cubby of cubbies) {
        view.scroll.pos = 0;
        view.reveal(cubby.spec.id, 'center', false);
        for (let i = 0; i < 200 && view.placed.get(cubby.modelKey) === undefined && !view.emojis.has(cubby.modelKey); i += 1) {
          view.draw(0);
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        // Always at the same turn, whatever the time.
        view.elapsed = 0;
        const placed = view.placed.get(cubby.modelKey);
        if (placed) placed.hop = 0;
        view.draw(0);
        if (!view.placed.get(cubby.modelKey)) continue;
        for (const section of view.sections) section.face.visible = section.inside.visible = section.words.visible = false;
        for (const other of view.cubbies.values()) other.slot.visible = other === cubby;
        for (const slot of view.highlights) slot.shell.visible = slot.ring.visible = slot.rim.visible = false;
        view.renderer.render(view.scene, view.camera);
        const cell = cubby.layout.opening;
        const pad = cell.w * 0.25;
        const [left, top] = [cell.x - pad, cell.y - view.scroll.pos - pad];
        const canvas = tools.canvasOf((cell.w + pad * 2) * 4, (cell.h + pad * 2) * 4, (ctx: CanvasRenderingContext2D) => ctx.drawImage(view.canvas, -left * 4, -top * 4));
        for (const section of view.sections) section.face.visible = section.inside.visible = section.words.visible = true;
        // A secret's drawing stands on the same shelf at 0.4 of the opening (SECRET_EMOJI_SIZE).
        const want = rule.em * cell.w * 0.4 * 4;
        const line = tools.measure(canvas, rule.ink, want);
        if (cubby.spec.found) found.push({ what: cubby.spec.label, ...line, want });
        else {
          unfound += 1;
          if (line.inked > 0) unfoundInk += 1;
        }
      }
      view.renderer.setPixelRatio(ratio);
      view.chosenId = kept.chosen;
      view.setShelf(kept.specs);
      view.setRunning(true);
      return { found, unfound, unfoundInk };
    },
    { rule, asIfFound },
  );
}

const browser = await launchServedBrowser(chromium, { channel: 'chromium', headless: true });
try {
  for (const size of SIZES) {
    try {
      const context = await browser.newContext(size);
      const open = async (path: string): Promise<Page> => {
        const page = await context.newPage();
        await page.addInitScript(TOOLS);
        await page.goto(`${BASE}${path}`);
        return page;
      };
      const creator = await open('/');
      // "How many players?" comes first (`ui/StartScreen.ts`).
      await creator.click('.start-one', { timeout: BOOT_TIMEOUT_MS });
      await creator.waitForSelector('.charcreate [role=tablist] .thing-icon img', { timeout: BOOT_TIMEOUT_MS });
      await creator.waitForTimeout(1500);
      const rule = await ruler(creator);
      console.log(`${size.name}: a drawn icon's line is ${rule.em.toFixed(4)} of its size`);
      judge(`${size.name}, the creator`, await pictures(creator, '.charcreate', rule), 5);
      await creator.close();

      const park = await open(`/spawn?pos=21,-15&facing=0&bagpets=12&seed=${CANONICAL_PARK_SEED}`);
      await park.waitForSelector('.pill--pets .thing-icon img', { timeout: BOOT_TIMEOUT_MS });
      const press = (what: string): Promise<void> => park.evaluate((at) => document.querySelector<HTMLElement>(at)!.click(), what);
      await press('.pill--pets');
      await park.waitForTimeout(500);
      judge(`${size.name}, the pet button and menu`, await pictures(park, 'body', rule), 13);
      await park.keyboard.press('Escape');

      await press('.pill--map');
      await park.waitForTimeout(2500);
      judge(`${size.name}, the map`, await mapPictures(park, rule), 20);
      const map = (await park.locator('.parkmap-canvas').boundingBox())!;
      await park.evaluate(({ x, y }) => {
        for (let i = 0; i < 6; i += 1) document.querySelector('.parkmap-canvas')!.dispatchEvent(new WheelEvent('wheel', { deltaY: -200, clientX: x, clientY: y, bubbles: true, cancelable: true }));
      }, { x: map.x + map.width / 2, y: map.y + map.height / 2 });
      await park.waitForTimeout(1200);
      judge(`${size.name}, the map zoomed in`, await mapPictures(park, rule), 5);
      await park.evaluate(() => (window as any).game.parkMap.close());

      await press('.pill--dex');
      await park.waitForFunction(() => (window as any).game.cuteODex.shelf?.layout, undefined, { timeout: BOOT_TIMEOUT_MS });
      await park.waitForTimeout(1500);
      const now = await shelf(park, rule, false);
      judge(`${size.name}, the Cute-o-dex`, now.found, 10, TOLERANCE_LIVE);
      console.log(`${size.name}, not found yet: ${now.unfound} looked at, ${now.unfoundInk} with ink`);
      if (now.unfound < 20 || now.unfoundInk > 0) failures.push(`${size.name}: ${now.unfoundInk} of ${now.unfound} things not found yet have ink round them`);
      judge(`${size.name}, everything in the Cute-o-dex`, (await shelf(park, rule, true)).found, 60, TOLERANCE_LIVE);
      await context.close();
    } catch (error) {
      failures.push(`${size.name}: ${String((error as Error).stack ?? error).slice(0, 500)}`);
    }
  }
} finally {
  await browser.close().catch(() => {});
}
if (failures.length > 0) {
  console.error(`check:icon-outlines — ${failures.length} wrong:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`check:icon-outlines — ${measured} pictures, each with one line round it like a drawn icon's.`);
