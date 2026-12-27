/**
 * **`check:book-reader` — the library's picture books, in a real browser** (#717).
 *
 * ```
 * pnpm run check:served-book-reader                 # serves the game itself (the gate's form)
 * CHECK_BOOK_READER_URL=http://127.0.0.1:5471 pnpm run check:book-reader   # against your own server
 * CHECK_BOOK_READER_PARK=shown …                     # keep the paused park drawn under the book (QA shots)
 * CHECK_BOOK_READER_CHAPTER=overlong …               # mutation: the chapter fixture carries the over-long page (must go red)
 * ```
 *
 * **Frame-rate independent.** Every read after an input waits for the game's
 * own frames to pass (`settleTurn`, `nextFrames`), never only for
 * milliseconds, so a slow renderer cannot make it read a page before its turn
 * began — and after the first screenshot the paused park under the book is not
 * drawn ({@link PARK_SHOWN}), which is most of a frame's cost on CI's software
 * renderer.
 *
 * The reader is three.js — a book of curling paper meshes whose pictures are
 * the park's own models rendered to textures — so nothing short of a running
 * page can say whether it works. This drives the **real `/book?id=` deep link**
 * in Chromium and asks, off the built page and never off the reader's own
 * arithmetic:
 *
 * 1. **It opens, as a mode.** `/book?id=` lands with the reader showing the
 *    book asked for, the park paused under it (`frameContext.dt` is zero) and
 *    the HUD's top row off the screen (`.hud-menu` is `display: none`, the same
 *    mechanism `check:hud-during-rides` measures for rides).
 * 2. **A tap turns the page.** A real click on the page button over the
 *    right-hand page, and the spread index must advance by exactly one when
 *    the turn finishes — and back by one from the left-hand page. Then every
 *    other road, each exactly one page a press: the outer half of each round
 *    arrow; → held for many frames (the input system's left–right value, the
 *    same road a stick and a d-pad take), A (the hop), ← and Space, with the
 *    corner of the page the controller points at lifted; and a mouse swipe
 *    each way across the right-hand page, whose closing click must not turn a
 *    second page.
 * 3. **The words meet the TEXT RULE as rendered.** For every painted face, the
 *    page's height on screen is measured by projecting the face's own mesh
 *    vertices through the reader's camera; the face's font size in canvas
 *    pixels, scaled by that height over the canvas's, is its size on screen in
 *    CSS pixels, and it must be at least the document's root font size — the
 *    one shared minimum (`--lgp-text-min` is `1rem`). At three window sizes:
 *    a laptop, a landscape phone and a portrait phone.
 * 4. **The buttons are where the pages are, and clear of the ✕.** Each page
 *    button must cover its page's projected rectangle, and neither page may sit under the
 *    close button. On the portrait phone the book shows **one page at a
 *    time**: the framed page must fill most of the screen's width, the
 *    forward button must cover it, the back button must sit clear of it, a
 *    tap must pan to the facing page and then turn the leaf, ‹ must come
 *    back, and reading to the last page there must file the bookmark too.
 *    4b. **Nothing flat is drawn over the book** (Jim, 27 Dec 2026), whatever
 *    she plays with: in a picture book, a chapter book and the long book, at
 *    all three sizes, no element (nor its `::before` or `::after`) that covers
 *    a good part of a page paints anything, with the mouse on the page, straight
 *    after a click, and with a key. With a key, what the press will do shows in
 *    the book: the corner of the page that would turn is off the paper, or its
 *    round arrow is ringed where nothing would turn; with the mouse, neither.
 * 5. **Every book resolves.** Each is opened in turn and every face
 *    painted: its kind's page count (`BOOK_PAGE_COUNTS`: a picture book 4–6, a
 *    chapter book 8–10), an even number of faces, every texture a real canvas,
 *    every picture's model coverage — read off the rendered *pixels* — above
 *    nothing, and every face with words at or above the floor. And **no book
 *    links a shader program**: after the first book (which warms them all —
 *    the bus ride does it in a real arrival), opening and painting each of the
 *    others must call `linkProgram` exactly zero times. A link count is the
 *    same on every machine, unlike the milliseconds a link costs.
 * 6. **Reading to the end files a bookmark, and the bookmark reopens it.** One
 *    book is turned to its last page, the Cute-o-dex is opened, its bookmark
 *    must be there and pressable, and pressing it must open that book again.
 * 7. **Escape closes it** and gives the park and the menu back. Then a book is
 *    opened, painted and closed again, and the renderer's own count of live
 *    geometries and textures must come back to exactly what it was: nothing
 *    built for a book — its paper, its cover, a picture's models or the hill
 *    under them — may outlive it on the GPU.
 * 8. **The celebrations wait for the book.** With every Cute-o-dex entry but
 *    one book found (driven through the game's own store and the dex's own
 *    list of entries), that book is read to its end: no celebration may show
 *    over its last page; closing it must let the Cute-o-dex's out, and closing
 *    that the library's (every picture book read) — one at a time, never two
 *    at once. And `C`, the dex's own key, must not open the dex over an open
 *    book.
 * 9. **Every page's words stay in their box, in both orientations.** Every
 *    worded face of every book opened above is held to where its words had to
 *    go, measured from outside the painter: the lines, joined, are the page's
 *    words exactly (nothing cut off); every line re-measured here in the face's
 *    own font is no wider than its box; the painted block sits inside its box
 *    and clear of the picture; and the painted **pixels** carry no ink in the
 *    page's margins, below the words or beside them. Then **every chapter
 *    page** — each real chapter book's, and a fixture chapter book's that
 *    lives in this check, 20 to 40 words a page, standing in until the real
 *    books land — is held to it on the laptop (a landscape spread), on the
 *    portrait phone (one page at a time) and on the landscape phone. On the
 *    first two every page must fit, with a picture at least
 *    `CHAPTER_MIN_PICTURE_SCALE` of full size; a phone held on its side may instead
 *    show the reader's "turn your phone upright" card, and then its pages
 *    are not measured (it says so). CONTROL: an over-long fixture page (far
 *    over forty words) must be refused on the laptop — the card up — and its
 *    painted overflow must be seen by the same instrument, or the check
 *    cannot tell an over-long page from a good one and fails. Then (9b) the
 *    picture models' sheet, a book that lives here: every model a chapter
 *    book may name is drawn on a page this check opens, and opening the sheet
 *    links no shader program.
 * 10. **A book straight off the shelf** (#718). In a fresh profile, the real
 *    `/library?at=` link stands her at the first readable book's stand
 *    (`SHELF_BOOKS[0]`), facing its case: the game's own selection must hold
 *    that book's zone (so its chip shows over it), and running the zone's
 *    primary action — what the chip and E run — must open that very book as
 *    a mode: the reader on its id, the park paused under it, the menu off the
 *    screen.
 * 11. **Her library card on her Cute-o-dex shelf, at full strength** (#718;
 *    browser QA round 1). In the same fresh profile, the card handed over by
 *    the owl's own press (`LibraryOwl.talk`, what her chip runs) and her
 *    things opened with their key (`I`, the backpack's key before the
 *    Cute-o-dex replaced it): the card's space is there, found, named, and
 *    its name drawn at full opacity — never the shelf's half-faded "not found
 *    yet". CONTROL: the same space given `data-found='false'` by hand reads
 *    as faded, so the instrument can see the fault it is looking for.
 *
 * 12. **Something she already has shows nothing** (Jim, 25 Dec 2026). The same
 *    ice cream collected once brings up its card; collected three more times it
 *    brings up none, and nothing but the heading and the name plates is
 *    painted on its shelf (no "x2").
 * 13. **Something she has not found comes up grey, with its hint** (Jim, 25 Dec
 *    2026). A real click on an unfound space, and each use key, brings the
 *    thing up greyed out: every pixel read back off the reveal's canvas is near
 *    grey, its name still "???", its own hint over it
 *    at the TEXT RULE's size and on the screen, and nothing to use; a press
 *    puts it back. CONTROL: a found thing up front reads as coloured to the
 *    same instrument, and shows no hint. Then every unfound space in turn:
 *    each shows its own hint and links no shader program (they are compiled as
 *    the book opens).
 *
 * It does **not** judge whether the pictures look right — a model can cover
 * the picture and still be the wrong model, badly framed. That is visual QA,
 * on the screenshots this writes (`CHECK_BOOK_READER_SHOTS`, default
 * `/tmp/check-book-reader`), and it says so on every run.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { BOOKS, BOOK_PAGE_COUNTS, CHAPTER_BOOKS, PICTURE_MODELS, bookCollectionId, type LibraryBook } from '../src/world/library/books.ts';
import { LONG_BOOKS } from '../src/world/library/longBooks/index.ts';
import {
  CHAPTER_MIN_PICTURE_SCALE,
  PAGE_CANVAS_HEIGHT,
  PAGE_CANVAS_WIDTH,
  PAGE_FRAME_INSET,
  PAGE_FRAME_STROKE,
  PAGE_MARGIN_BOTTOM,
  PAGE_MARGIN_TOP,
  PAGE_MARGIN_X,
} from '../src/world/library/reader/pageGeometry.ts';
import { READER_WORDS } from '../src/world/library/reader/readerWords.ts';
import { PALETTE } from '../src/core/palette.ts';
import { shopItem } from '../src/world/building/shops/catalogue.ts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';
import { SHELF_BOOKS, shelfBookZoneId } from '../src/world/library/shelfBooks.ts';
import { LIBRARY_ORIGIN_X, LIBRARY_ORIGIN_Z } from '../src/world/library/layout.ts';
import { PRIMARY_ACTION } from '../src/world/interact.ts';

const BASE = (process.env.CHECK_BOOK_READER_URL ?? process.env.CHECK_DEEP_LINKS_URL ?? 'http://127.0.0.1:5173').replace(
  /\/$/,
  '',
);
const SEED = Number(process.env.CHECK_BOOK_READER_SEED ?? CANONICAL_PARK_SEED);
const SHOTS = process.env.CHECK_BOOK_READER_SHOTS ?? '/tmp/check-book-reader';
/** Far past the slowest boot measured; this check is about the reader, not the machine's speed. */
const BOOT_TIMEOUT_MS = 240_000;
/** Painting a whole book is a render and a readback a face, one face a frame. */
const PAINT_TIMEOUT_MS = 120_000;
/** A turn is `TURN_SECONDS` of game time; a slow headless frame rate stretches that. */
const TURN_TIMEOUT_MS = 60_000;
/** Below this fraction of its pixels covered, a picture drew no model. */
const MIN_COVERAGE = 0.02;
/**
 * How near the asked-for spot `/library?at=` must stand her (section 9): the
 * link carries centimetres and a book's stand is clear floor (a keep-out), so
 * she lands on it — this is the URL's rounding and float slack, not leeway.
 */
const SHELF_STAND_TOLERANCE = 0.1;

/**
 * The book the deep link opens, the one read to the end, and the one that
 * completes the dex. `LAST` is the last **picture** book: section 8 reads it
 * to complete the dex *and* the picture books, so both celebrations wait for
 * it. A chapter book on the end of `BOOKS` would leave every picture book
 * among the entries the section files first, and the library's celebration
 * would be showing before any book opened.
 */
const FIRST = BOOKS[0]?.id ?? '';
const READ_THROUGH = BOOKS[3]?.id ?? FIRST;
const LAST = BOOKS.filter((book) => book.kind === 'picture').at(-1)?.id ?? FIRST;
const FIRST_BOOK = BOOKS.find((book) => book.id === FIRST);
if (!FIRST_BOOK) throw new Error('check:book-reader: the library has no books at all');

/**
 * **The paused park under the book is drawn only until the first screenshot**
 * (`CHECK_BOOK_READER_PARK=shown` keeps it drawn throughout). No assertion
 * here reads the composed frame — every one asks the reader's state, the DOM,
 * a projection through the reader's own camera or a picture's own render
 * target — but the park is most of every frame's cost: on a software renderer
 * it is the difference between this check fitting a CI shard and not.
 * Measured (14 Oct, the Library PR, run 38580957653): on the hosted runner the
 * check was killed by its shard's watchdog after 19 min, still in section 6;
 * locally under SwiftShader it took 380 s with the park drawn and 70 s
 * without, every assertion the same. The first screenshot (`<id>-open.png`) is
 * taken with the park drawn, so the composition is still on record for QA.
 */
const PARK_SHOWN = process.env.CHECK_BOOK_READER_PARK === 'shown';

/**
 * Which half to run, for two CI shards: `books` (1 to 9), `shelf` (10 to 13),
 * or both. Whole, it took 24 minutes on one runner and ran out of 46 on
 * another half as fast (27 Dec 2026).
 */
const PART = process.env.CHECK_BOOK_READER_PART ?? '';
if (!['', 'books', 'shelf'].includes(PART)) throw new Error(`CHECK_BOOK_READER_PART=${PART}: 'books' or 'shelf'`);

const VIEWPORTS = [
  { name: 'laptop', width: 1280, height: 800 },
  { name: 'phone-landscape', width: 812, height: 375 },
  { name: 'phone-portrait', width: 375, height: 667 },
] as const;

const fouls: string[] = [];
const said: string[] = [];
function assert(ok: boolean, what: string, detail: string): void {
  said.push(`  ${ok ? 'ok  ' : 'FAIL'} ${what} — ${detail}`);
  if (!ok) fouls.push(`${what}: ${detail}`);
}

interface FaceMeasure {
  readonly index: number;
  readonly kind: string;
  readonly fontPx: number;
  /** How many lines of words were painted on it. */
  readonly lines: number;
  readonly onScreenPx: number;
  readonly coverage: number | null;
  readonly canvas: boolean;
}

/**
 * Every painted face of the open book, measured from the outside: its mesh's
 * top and bottom edges projected through the reader's camera.
 */
async function measureFaces(page: Page): Promise<{ rootPx: number; faces: FaceMeasure[] }> {
  return page.evaluate(() => {
    const r = (window as unknown as { game: any }).game.bookReader;
    const camera = r.camera;
    const V = camera.position.constructor;
    const rootPx = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    const screenHeight = (mesh: any): number => {
      mesh.updateMatrixWorld(true);
      const position = mesh.geometry.getAttribute('position');
      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < position.count; i += 1) {
        minY = Math.min(minY, position.getY(i));
        maxY = Math.max(maxY, position.getY(i));
      }
      const top = new V();
      const bottom = new V();
      let nTop = 0;
      let nBottom = 0;
      const v = new V();
      for (let i = 0; i < position.count; i += 1) {
        const y = position.getY(i);
        v.set(position.getX(i), y, position.getZ(i)).applyMatrix4(mesh.matrixWorld);
        if (Math.abs(y - maxY) < 1e-6) {
          top.add(v);
          nTop += 1;
        } else if (Math.abs(y - minY) < 1e-6) {
          bottom.add(v);
          nBottom += 1;
        }
      }
      top.multiplyScalar(1 / nTop).project(camera);
      bottom.multiplyScalar(1 / nBottom).project(camera);
      const view = (document.getElementById('game-canvas') as HTMLCanvasElement).getBoundingClientRect();
      return (Math.abs(top.y - bottom.y) / 2) * view.height; // flat-ok: normalised device coordinates on screen, not metres
    };
    const faces = (r.facesPainted() as any[]).map((painted, index) => {
      if (!painted) return { index, kind: 'unpainted', fontPx: 0, lines: 0, onScreenPx: 0, coverage: null, canvas: false };
      const mesh = r.faceMesh(index);
      const image = painted.texture.image as HTMLCanvasElement | undefined;
      const onScreenPx = mesh ? (painted.fontPx * screenHeight(mesh)) / painted.canvasHeight : 0;
      return {
        index,
        kind: painted.face.kind as string,
        fontPx: painted.fontPx as number,
        lines: (painted.lines as readonly string[]).length,
        onScreenPx,
        coverage: painted.coverage as number | null,
        canvas: !!image && image.width > 0 && image.height > 0,
      };
    });
    return { rootPx, faces };
  });
}

/** The two visible pages' projected rectangles, the page buttons' and the close button's. */
interface ScreenRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

function overlap(a: ScreenRect, b: ScreenRect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function covers(outer: ScreenRect, inner: ScreenRect): boolean {
  return outer.left <= inner.left + 1 && outer.top <= inner.top + 1 && outer.right >= inner.right - 1 && outer.bottom >= inner.bottom - 1;
}

function rectText(rect: ScreenRect): string {
  return `[${rect.left.toFixed(0)},${rect.top.toFixed(0)}–${rect.right.toFixed(0)},${rect.bottom.toFixed(0)}]`;
}

async function measureLayout(page: Page): Promise<{
  pages: ScreenRect[];
  framing: 'spread' | 'page';
  framed: ScreenRect | null;
  prev: DOMRect;
  next: DOMRect;
  close: DOMRect;
}> {
  return page.evaluate(() => {
    const r = (window as unknown as { game: any }).game.bookReader;
    const camera = r.camera;
    const V = camera.position.constructor;
    const rectOf = (mesh: any) => {
      mesh.updateMatrixWorld(true);
      const position = mesh.geometry.getAttribute('position');
      let left = Infinity;
      let top = Infinity;
      let right = -Infinity;
      let bottom = -Infinity;
      const v = new V();
      const view = (document.getElementById('game-canvas') as HTMLCanvasElement).getBoundingClientRect();
      for (let i = 0; i < position.count; i += 1) {
        v.set(position.getX(i), position.getY(i), position.getZ(i)).applyMatrix4(mesh.matrixWorld).project(camera);
        const x = view.left + ((v.x + 1) / 2) * view.width;
        const y = view.top + ((1 - v.y) / 2) * view.height;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      return { left, top, right, bottom };
    };
    const { left, right } = r.visibleFaces();
    const pages = [r.faceMesh(left), r.faceMesh(right)].map(rectOf);
    const framedFace = r.framedFace() as number | null;
    const framed = framedFace === null ? null : rectOf(r.faceMesh(framedFace));
    const box = (selector: string) => (document.querySelector(selector) as HTMLElement).getBoundingClientRect().toJSON();
    return {
      pages,
      framing: r.framing as 'spread' | 'page',
      framed,
      prev: box('.book-turn--prev'),
      next: box('.book-turn--next'),
      close: box('.book-close'),
    };
  });
}

async function framedState(page: Page): Promise<{ framing: string; face: number | null; spread: number }> {
  return page.evaluate(() => {
    const r = (window as unknown as { game: any }).game.bookReader;
    return { framing: r.framing as string, face: r.framedFace() as number | null, spread: r.spread as number };
  });
}

async function readerState(page: Page): Promise<{ open: boolean; bookId: string | null; spread: number; spreads: number; turning: boolean }> {
  return page.evaluate(() => {
    const r = (window as unknown as { game: any }).game.bookReader;
    return { open: r.isOpen, bookId: r.bookId, spread: r.spread, spreads: r.spreadCount, turning: r.turning };
  });
}

/** The celebrations showing now, by their accessible names. */
/**
 * **Whatever she just collected, sent home.** Every collect opens the
 * Cute-o-dex with the new thing big over it, and it stays there until a press
 * (Jim, 16 Dec 2026; `ui/DexReveal.ts`) — a book read to the end is one. Each
 * is pressed away the way a child would, a click anywhere on it, and its
 * name is kept, in order, so a section can say which one it expected. Done
 * when nothing has been waiting for `settleMs`; gives up after `limitMs`.
 */
async function sendRevealsHome(page: Page, settleMs = 1500, limitMs = 60_000): Promise<string[]> {
  const shown: string[] = [];
  const deadline = Date.now() + limitMs;
  let quietSince = Date.now();
  while (Date.now() - quietSince < settleMs && Date.now() < deadline) {
    const state = await page.evaluate(() => {
      const dex = (window as unknown as { game: any }).game.cuteODex;
      return {
        phase: document.querySelector<HTMLElement>('.dex-reveal')?.dataset.phase ?? 'missing',
        name: document.querySelector('.dex-reveal-name')?.textContent ?? '',
        waiting: (dex.reveals?.length ?? 0) > 0,
      };
    });
    if (state.phase === 'big') {
      shown.push(state.name);
      // `DexReveal`'s ARM_SECONDS: a press sooner than this is ignored.
      await page.waitForTimeout(700);
      await page.click('.dex-reveal');
      await page.waitForFunction(() => document.querySelector<HTMLElement>('.dex-reveal')?.dataset.phase === 'off', undefined, {
        timeout: 20_000,
      });
      quietSince = Date.now();
      continue;
    }
    if (state.phase === 'fly' || state.waiting) quietSince = Date.now();
    await page.waitForTimeout(100);
  }
  return shown;
}

/** What section 13 reads of the thing up front. */
interface UpFront {
  readonly phase: string;
  readonly name: string;
  readonly hint: string | null;
  readonly usable: boolean;
  readonly onScreen: boolean;
  readonly fontPx: number;
  readonly rootPx: number;
  /** How many solid pixels it drew, and the share of them with any real colour. */
  readonly drawn: number;
  readonly coloured: number;
}

async function openPrizes(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('.dexprize[data-open="true"]')].map((prize) => prize.getAttribute('aria-label') ?? '?'),
  );
}

/** What on the glass covers a good part of a page and paints something, and what shows on the book itself. */
async function overTheBook(page: Page): Promise<{ flat: string[]; lifted: string[]; ringed: string[] }> {
  const { pages, framed } = await measureLayout(page);
  return page.evaluate((onShow) => {
    const seen = (colour: string): boolean => colour !== 'transparent' && !/^rgba\(.*, 0\)$/.test(colour);
    const paints = (style: CSSStyleDeclaration): boolean =>
      seen(style.backgroundColor) ||
      style.backgroundImage !== 'none' ||
      style.boxShadow !== 'none' ||
      (style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) > 0) ||
      ['Top', 'Right', 'Bottom', 'Left'].some((side) => {
        const own = style as unknown as Record<string, string>;
        return own[`border${side}Style`] !== 'none' && Number.parseFloat(own[`border${side}Width`]!) > 0 && seen(own[`border${side}Color`]!);
      });
    const flat: string[] = [];
    for (const element of document.body.querySelectorAll('*')) {
      if (element.tagName === 'CANVAS') continue;
      // The tap flash fades in and out by its opacity: one that is playing counts.
      const flash = element.matches('.lgp-burst[data-play="true"]');
      if (!flash && !element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const box = element.getBoundingClientRect();
      const covered = onShow.some((face) => {
        const across = Math.min(box.right, face.right) - Math.max(box.left, face.left);
        const down = Math.min(box.bottom, face.bottom) - Math.max(box.top, face.top);
        return across > 0 && down > 0 && across * down > 0.3 * (face.right - face.left) * (face.bottom - face.top);
      });
      if (!covered) continue;
      for (const part of [null, '::before', '::after']) {
        const style = getComputedStyle(element, part);
        if (part && (style.content === 'none' || style.content === 'normal' || style.display === 'none')) continue;
        if (paints(style)) flat.push(`.${element.className}${part ?? ''}`);
      }
    }
    const r = (window as unknown as { game: any }).game.bookReader;
    const { left, right } = r.visibleFaces();
    const lifted = [['left', left], ['right', right]].flatMap(([side, face]) => {
      const position = r.faceMesh(face).geometry.getAttribute('position');
      // The last vertex of a leaf is its free bottom corner, the first its top by the spine.
      return position.getZ(position.count - 1) - position.getZ(0) > 0.01 ? [side as string] : [];
    });
    const ringed = [...document.querySelectorAll('.book-turn-arrow')].flatMap((arrow) =>
      getComputedStyle(arrow, '::after').content === 'none' ? [] : [arrow.parentElement!.className],
    );
    return { flat, lifted, ringed };
  }, framed ? [framed] : pages);
}

async function waitPainted(page: Page): Promise<void> {
  try {
    // **The reader's code first, on the boot's budget.** The reader is a lazy
    // chunk (#749), fetched when the first book opens, so on the dev server its
    // first open also compiles its module graph — up to 24 s measured on a cold
    // SwiftShader server — which used to be paid inside the boot wait. Counting
    // that against the painting budget made the paint check depend on how fast
    // the runner compiles. Once loaded, this returns at once.
    await page.waitForFunction(() => (window as unknown as { game: any }).game.bookReader.loaded === true, undefined, {
      timeout: BOOT_TIMEOUT_MS,
    });
    await page.waitForFunction(
      () => {
        const faces = (window as unknown as { game: any }).game.bookReader.facesPainted() as unknown[];
        return faces.length > 0 && faces.every((face) => face !== null);
      },
      undefined,
      { timeout: PAINT_TIMEOUT_MS },
    );
  } catch (error) {
    // Say which of the reader's stages it never got past (`LazyBookReader`).
    const state = await page
      .evaluate(() => {
        const r = (window as unknown as { game: any }).game.bookReader;
        const faces = r.facesPainted() as unknown[];
        return `open=${r.isOpen} loaded=${r.loaded} book=${r.bookId} faces painted ${faces.filter((f) => f !== null).length}/${faces.length}`;
      })
      .catch((reason: unknown) => `state unreadable: ${String(reason).slice(0, 120)}`);
    throw new Error(`the open book never finished painting within ${PAINT_TIMEOUT_MS} ms — ${state}`, { cause: error });
  }
}

/**
 * **Until the boot's cover is up there is nothing to press.** A boot straight
 * into a place holds its first frames, and the whole HUD with them, until what
 * they draw is warm (`main.ts`'s `holdFirstFrames`, up to
 * `PARK_WARM_HOLD_CAP_MS`): the book is open and painted under it, but neither
 * it nor its buttons are on the screen yet. So on the boot's budget, like the boot.
 */
async function waitOnScreen(page: Page, selector: string): Promise<void> {
  await page.waitForFunction(
    (what) => document.querySelector(what)?.checkVisibility({ visibilityProperty: true }) === true,
    selector,
    { timeout: BOOT_TIMEOUT_MS },
  );
}

async function waitTurned(page: Page): Promise<void> {
  await page.waitForFunction(() => !(window as unknown as { game: any }).game.bookReader.turning, undefined, {
    timeout: TURN_TIMEOUT_MS,
  });
}

/**
 * **`count` of the game's own frames, whatever they cost.** An input — a key,
 * a virtual button, a click — is taken by the game's next frame, and a page
 * turn it starts shows on `bookReader.turning` from then on. A wait in
 * milliseconds is a guess at the frame rate: on a software renderer a frame
 * outlasts it, and the check then reads the reader before the turn has begun.
 * Measured (14 Oct, the Library PR): under SwiftShader with the park drawn,
 * seven assertions went red, every one a page read before its turn started
 * ("spread 2 → 2") or after a late one landed ("a swipe … spread 2 → 0").
 * Two animation frames after an input, the game has run a whole frame since.
 */
async function nextFrames(page: Page, count = 2): Promise<void> {
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        const step = (left: number): void => {
          if (left <= 0) resolve();
          else requestAnimationFrame(() => step(left - 1));
        };
        step(n);
      }),
    count,
  );
}

/**
 * After an input: let the game take it and finish any turn it started — then
 * look again a frame later, so a second turn that starts late (a swipe's
 * closing click, a key read twice) is still caught as a second turn.
 */
async function settleTurn(page: Page): Promise<void> {
  await page.waitForTimeout(150);
  await nextFrames(page);
  await waitTurned(page);
  await nextFrames(page);
  await waitTurned(page);
}

async function turnAndWait(page: Page, button: 'next' | 'prev'): Promise<void> {
  await page.click(`.book-turn--${button}`);
  await settleTurn(page);
}

/** A page button's box and its round arrow's, as the browser laid them out. */
async function arrowBoxes(page: Page, which: 'next' | 'prev'): Promise<{ button: DOMRect; arrow: DOMRect; shown: boolean }> {
  return page.evaluate((w) => {
    const button = document.querySelector(`.book-turn--${w}`) as HTMLButtonElement;
    const arrow = button.querySelector('.book-turn-arrow') as HTMLElement;
    return {
      button: button.getBoundingClientRect().toJSON(),
      arrow: arrow.getBoundingClientRect().toJSON(),
      shown: button.dataset.show === 'true' && !button.disabled,
    };
  }, which);
}

/**
 * Taps the half of a page's round arrow that hangs **outside** its button —
 * the half off the paper, the half a child aims at — and returns the spread
 * before and after. A mouse click, not a touch tap: Chromium's touch
 * adjustment snaps a tap near an edge onto the nearest button, which would
 * make this green against an arrow that takes no taps at all.
 */
async function tapArrowOuterHalf(page: Page, which: 'next' | 'prev'): Promise<{ before: number; after: number; outside: boolean; at: string }> {
  const { button, arrow } = await arrowBoxes(page, which);
  const x = which === 'next' ? (button.right + arrow.right) / 2 : (arrow.left + button.left) / 2;
  const y = arrow.top + arrow.height / 2;
  const outside = which === 'next' ? x > button.right : x < button.left;
  const before = (await readerState(page)).spread;
  await page.mouse.click(x, y);
  await settleTurn(page);
  const after = (await readerState(page)).spread;
  return { before, after, outside, at: `(${x.toFixed(0)}, ${y.toFixed(0)}); button [${button.left.toFixed(0)}–${button.right.toFixed(0)}], arrow [${arrow.left.toFixed(0)}–${arrow.right.toFixed(0)}]` };
}

/**
 * Every worded face's on-screen text size against the floor. A face with words
 * must report a size and lines, and a blank one must report none — so a
 * regression that stops reporting sizes is a failure here, never a face
 * quietly skipped — and something must have been measured at all.
 */
function textFloor(where: string, measured: { rootPx: number; faces: FaceMeasure[] }): number {
  let smallest = Infinity;
  let counted = 0;
  for (const face of measured.faces) {
    const worded = face.kind !== 'blank';
    assert(
      worded ? face.fontPx > 0 && face.lines > 0 : face.fontPx === 0 && face.lines === 0,
      `${where} face ${face.index} (${face.kind}) reports its words`,
      `${face.lines} line(s) at ${face.fontPx.toFixed(1)} canvas px — ${worded ? 'a face with words must have both' : 'a blank face must have neither'}`,
    );
    if (!worded || face.fontPx <= 0) continue;
    counted += 1;
    smallest = Math.min(smallest, face.onScreenPx);
    assert(
      face.onScreenPx >= measured.rootPx - 0.01,
      `${where} face ${face.index} (${face.kind}) text size`,
      `${face.onScreenPx.toFixed(2)} CSS px on screen against the ${measured.rootPx} px minimum (drawn at ${face.fontPx.toFixed(1)} canvas px)`,
    );
  }
  assert(
    counted > 0 && Number.isFinite(smallest),
    `${where} the text floor measured something`,
    `${counted} worded face(s) measured, the smallest ${smallest.toFixed(1)} CSS px`,
  );
  return smallest;
}


// ------------------------------------------------- words in their box (item 9)

/**
 * **A chapter book that lives here and nowhere else** — 20 to 40 words a page,
 * the brevity rule's whole range for a chapter page (`check:brevity`'s
 * `chapterPage`), with a twenty-word page, two forty-word pages (one of them
 * dialogue, quotes and all) and a page of longer words, written the way the
 * drafted chapter books are. It stands
 * in for the real chapter books until they land, and is measured alongside
 * them after. The game ships no placeholder book; `markBookRead` would file
 * nothing for this one even if it were read to its end.
 */
const FIXTURE_PAGES: readonly string[] = [
  'Biscuit packed a picnic for everybody in the park. Then the wind blew his hat away, so RiPika ran fast.',
  'Sir Hopsalot hopped to the front of the queue. “Make way for the magnificent bunny!” he announced, and everybody laughed at his very tall ears.',
  'Biscuit packed a picnic for everybody in the park. Then the wind blew his hat away, so RiPika ran after it all the way to the fountain and back again.',
  'Trilla bounced into the library to find a book of songs. It was dim and cosy and as quiet as a whisper, and everybody was reading without making a single sound.',
  'Up and up went the great wheel, all the way to space, where millions of stars twinkled. Chicken-looter was not scared one bit. He was so happy that he laid a surprise egg!',
  'Detective Biscuit examined the muddy footprints through his magnifying glass. “Whoever made these,” he announced importantly, “has remarkably enormous feet and absolutely terrible manners.” Everybody looked down at his feet.',
  'Biscuit packed a picnic for everybody in the park. Then the wind blew his hat away, so RiPika ran after it all the way to the fountain and back again. RiPika laughed until her ears flapped like two big flags.',
  'Sir Hopsalot folded his magnificent ears and bent down low. WHOOSH! Under the bar they went, side by side, and over the finish line in a shower of confetti. “You are magnificent,” said Sir Hopsalot. “So are you!” said RiPika.',
];

/** Far over a chapter page's forty words: a page that cannot fit any screen this reader draws, at the floor. */
const OVERLONG_PAGE = Array.from(
  { length: 8 },
  (_, index) =>
    `On the ${['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'][index]} morning Biscuit packed another enormous picnic, and the wind blew everything away across the park again.`,
).join(' ');

const FIXTURE_PICTURES: readonly LibraryBook['pages'][number]['picture'][] = [
  { cast: [{ model: 'biscuit', mood: 'happy', pose: 'wave' }], sky: 'skyDayBottom', ground: 'grassLight', decor: ['clouds'] },
  { cast: [{ model: 'bunny', mood: 'happy', at: [-0.7, 0, 0], turn: 20 }, { model: 'ripika', at: [0.8, 0, 0], turn: -20 }], sky: 'skyDayBottom', ground: 'pathSand' },
  { cast: [{ model: 'ripika', mood: 'surprised', pose: 'armsUp' }], sky: 'skyDayBottom', ground: 'grassLight', decor: ['speed'] },
  { cast: [{ model: 'trilla', mood: 'happy' }, { model: 'book', colour: 'markerSky', at: [0.7, 0, 0.3] }], sky: 'buildingFloor', ground: 'woodLight' },
  { cast: [{ model: 'star', colour: 'flowerYellow', size: 2 }], sky: 'skyNightBottom', night: true, decor: ['stars'] },
  { cast: [{ model: 'biscuit', mood: 'surprised' }], sky: 'skyDayBottom', ground: 'pathSand', decor: ['sparkles'] },
  { cast: [{ model: 'kid', mood: 'happy', pose: 'armsUp' }, { model: 'ripika', mood: 'happy', at: [1.1, 0, 0.2] }], sky: 'skyDayBottom', ground: 'grassLight', decor: ['hearts'] },
  { cast: [{ model: 'kid', mood: 'blink', at: [-0.6, 0, 0], turn: 20 }, { model: 'biscuit', at: [0.8, 0, 0.2], turn: -20 }], sky: 'skySunsetBottom', ground: 'grassLight' },
];

function fixtureChapterBook(id: string, title: string, texts: readonly string[]): LibraryBook {
  return {
    id,
    kind: 'chapter',
    title,
    cover: 'markerSky',
    titlePicture: { cast: [{ model: 'biscuit', mood: 'happy' }], sky: 'skyDayBottom', ground: 'grassLight' },
    pages: texts.map((text, index) => ({ text, picture: FIXTURE_PICTURES[index % FIXTURE_PICTURES.length]! })),
  };
}

/**
 * `CHECK_BOOK_READER_CHAPTER=overlong` — the check's own mutation: the fixture
 * chapter book carries the over-long page as its last, so it is measured as a
 * page that must fit. This run must go red (the item 9 reds in
 * HANDOFF-library-books2.md were proved this way).
 */
const CHAPTER_MUTATION = process.env.CHECK_BOOK_READER_CHAPTER ?? '';
if (CHAPTER_MUTATION !== '' && CHAPTER_MUTATION !== 'overlong') {
  throw new Error(`CHECK_BOOK_READER_CHAPTER=${CHAPTER_MUTATION}: the only mutation is 'overlong'`);
}
const CHAPTER_FIXTURE = fixtureChapterBook(
  'checkChapterFixture',
  'A Check Fixture',
  CHAPTER_MUTATION === 'overlong' ? [...FIXTURE_PAGES, OVERLONG_PAGE] : FIXTURE_PAGES,
);
const OVERLONG_FIXTURE = fixtureChapterBook('checkOverlongFixture', 'An Over-long Fixture', [OVERLONG_PAGE]);

/** Words as a reader counts them. */
function wordCount(text: string): number {
  return text.split(/\s+/).filter((word) => word.length > 0).length;
}

interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** One worded face of the open book, measured from outside its painter. */
interface WordsMeasure {
  readonly index: number;
  readonly kind: string;
  readonly page: number;
  readonly fontPx: number;
  readonly lines: string[];
  readonly font: string | null;
  readonly lineHeight: number;
  readonly area: Rect | null;
  readonly block: Rect | null;
  readonly pictureBox: Rect | null;
  readonly pictureScale: number | null;
  /** Every line, re-measured here in the face's own font. */
  readonly widths: number[];
  /** Ink-coloured pixels found in the page's margins, painted: below the words, and either side. */
  readonly ink: { readonly bottom: number; readonly left: number; readonly right: number; readonly first: string | null };
}

/**
 * Where ink may not be: the bands between the page's printable area and its
 * cover-coloured frame — below the words and beside them. A line of words that
 * runs past its box runs into one of these, whatever the painter believes it
 * did, so the pixels are asked directly.
 */
const INK_BANDS = (() => {
  const frameInner = PAGE_FRAME_INSET + PAGE_FRAME_STROKE / 2 + 2;
  return {
    bottom: { top: PAGE_CANVAS_HEIGHT - PAGE_MARGIN_BOTTOM + 4, bottom: PAGE_CANVAS_HEIGHT - frameInner },
    left: { left: frameInner, right: PAGE_MARGIN_X - 6 },
    right: { left: PAGE_CANVAS_WIDTH - PAGE_MARGIN_X + 6, right: PAGE_CANVAS_WIDTH - frameInner },
    rows: { top: PAGE_MARGIN_TOP, bottom: PAGE_CANVAS_HEIGHT - PAGE_MARGIN_BOTTOM },
  };
})();
const INK_RGB = [(PALETTE.ink >> 16) & 0xff, (PALETTE.ink >> 8) & 0xff, PALETTE.ink & 0xff] as const;

async function measureWords(page: Page): Promise<WordsMeasure[]> {
  return page.evaluate(
    ({ bands, ink }) => {
      const r = (window as unknown as { game: any }).game.bookReader;
      const scratch = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
      const out: unknown[] = [];
      (r.facesPainted() as any[]).forEach((painted, index) => {
        if (!painted || painted.fontPx <= 0) return;
        const words = painted.words as { font: string; lineHeight: number; area: Rect; block: Rect } | null;
        const lines = [...(painted.lines as readonly string[])];
        let widths: number[] = [];
        if (words) {
          scratch.font = words.font;
          widths = lines.map((line) => scratch.measureText(line).width);
        }
        const canvas = painted.texture.image as HTMLCanvasElement;
        const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
        const count = { bottom: 0, left: 0, right: 0, first: null as string | null };
        const isInk = (x: number, y: number): boolean => {
          const at = (Math.floor(y) * canvas.width + Math.floor(x)) * 4;
          const dr = (pixels[at] ?? 0) - ink[0];
          const dg = (pixels[at + 1] ?? 0) - ink[1];
          const db = (pixels[at + 2] ?? 0) - ink[2];
          return dr * dr + dg * dg + db * db <= 70 * 70;
        };
        for (let y = bands.bottom.top; y < bands.bottom.bottom; y += 1) {
          for (let x = bands.left.left; x < bands.right.right; x += 1) {
            if (isInk(x, y)) {
              count.bottom += 1;
              count.first ??= `(${x}, ${y}) below the words`;
            }
          }
        }
        for (let y = bands.rows.top; y < bands.rows.bottom; y += 1) {
          for (const [side, band] of [
            ['left', bands.left],
            ['right', bands.right],
          ] as const) {
            for (let x = band.left; x < band.right; x += 1) {
              if (isInk(x, y)) {
                count[side] += 1;
                count.first ??= `(${x}, ${y}) in the ${side} margin`;
              }
            }
          }
        }
        out.push({
          index,
          kind: painted.face.kind as string,
          page: painted.face.page as number,
          fontPx: painted.fontPx as number,
          lines,
          font: words?.font ?? null,
          lineHeight: words?.lineHeight ?? 0,
          area: words?.area ?? null,
          block: words?.block ?? null,
          pictureBox: painted.pictureBox ?? null,
          pictureScale: painted.pictureScale ?? null,
          widths,
          ink: count,
        });
      });
      return out as WordsMeasure[];
    },
    { bands: INK_BANDS, ink: INK_RGB },
  );
}

/** The words a face should carry: the title, a page's text, or "The End". */
function expectedWords(book: LibraryBook, face: WordsMeasure): string | null {
  if (face.kind === 'title') return book.title;
  if (face.kind === 'story') return book.pages[face.page]?.text ?? null;
  if (face.kind === 'end') return READER_WORDS.theEnd;
  return null;
}

/**
 * Item 9's clauses for every worded face of the open book: nothing cut off,
 * every line within its box, the block inside its box and clear of the
 * picture, no ink in the margins — and, for a chapter page, a picture kept at
 * least `MIN_PICTURE_SCALE` of its size. Returns the faces measured, and the
 * smallest picture scale among its story pages.
 */
function wordsInTheirBox(where: string, book: LibraryBook, faces: readonly WordsMeasure[]): { measured: number; smallestPicture: number } {
  let measured = 0;
  let smallestPicture = Infinity;
  for (const face of faces) {
    const label = `${where} ${book.id} face ${face.index} (${face.kind}${face.kind === 'story' ? ` page ${face.page + 1}` : ''})`;
    const meant = expectedWords(book, face);
    const painted = face.lines.join(' ');
    assert(
      meant !== null && painted.split(/\s+/).join(' ') === meant.split(/\s+/).join(' '),
      `${label} carries every word`,
      meant === null ? `a ${face.kind} face with words on it` : `${wordCount(painted)} of ${wordCount(meant)} words painted, in ${face.lines.length} line(s)`,
    );
    if (!face.area || !face.block || face.font === null) {
      assert(false, `${label} reports where its words went`, 'no words record from the painter');
      continue;
    }
    measured += 1;
    const width = face.area.right - face.area.left;
    const widest = Math.max(...face.widths);
    assert(widest <= width + 0.5, `${label} every line fits across its box`, `widest line ${widest.toFixed(1)} of ${width.toFixed(1)} canvas px (re-measured in ${face.font})`);
    const block = face.block;
    const area = face.area;
    const inside = block.top >= area.top - 0.5 && block.bottom <= area.bottom + 0.5 && block.left >= area.left - 0.5 && block.right <= area.right + 0.5;
    assert(
      inside && Math.abs(block.bottom - block.top - face.lines.length * face.lineHeight) < 0.5,
      `${label} the words stay inside their box`,
      `block ${rectText(block)} in box ${rectText(area)}, ${face.lines.length} line(s) of ${face.lineHeight.toFixed(1)} px`,
    );
    if (face.pictureBox) {
      // Above the words on a page, below them on a title page: either way, never across them.
      const picture = face.pictureBox;
      assert(
        picture.bottom <= block.top + 0.5 || picture.top >= block.bottom - 0.5,
        `${label} the words are clear of the picture`,
        `picture ${rectText(picture)}, words ${rectText(block)}`,
      );
    }
    const inkTotal = face.ink.bottom + face.ink.left + face.ink.right;
    assert(inkTotal === 0, `${label} no ink in the margins`, inkTotal === 0 ? 'none' : `${inkTotal} ink pixel(s), the first at ${face.ink.first}`);
    if (face.kind === 'story' && face.pictureScale !== null) {
      smallestPicture = Math.min(smallestPicture, face.pictureScale);
      if (book.kind === 'chapter') {
        assert(
          face.pictureScale >= CHAPTER_MIN_PICTURE_SCALE - 1e-9,
          `${label} keeps a picture`,
          `drawn at ${(face.pictureScale * 100).toFixed(0)}% of full size (at least ${(CHAPTER_MIN_PICTURE_SCALE * 100).toFixed(0)}%), words at ${face.fontPx} canvas px`,
        );
      }
    }
  }
  return { measured, smallestPicture };
}

/** Whether the reader's "turn your phone upright" card is up, and what it says. */
async function uprightCard(page: Page): Promise<{ fits: boolean; shown: boolean; words: string; onScreen: boolean; turnable: boolean }> {
  return page.evaluate(() => {
    const r = (window as unknown as { game: any }).game.bookReader;
    const card = document.querySelector('.book-upright') as HTMLElement | null;
    const rect = card?.getBoundingClientRect();
    const next = document.querySelector('.book-turn--next') as HTMLButtonElement | null;
    const prev = document.querySelector('.book-turn--prev') as HTMLButtonElement | null;
    return {
      fits: r.pagesFit as boolean,
      shown: !!card && getComputedStyle(card).display !== 'none',
      words: (card?.querySelector('.book-upright-words') as HTMLElement | null)?.textContent ?? '',
      onScreen: !!rect && rect.width > 0 && rect.left >= -1 && rect.top >= -1 && rect.right <= window.innerWidth + 1 && rect.bottom <= window.innerHeight + 1,
      turnable: !!next && !!prev && (!next.disabled || !prev.disabled),
    };
  });
}


/**
 * **The picture models' sheet** — a book that lives here, one page per few of
 * the models the chapter books brought (`books.ts`'s `PICTURE_MODELS`: the
 * park's additions and the Artist's story-props kit), posed the ways their
 * pages ask for: the mini's grab, Grandpa Tock asleep, stretched and tucked
 * in, the owl's shush, a jet pack on the reader and on Trilla, Nimbus grey
 * and white, a nibbled flower, the lit wheel with its star back; and the two
 * decor the chapter books add, confetti and rain. Item 9b opens it and holds
 * every picture to having drawn its models, and asserts every model in the
 * list is on it (or on a real book's page), so a model no book uses yet is
 * still drawn on every run; its screenshots are the book engineers' sheet to
 * compose from. Nothing on it is a primitive: a page may name only a model.
 */
const SHEET_PAGES: readonly LibraryBook['pages'][number][] = [
  {
    text: 'A mini grabs a star by the pink wall.',
    picture: {
      cast: [
        { model: 'pinkWall', at: [0, 0, -1] },
        { model: 'lollipopTree', at: [-2.2, 0, -1.4] },
        { model: 'mini', mood: 'surprised', grab: 1, at: [-0.4, 0, 0.2] },
        { model: 'star', colour: 'flowerYellow', size: 1.2, at: [0.7, 0, 0.3] },
      ],
      sky: 'skyDayBottom',
      ground: 'grassLight',
    },
  },
  {
    text: 'Grandpa Tock sleeps, and wakes, and hides.',
    picture: {
      cast: [
        { model: 'tortoise', mood: 'blink', at: [-1.4, 0, 0] },
        { model: 'tortoise', mood: 'happy', pose: 'stretch', at: [0, 0, 0.2] },
        { model: 'tortoise', pose: 'tuck', at: [1.4, 0, 0] },
        { model: 'giantFootprint', at: [-0.7, 0, 1.1] },
        { model: 'giantFootprint', at: [0.7, 0, 1.3], turn: 25 },
        { model: 'petal', at: [0.1, 0, 1.6] },
      ],
      sky: 'skyDayBottom',
      ground: 'grassLight',
    },
  },
  {
    text: 'The owl says shush to Mrs Crumpet.',
    picture: {
      cast: [
        { model: 'bookcase', at: [0.4, 0, -1.6] },
        { model: 'libraryDesk', at: [-1.9, 0, -0.6], turn: 30 },
        { model: 'readingLamp', at: [2.6, 0, -0.4] },
        { model: 'owl', mood: 'surprised', at: [-0.6, 0, -0.2], turn: 25 },
        { model: 'book', colour: 'markerMint', size: 3, at: [0.8, 0, 0] },
        { model: 'kitten', mood: 'blink', at: [0.8, 0.3, 0] },
        { model: 'openBook', colour: 'markerSky', at: [1.9, 0, 0.6], turn: -20 },
        { model: 'loosePage', at: [2.3, 0.4, 0.9], turn: 40 },
      ],
      sky: 'buildingFloor',
      ground: 'woodLight',
    },
  },
  {
    text: 'Pink, blue and rainbow candy floss!',
    picture: {
      cast: [
        { model: 'candyFloss', variant: 'pink', at: [-0.5, 0, 0], size: 2 },
        { model: 'candyFloss', variant: 'blue', at: [0, 0, 0.1], size: 2 },
        { model: 'candyFloss', variant: 'rainbow', at: [0.5, 0, 0], size: 2 },
        { model: 'flossStick', at: [1.1, 0, 0.1], size: 2, turn: 10 },
        { model: 'flossStick', at: [1.3, 0, 0.3], size: 2, turn: -15 },
        { model: 'jetpack', at: [-1.4, 0, 0.3] },
      ],
      sky: 'skyDayBottom',
      ground: 'grassLight',
    },
  },
  {
    text: 'Up you zoom with Trilla, jet packs on!',
    picture: {
      cast: [
        { model: 'fluffyCloud', at: [1.6, 1.6, -2.4] },
        { model: 'kid', mood: 'happy', pose: 'armsUp', jetpack: 'on', at: [-0.6, 0.4, 0], turn: 30 },
        { model: 'trilla', mood: 'happy', jetpack: 'on', at: [0.8, 0.6, 0], turn: 30 },
      ],
      sky: 'skySunsetBottom',
      decor: ['clouds', 'speed'],
    },
  },
  {
    text: 'A nest on the roof, a biscuit and an egg.',
    picture: {
      cast: [
        { model: 'twigNest', at: [-1.2, 0, -0.4] },
        { model: 'discoBall', at: [0.2, 0, -0.2] },
        { model: 'surpriseEgg', colour: 'blossomPink', accent: 'markerSky', size: 3, at: [1.3, 0, 0.2] },
        { model: 'biscuitTreat', at: [-0.3, 0, 0.7], turn: 20 },
        { model: 'spoon', at: [0.6, 0, 0.9], turn: 60 },
        { model: 'feather', at: [-1, 0, 1], turn: 30 },
        { model: 'feather', colour: 'flowerRed', at: [1, 0, 1.1], turn: -40 },
      ],
      sky: 'skySunsetBottom',
      ground: 'glassTint',
      decor: ['sparkles'],
    },
  },
  {
    text: 'A cloud frowns at the window in the rain.',
    picture: {
      cast: [
        { model: 'stormCloud', mood: 'frown', at: [-0.8, 1.4, -0.6] },
        { model: 'stormCloud', colour: 'blossomWhite', mood: 'happy', at: [1.8, 1.8, -1.2], size: 0.7 },
        { model: 'windowFrame', at: [0.6, 0, -0.2] },
        { model: 'battlement', at: [0, 0, -2.6] },
        { model: 'umbrellaInsideOut', at: [-1.6, 0, 0.6], turn: 15 },
        { model: 'puddle', at: [0.4, 0, 0.9] },
        { model: 'alienSaucer', size: 0.3, at: [1.4, 0, 0.6] },
      ],
      sky: 'stoneGreyLight',
      ground: 'grassLight',
      decor: ['clouds', 'rain'],
    },
  },
  {
    text: 'Detective Biscuit finds some footprints.',
    picture: {
      cast: [
        { model: 'parkBench', at: [-1.3, 0, -0.9], turn: 15 },
        { model: 'biscuit', mood: 'frown', pose: 'wave', at: [0.2, 0, -0.2] },
        { model: 'magnifyingGlass', at: [0.9, 0, 0.2], turn: -30 },
        { model: 'pancakeFootprint', at: [-0.6, 0, 0.8] },
        { model: 'pancakeFootprint', at: [0, 0, 1.1], turn: 15 },
        { model: 'pancakeFootprint', at: [0.6, 0, 0.8], turn: -10 },
        { model: 'flatStone', at: [1.6, 0, 0.9] },
        { model: 'stick', at: [1.9, 0, 0.3] },
        { model: 'flower', colour: 'blossomPink', at: [-2.1, 0, 0.2] },
        { model: 'flower', colour: 'flowerBlue', at: [-1.7, 0, 0.6], turn: 20 },
        { model: 'flower', colour: 'flowerYellow', nibbled: true, at: [-2.3, 0, 0.8] },
      ],
      sky: 'skyDayBottom',
      ground: 'pathSand',
    },
  },
  {
    text: 'RiPika has a duck, a picnic and a rainbow.',
    picture: {
      cast: [
        { model: 'rainbowArch', at: [0, 0, -2.4] },
        { model: 'queuePosts', at: [-2.2, 0, -0.8], turn: 20 },
        { model: 'ripika', mood: 'happy', pose: 'wave', at: [-0.9, 0, 0.1] },
        { model: 'rubberDuck', at: [-0.2, 0, 0.9], turn: -20 },
        { model: 'picnicBlanket', at: [1.3, 0, 0.3] },
        { model: 'sandwichTower', at: [1, 0, -0.1] },
        { model: 'sandwich', at: [1.7, 0, 0.6], turn: 40 },
        { model: 'jamTart', at: [1.2, 0, 0.8] },
        { model: 'cake', at: [2, 0, 0] },
        { model: 'sandwichHeap', at: [3.2, 0, -0.6] },
      ],
      sky: 'skyDayBottom',
      ground: 'grassLight',
      decor: ['confetti'],
    },
  },
  {
    text: 'The great wheel lights up for the night.',
    picture: {
      cast: [{ model: 'storyWheel', lit: true, at: [0, 0, -2] }, { model: 'kid', mood: 'surprised', keyring: false, turn: 150, at: [0.8, 0, 1] }],
      sky: 'skyNightBottom',
      night: true,
      ground: 'grassDark',
      decor: ['stars'],
    },
  },
];
const MODEL_SHEET: LibraryBook = {
  id: 'checkModelSheet',
  kind: 'picture',
  title: 'The Model Sheet',
  cover: 'markerLilac',
  titlePicture: { cast: [{ model: 'owl', mood: 'happy' }], sky: 'buildingFloor', ground: 'woodLight' },
  pages: SHEET_PAGES,
};

/** Every colour a check fixture names must be the palette's (the check is not type-checked against it). */
function fixtureColourProblems(books: readonly LibraryBook[]): string[] {
  const problems: string[] = [];
  const known = new Set(Object.keys(PALETTE));
  const check = (where: string, key: string | undefined): void => {
    if (key !== undefined && !known.has(key)) problems.push(`${where}: '${key}' is not a PALETTE key`);
  };
  for (const book of books) {
    check(`${book.id} cover`, book.cover);
    for (const [index, picture] of [book.titlePicture, ...book.pages.map((page) => page.picture)].entries()) {
      check(`${book.id} picture ${index} sky`, picture.sky);
      check(`${book.id} picture ${index} ground`, picture.ground);
      for (const actor of picture.cast) {
        check(`${book.id} picture ${index} ${actor.model}`, actor.colour);
        check(`${book.id} picture ${index} ${actor.model} accent`, actor.accent);
      }
    }
  }
  return problems;
}

/** Opens a book (by id when it is on the shelf, else the object itself) and waits for every face to paint. */
async function openAndPaint(page: Page, book: LibraryBook): Promise<void> {
  const onShelf = BOOKS.some((candidate) => candidate.id === book.id);
  await page.evaluate(
    ({ id, data, onShelf: shelved }) => {
      const r = (window as unknown as { game: any }).game.bookReader;
      if (shelved) r.openBook(id);
      else r.openLibraryBook(data);
    },
    { id: book.id, data: book, onShelf },
  );
  await waitPainted(page);
}

// ---------------------------------------------------------------- the run

console.log(`check:book-reader — the library's picture books, in Chromium, against ${BASE} (#717)`);
mkdirSync(SHOTS, { recursive: true });

try {
  // A plain request, not a page: a page would boot the game, and the game with
  // no seed asks the dev server for a random seed's park, which it then solves
  // for minutes in the background of the run that follows.
  const response = await fetch(`${BASE}/`, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
} catch (error) {
  console.error(
    `check:book-reader: nothing is serving ${BASE}, so no book was opened at all.\n` +
      `  ${String((error as Error)?.message ?? error).split('\n')[0]}\n` +
      'Run it through the gate\'s own server (`pnpm run check:served-book-reader`), or point it at yours:\n' +
      '  CHECK_BOOK_READER_URL=http://127.0.0.1:<port> pnpm run check:book-reader',
  );
  process.exit(1);
}

const pageErrors: string[] = [];
/**
 * **What the page said and fetched, timestamped — printed when the check fails.**
 *
 * A failure here used to read "waitForFunction: Timeout 120000ms exceeded" and
 * nothing else (#752's shard 9, 12 Nov 2026), which says the book never painted
 * and not why: the reader is a lazy chunk now, fetched when the book opens, so
 * a slow or failed fetch, a timed-out load and a slow warm-up all looked the
 * same. Every console line, every failed request and every script that took
 * over a second goes in here, against the run's own clock.
 */
const pageLog: string[] = [];
const runStarted = Date.now();
const logLine = (line: string): void => {
  pageLog.push(`${((Date.now() - runStarted) / 1000).toFixed(1).padStart(6)} s  ${line}`);
};
function watchPage(target: Page): void {
  target.on('console', (message) => logLine(`console.${message.type()}: ${message.text().slice(0, 300)}`));
  target.on('requestfailed', (request) => logLine(`request failed: ${request.url()} — ${request.failure()?.errorText ?? '?'}`));
  const started = new Map<unknown, number>();
  target.on('request', (request) => {
    started.set(request, Date.now());
    if (/reader\/BookReader|BookReader-/.test(request.url())) logLine(`request: ${request.url()}`);
  });
  target.on('requestfinished', (request) => {
    const took = Date.now() - (started.get(request) ?? Date.now());
    started.delete(request);
    if (took > 1000 || /reader\/BookReader|BookReader-/.test(request.url())) logLine(`fetched in ${took} ms: ${request.url()}`);
  });
}
const browser = await launchServedBrowser(chromium, { channel: 'chromium', headless: true });
const first = VIEWPORTS[0];

/** 1 to 9: the books opened, measured and read to the end, on one page. */
async function theBooks(): Promise<void> {
  const page = await browser.newPage({ viewport: { width: first.width, height: first.height } });
  page.on('pageerror', (error) => pageErrors.push(String((error as Error)?.stack ?? error)));
  watchPage(page);
  // **`CHECK_BOOK_READER_DELAY_MS=n`: hold the reader's own module back by n ms**
  // — a cold dev server compiling the reader's graph on first open, or a slow
  // fetch, made reproducible. The instrument for the #752 flake: the reader
  // must still open and paint, however long its code takes to arrive.
  const delayReader = Number(process.env.CHECK_BOOK_READER_DELAY_MS ?? 0);
  if (delayReader > 0) {
    await page.route(/\/reader\/BookReader\.ts|\/BookReader-[^/]+\.js/, async (route) => {
      logLine(`holding ${route.request().url()} back ${delayReader} ms (CHECK_BOOK_READER_DELAY_MS)`);
      await new Promise((resolve) => setTimeout(resolve, delayReader));
      await route.continue();
    });
  }
  // Every program link the page makes, counted from before its first script.
  await page.addInitScript(() => {
    const counter = { links: 0 };
    (window as unknown as { __bookReaderLinks: { links: number } }).__bookReaderLinks = counter;
    for (const proto of [WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype]) {
      const link = proto.linkProgram;
      proto.linkProgram = function (this: WebGLRenderingContext, program: WebGLProgram): void {
        counter.links += 1;
        link.call(this, program);
      };
    }
  });

  // 1. The deep link opens the reader, as a mode.
  said.push(`\n/book?id=${FIRST}&seed=${SEED}:`);
  await page.goto(`${BASE}/book?id=${FIRST}&seed=${SEED}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => (window as unknown as { game?: any }).game?.bookReader?.isOpen === true, undefined, {
    timeout: BOOT_TIMEOUT_MS,
  });
  await waitPainted(page);
  await waitOnScreen(page, '.book-turn--next');
  const opened = await readerState(page);
  assert(opened.open && opened.bookId === FIRST, 'the deep link opens the book', `open=${opened.open}, book=${opened.bookId}`);
  const mode = await page.evaluate(() => {
    const g = (window as unknown as { game: any }).game;
    return {
      dt: g.frameContext.dt as number,
      menu: (document.querySelector('.hud-menu') as HTMLElement | null)?.style.display ?? 'missing',
    };
  });
  assert(mode.dt === 0, 'the park is paused under it', `frameContext.dt = ${mode.dt}`);
  assert(mode.menu === 'none', 'the HUD menu is off the screen', `.hud-menu display is "${mode.menu}"`);
  await page.screenshot({ path: `${SHOTS}/${FIRST}-open.png` });
  if (!PARK_SHOWN) {
    await page.evaluate(() => {
      (window as unknown as { game: any }).game.engine.scene.visible = false;
    });
  }
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(250);
  await nextFrames(page);
  const dexOverBook = await page.evaluate(() => {
    const g = (window as unknown as { game: any }).game;
    return { dex: g.cuteODex.isOpen as boolean, book: g.bookReader.isOpen as boolean };
  });
  assert(
    !dexOverBook.dex && dexOverBook.book,
    'C does not open the Cute-o-dex over the book',
    `dex open=${dexOverBook.dex}, book open=${dexOverBook.book}`,
  );

  // 2. A tap turns the page — forwards, and back again.
  await turnAndWait(page, 'next');
  const turned = await readerState(page);
  assert(
    turned.spread === opened.spread + 1,
    'a tap on the right-hand page turns it',
    `spread ${opened.spread} → ${turned.spread} of ${turned.spreads}`,
  );
  await page.screenshot({ path: `${SHOTS}/${FIRST}-turned.png` });
  await turnAndWait(page, 'prev');
  const turnedBack = await readerState(page);
  assert(
    turnedBack.spread === opened.spread,
    'a tap on the left-hand page turns it back',
    `spread ${turned.spread} → ${turnedBack.spread}`,
  );
  const atStart = await arrowBoxes(page, 'prev');
  assert(!atStart.shown, 'at the first spread there is no page to turn back to', atStart.shown ? 'the previous-page button is still live' : 'the previous-page button is hidden and disabled');

  // 2a. The round arrows take taps all over, including the half of each that
  // hangs off the paper, outside its button's box.
  for (const [which, step] of [
    ['next', 1],
    ['prev', -1],
  ] as const) {
    const tapped = await tapArrowOuterHalf(page, which);
    assert(tapped.outside, `the ${which} arrow's outer half is outside its button`, `probed at ${tapped.at}`);
    assert(
      tapped.after === tapped.before + step,
      `a tap on the outer half of the ${which} arrow turns the page`,
      `spread ${tapped.before} → ${tapped.after}, tapped at ${tapped.at}`,
    );
  }
  await turnAndWait(page, 'next');

  // 2b. Keys and a controller's buttons, through the input system.
  const spreadNow = async (): Promise<number> => (await readerState(page)).spread;
  const settle = (): Promise<void> => settleTurn(page);
  const beforeHold = await spreadNow();
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(700);
  await page.keyboard.up('ArrowRight');
  await settle();
  const afterHold = await spreadNow();
  assert(afterHold === beforeHold + 1, 'holding → turns exactly one page', `spread ${beforeHold} → ${afterHold}, → held for 700 ms`);
  await page.waitForTimeout(400);
  await nextFrames(page);
  const pointed = await overTheBook(page);
  assert(
    pointed.lifted.join() === 'right',
    'the corner of the page the controller points at is lifted',
    `lifted: ${pointed.lifted.join(', ') || 'none'}`,
  );
  await page.evaluate(() => (window as unknown as { game: any }).game.input.pressVirtual('jump'));
  await settle();
  const afterA = await spreadNow();
  assert(afterA === afterHold + 1, 'A (the hop) presses the page the controller points at', `spread ${afterHold} → ${afterA}`);
  await page.keyboard.press('ArrowLeft');
  await settle();
  const afterLeft = await spreadNow();
  assert(afterLeft === afterA - 1, 'a tap of ← turns back exactly one page', `spread ${afterA} → ${afterLeft}`);
  await page.keyboard.press('Space');
  await settle();
  const afterSpace = await spreadNow();
  assert(
    afterSpace === afterLeft - 1,
    'Space presses the page the controller points at, once',
    `spread ${afterLeft} → ${afterSpace} — after ←, the previous page is the one pointed at`,
  );

  // 2c. A mouse swipe across the right-hand page, each way.
  const swipe = async (dx: number): Promise<{ before: number; after: number }> => {
    const box = await page.evaluate(() => (document.querySelector('.book-turn--next') as HTMLElement).getBoundingClientRect().toJSON());
    const y = box.top + box.height * 0.45;
    const x = box.left + box.width * 0.5;
    const before = await spreadNow();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx / 2, y, { steps: 4 });
    await page.mouse.move(x + dx, y, { steps: 4 });
    await page.mouse.up();
    await settle();
    return { before, after: await spreadNow() };
  };
  const leftwards = await swipe(-120);
  assert(leftwards.after === leftwards.before + 1, 'a swipe leftwards turns exactly one page', `spread ${leftwards.before} → ${leftwards.after}`);
  const rightwards = await swipe(120);
  assert(rightwards.after === rightwards.before - 1, 'a swipe rightwards turns back exactly one page', `spread ${rightwards.before} → ${rightwards.after}`);

  // 3 + 4. The words and the buttons, at three window sizes.
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.waitForTimeout(400);
    await nextFrames(page);
    await waitPainted(page);
    const smallest = textFloor(viewport.name, await measureFaces(page));
    said.push(`  (${viewport.name}: the smallest page text is ${smallest.toFixed(1)} CSS px on screen)`);
    wordsInTheirBox(viewport.name, FIRST_BOOK, await measureWords(page));
    const layout = await measureLayout(page);
    const [leftPage, rightPage] = layout.pages;
    const tall = viewport.height > viewport.width;
    assert(
      layout.framing === (tall ? 'page' : 'spread'),
      `${viewport.name} frames ${tall ? 'one page at a time' : 'the whole spread'}`,
      `framing is "${layout.framing}"`,
    );
    if (layout.framing === 'page' && layout.framed) {
      const framed = layout.framed;
      const share = (framed.right - framed.left) / viewport.width;
      assert(share >= 0.85, `${viewport.name} the page fills the screen's width`, `${(share * 100).toFixed(0)}% of ${viewport.width} px`);
      assert(covers(layout.next, framed), `${viewport.name} the page is the forward button`, `button ${rectText(layout.next)} page ${rectText(framed)}`);
      assert(!overlap(layout.close, framed), `${viewport.name} the ✕ is clear of the page`, `close ${rectText(layout.close)} page ${rectText(framed)}`);
      const prevShown = (await arrowBoxes(page, 'prev')).shown;
      if (prevShown) {
        assert(!overlap(layout.prev, framed), `${viewport.name} the back button is clear of the page`, `back ${rectText(layout.prev)} page ${rectText(framed)}`);
      }
      // A tap pans to the facing page, the next turns the leaf, ‹ comes back.
      const start = await framedState(page);
      const tapTo = async (which: 'next' | 'prev'): Promise<{ face: number | null; spread: number }> => {
        await page.click(`.book-turn--${which}`);
        await settleTurn(page);
        return framedState(page);
      };
      const across = await tapTo('next');
      assert(
        across.face === (start.face ?? 0) + 1 && across.spread === start.spread,
        `${viewport.name} a tap pans to the facing page`,
        `face ${start.face} → ${across.face}, spread ${start.spread} → ${across.spread}`,
      );
      const over = await tapTo('next');
      assert(
        over.face === (across.face ?? 0) + 1 && over.spread === across.spread + 1,
        `${viewport.name} the next tap turns the leaf and follows it`,
        `face ${across.face} → ${over.face}, spread ${across.spread} → ${over.spread}`,
      );
      const back = await tapTo('prev');
      assert(
        back.face === across.face && back.spread === across.spread,
        `${viewport.name} ‹ turns back to the page before`,
        `face ${over.face} → ${back.face}, spread ${over.spread} → ${back.spread}`,
      );
      // And the camera went with her: the page now in view is the one framed.
      const after = await measureLayout(page);
      const followed =
        after.framed !== null &&
        after.framed.left >= -1 &&
        after.framed.right <= viewport.width + 1 &&
        (after.framed.right - after.framed.left) / viewport.width >= 0.85;
      assert(
        followed,
        `${viewport.name} the camera follows her to the page she is reading`,
        `page ${after.framed ? rectText(after.framed) : 'none'} in a ${viewport.width} px wide window`,
      );
      await page.screenshot({ path: `${SHOTS}/${FIRST}-${viewport.name}-one-page.png` });
    }
    for (const [name, rect, pageRect] of [
      ['previous', layout.prev, leftPage],
      ['next', layout.next, rightPage],
    ] as const) {
      if (!pageRect || layout.framing === 'page') continue;
      assert(
        covers(rect, pageRect),
        `${viewport.name} ${name}-page button covers its page`,
        `button [${rect.left.toFixed(0)},${rect.top.toFixed(0)}–${rect.right.toFixed(0)},${rect.bottom.toFixed(0)}] ` +
          `page [${pageRect.left.toFixed(0)},${pageRect.top.toFixed(0)}–${pageRect.right.toFixed(0)},${pageRect.bottom.toFixed(0)}]`,
      );
      const overlaps =
        layout.close.left < pageRect.right &&
        layout.close.right > pageRect.left &&
        layout.close.top < pageRect.bottom &&
        layout.close.bottom > pageRect.top;
      assert(!overlaps, `${viewport.name} the ✕ is clear of the ${name === 'next' ? 'right' : 'left'} page`, `close button at [${layout.close.left.toFixed(0)},${layout.close.top.toFixed(0)}]`);
      const onButton =
        layout.close.left < rect.right &&
        layout.close.right > rect.left &&
        layout.close.top < rect.bottom &&
        layout.close.bottom > rect.top;
      assert(!onButton, `${viewport.name} the ✕ is clear of the ${name}-page button`, `a tap on the ✕ must never land on a page`);
    }
    // The round arrows are whole on screen: a "tap here" half off the glass
    // is half a target.
    for (const which of ['prev', 'next'] as const) {
      const boxes = await arrowBoxes(page, which);
      if (!boxes.shown) continue;
      const inside =
        boxes.arrow.left >= -0.5 &&
        boxes.arrow.top >= -0.5 &&
        boxes.arrow.right <= viewport.width + 0.5 &&
        boxes.arrow.bottom <= viewport.height + 0.5;
      assert(
        inside,
        `${viewport.name} the ${which} arrow is whole on screen`,
        `arrow [${boxes.arrow.left.toFixed(1)},${boxes.arrow.top.toFixed(1)}–${boxes.arrow.right.toFixed(1)},${boxes.arrow.bottom.toFixed(1)}] in a ${viewport.width}x${viewport.height} window`,
      );
    }
    await page.screenshot({ path: `${SHOTS}/${FIRST}-${viewport.name}.png` });
    if (layout.framing === 'page') {
      // Reading to the last page one page at a time files the bookmark too.
      const portraitBook = BOOKS[1]?.id ?? FIRST;
      await page.evaluate((id) => (window as unknown as { game: any }).game.bookReader.openBook(id), portraitBook);
      await waitPainted(page);
      for (let guard = 0; guard < 12; guard += 1) {
        if (!(await arrowBoxes(page, 'next')).shown) break;
        await page.click('.book-turn--next');
        await settleTurn(page);
      }
      const filed = await page.evaluate(async (collectionId) => {
        const { gameStore } = await import('/src/state/index.ts');
        return gameStore.get().collection[collectionId]?.discovered === true;
      }, bookCollectionId(portraitBook));
      const last = await framedState(page);
      assert(filed, `${viewport.name} reading to the last page files the bookmark`, `${portraitBook} ended on face ${last.face}, bookmark ${filed ? 'filed' : 'missing'}`);
      await page.evaluate((id) => (window as unknown as { game: any }).game.bookReader.openBook(id), FIRST);
      await waitPainted(page);
    }
  }
  await page.setViewportSize({ width: first.width, height: first.height });
  await page.waitForTimeout(400);
  await nextFrames(page);

  // 4b. Nothing flat over the book, whatever she plays with.
  said.push('\nnothing flat is drawn over the book:');
  for (const id of [FIRST, CHAPTER_BOOKS[0]!.id, LONG_BOOKS[0]!.id]) {
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.evaluate((book) => (window as unknown as { game: any }).game.bookReader.openBook(book), id);
      await page.waitForFunction((book) => (window as unknown as { game: any }).game.bookReader.bookId === book, id, { timeout: PAINT_TIMEOUT_MS });
      await waitPainted(page);
      const where = `${id} ${viewport.name}`;
      if (!(await uprightCard(page)).fits) {
        said.push(`  (${where}: the card asks for the phone upright, so no page to press)`);
        continue;
      }
      const middle = await page.evaluate(() => {
        const box = (document.querySelector('.book-turn--next') as HTMLElement).getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      });
      await page.mouse.move(middle.x, middle.y);
      await page.mouse.down();
      await page.mouse.up();
      const clicked = await overTheBook(page);
      await settleTurn(page);
      await page.waitForTimeout(400);
      await nextFrames(page);
      const hovered = await overTheBook(page);
      await page.keyboard.press('ArrowRight');
      await settleTurn(page);
      await page.waitForTimeout(400);
      await nextFrames(page);
      const keyed = await overTheBook(page);
      for (const [when, at] of [['just clicked', clicked], ['under the mouse', hovered], ['with a key', keyed]] as const) {
        assert(at.flat.length === 0, `${where} ${when}: nothing flat over the page`, at.flat.join(', ') || 'nothing');
      }
      assert(
        hovered.lifted.length + hovered.ringed.length === 0,
        `${where} under the mouse: the book lies still`,
        `lifted: ${hovered.lifted.join() || 'none'}; ringed: ${hovered.ringed.join() || 'none'}`,
      );
      assert(
        keyed.lifted.length + keyed.ringed.length === 1,
        `${where} with a key: the book shows what the press will do, once`,
        `lifted: ${keyed.lifted.join() || 'none'}; ringed: ${keyed.ringed.join() || 'none'}`,
      );
    }
  }
  await page.setViewportSize({ width: first.width, height: first.height });
  await page.waitForTimeout(400);
  await nextFrames(page);

  // 5. Every book on the shelf.
  said.push(`\nevery book (${BOOKS.length}):`);
  for (const book of BOOKS) {
    const linksBefore = await page.evaluate((id) => {
      const before = (window as unknown as { __bookReaderLinks: { links: number } }).__bookReaderLinks.links;
      (window as unknown as { game: any }).game.bookReader.openBook(id);
      return before;
    }, book.id);
    await waitPainted(page);
    await page.waitForTimeout(200);
    const linksAfter = await page.evaluate(() => (window as unknown as { __bookReaderLinks: { links: number } }).__bookReaderLinks.links);
    assert(
      linksAfter === linksBefore,
      `${book.id} opens without linking a shader program`,
      `${linksAfter - linksBefore} program link(s) while it opened and painted`,
    );
    const measured = await measureFaces(page);
    const pages = book.pages.length;
    const counts = BOOK_PAGE_COUNTS[book.kind];
    assert(pages >= counts.min && pages <= counts.max, `${book.id} page count`, `${pages} pages (a ${book.kind} book has ${counts.min}-${counts.max})`);
    assert(measured.faces.length % 2 === 0, `${book.id} faces pair into spreads`, `${measured.faces.length} faces`);
    // A printed picture book's order: "The End" last, on a right-hand page,
    // and with an odd number of pages the title on a right-hand page too.
    const kinds = measured.faces.map((face) => face.kind);
    const titleAt = kinds.indexOf('title');
    assert(
      kinds.at(-1) === 'end' && (pages % 2 === 0 || titleAt % 2 === 1),
      `${book.id} opens and ends like a picture book`,
      `faces ${kinds.join(' | ')}`,
    );
    const flat = measured.faces.filter((face) => !face.canvas);
    assert(flat.length === 0, `${book.id} every face is a painted canvas`, `${flat.length} of ${measured.faces.length} not`);
    const pictures = measured.faces.filter((face) => face.coverage !== null);
    const thinnest = Math.min(...pictures.map((face) => face.coverage ?? 0));
    assert(
      pictures.length === pages + 1 && thinnest > MIN_COVERAGE,
      `${book.id} every picture drew its models`,
      `${pictures.length} pictures, the thinnest covering ${(thinnest * 100).toFixed(1)}% of its pixels`,
    );
    textFloor(book.id, measured);
    wordsInTheirBox('laptop', book, await measureWords(page));
    await page.screenshot({ path: `${SHOTS}/book-${book.id}.png` });
  }

  // 9. Every chapter page's words in their box, in both orientations.
  const realChapterBooks = BOOKS.filter((book) => book.kind === 'chapter');
  said.push(`\nchapter pages, in both orientations (${realChapterBooks.length} chapter book(s) on the shelf, and the check's fixture):`);
  if (CHAPTER_MUTATION === '') {
    const counts = CHAPTER_FIXTURE.pages.map((entry) => wordCount(entry.text));
    assert(
      counts.every((count) => count >= 20 && count <= 40) && Math.min(...counts) === 20 && Math.max(...counts) === 40,
      "the fixture chapter book spans a chapter page's whole 20 to 40 words",
      `${counts.join(', ')} words a page`,
    );
  } else {
    process.stderr.write(`check:book-reader: CHECK_BOOK_READER_CHAPTER=${CHAPTER_MUTATION} — the fixture carries the over-long page; this run must go red\n`);
  }
  let chapterFacesMeasured = 0;
  let fontNoted = false;
  for (const book of [...realChapterBooks, CHAPTER_FIXTURE]) {
    await openAndPaint(page, book);
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.waitForTimeout(400);
      await nextFrames(page);
      await waitPainted(page);
      const card = await uprightCard(page);
      const where = `${viewport.name} ${book.id}`;
      if (!card.fits) {
        const tall = viewport.height > viewport.width;
        assert(
          viewport.name === 'phone-landscape',
          `${where} only a phone held on its side may be asked to turn — here every page must fit`,
          viewport.name === 'phone-landscape'
            ? 'a phone held on its side: the card is allowed'
            : `legible ${tall ? 'on a phone held upright' : 'in a landscape spread'} is the brief, and the reader asked her to turn the phone upright here`,
        );
        assert(
          card.shown && card.onScreen && card.words === READER_WORDS.turnUpright && !card.turnable,
          `${where} asks her to turn the phone upright, and turns no page under the card`,
          `card ${card.shown ? 'up' : 'not up'}${card.onScreen ? ', on screen' : ', off screen'}, says "${card.words}", page buttons ${card.turnable ? 'still live' : 'off'}`,
        );
        await page.screenshot({ path: `${SHOTS}/chapter-${book.id}-${viewport.name}.png` });
        if (viewport.name === 'phone-landscape') {
          process.stderr.write(
            `check:book-reader: ${where} — its pages do not fit a phone held on its side at the floor, so the reader shows its ` +
              `"${READER_WORDS.turnUpright}" card instead; its pages are not measured there\n`,
          );
          continue;
        }
        // On a laptop or a phone held upright the card is already a failure;
        // the pages are measured anyway, so the one that does not fit is named.
      } else {
        assert(!card.shown, `${where} no "turn upright" card over pages that fit`, card.shown ? 'the card is up' : 'none');
      }
      textFloor(where, await measureFaces(page));
      const chapterFaces = await measureWords(page);
      const { measured, smallestPicture } = wordsInTheirBox(viewport.name, book, chapterFaces);
      chapterFacesMeasured += measured;
      said.push(`  (${where}: ${measured} worded face(s) measured, the smallest picture ${(smallestPicture * 100).toFixed(0)}% of full size)`);
      const sample = chapterFaces.find((face) => face.kind === 'story' && face.font !== null);
      if (!fontNoted && sample?.font) {
        fontNoted = true;
        // Which face the browser drew the house stack in decides how many
        // lines a paragraph takes: written down, so a CI log says which.
        const perChar = await page.evaluate((font) => {
          const ctx = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
          ctx.font = font;
          const text = 'the quick brown fox jumps over the lazy dog';
          return ctx.measureText(text).width / text.length / Number.parseFloat(ctx.font.match(/(\d+(?:\.\d+)?)px/)?.[1] ?? '1');
        }, sample.font);
        process.stderr.write(`check:book-reader: the page font here (${sample.font}) sets ${perChar.toFixed(3)} em a character\n`);
      }
      if (card.fits) {
        await page.click('.book-turn--next');
        await settleTurn(page);
        await page.screenshot({ path: `${SHOTS}/chapter-${book.id}-${viewport.name}.png` });
      }
    }
    await page.setViewportSize({ width: first.width, height: first.height });
    await page.waitForTimeout(400);
    await nextFrames(page);
  }
  // CONTROL: the instrument can tell an over-long page from a good one.
  {
    await openAndPaint(page, OVERLONG_FIXTURE);
    const card = await uprightCard(page);
    const story = (await measureWords(page)).find((face) => face.kind === 'story');
    const overflow = story?.block && story.area ? story.block.bottom - story.area.bottom : -Infinity;
    assert(
      !card.fits && card.shown,
      `CONTROL: the over-long page (${wordCount(OVERLONG_PAGE)} words) is refused on the laptop`,
      `pagesFit ${card.fits}, the "turn upright" card ${card.shown ? 'up' : 'not up'}`,
    );
    assert(
      !!story && overflow > 0.5 && story.ink.bottom > 0,
      'CONTROL: the instrument sees the over-long page run out of its box',
      story ? `the words' block runs ${overflow.toFixed(1)} canvas px past its box; ${story.ink.bottom} ink pixel(s) below the words` : 'no story face was painted',
    );
    await page.screenshot({ path: `${SHOTS}/chapter-control-overlong.png` });
  }
  // 9b. The picture models' sheet: every model in the list draws, and none links a program.
  said.push("\nthe picture models' sheet:");
  {
    const colourProblems = fixtureColourProblems([CHAPTER_FIXTURE, OVERLONG_FIXTURE, MODEL_SHEET]);
    assert(colourProblems.length === 0, "every colour the check's own books name is the palette's", colourProblems.join('; ') || 'all are');
    const modelsOf = (books: readonly LibraryBook[]): Set<string> =>
      new Set(books.flatMap((book) => [book.titlePicture, ...book.pages.map((entry) => entry.picture)].flatMap((picture) => picture.cast.map((actor) => actor.model))));
    const drawn = new Set([...modelsOf(BOOKS), ...modelsOf([MODEL_SHEET])]);
    const undrawn = PICTURE_MODELS.filter((model) => !drawn.has(model));
    assert(undrawn.length === 0, 'every picture model is drawn on a page this check opens', undrawn.length === 0 ? `all ${PICTURE_MODELS.length}` : `never drawn: ${undrawn.join(', ')}`);
    const linksBefore = await page.evaluate(() => (window as unknown as { __bookReaderLinks: { links: number } }).__bookReaderLinks.links);
    await openAndPaint(page, MODEL_SHEET);
    await page.waitForTimeout(200);
    const linksAfter = await page.evaluate(() => (window as unknown as { __bookReaderLinks: { links: number } }).__bookReaderLinks.links);
    assert(
      linksAfter === linksBefore,
      "the model sheet opens without linking a shader program (the warm-up compiles every model's)",
      `${linksAfter - linksBefore} program link(s) while it opened and painted`,
    );
    const sheet = await measureFaces(page);
    const pictures = sheet.faces.filter((face) => face.coverage !== null);
    const thin = pictures.filter((face) => (face.coverage ?? 0) <= MIN_COVERAGE);
    assert(
      pictures.length === MODEL_SHEET.pages.length + 1 && thin.length === 0,
      "every picture on the model sheet drew its models",
      `${pictures.length} pictures, the thinnest covering ${(Math.min(...pictures.map((face) => face.coverage ?? 0)) * 100).toFixed(1)}% of its pixels` +
        (thin.length > 0 ? `; drew nothing on face(s) ${thin.map((face) => face.index).join(', ')}` : ''),
    );
    for (let guard = 0; guard < 10; guard += 1) {
      const state = await readerState(page);
      await page.screenshot({ path: `${SHOTS}/model-sheet-spread-${state.spread}.png` });
      if (state.spread >= state.spreads - 1) break;
      await turnAndWait(page, 'next');
    }
  }
  process.stderr.write(
    `check:book-reader: the picture models' sheet is in ${SHOTS}/model-sheet-spread-*.png — what every model a chapter book may name looks like\n`,
  );

  process.stderr.write(
    `check:book-reader: chapter pages — ${realChapterBooks.length} real chapter book(s) measured` +
      (realChapterBooks.length === 0 ? ' (none is on the shelf yet; the fixture stands in)' : '') +
      `, ${chapterFacesMeasured} worded chapter face(s) held to their boxes across the viewports where they fit\n`,
  );

  // 6. Reading to the end files a bookmark, and the bookmark reopens the book.
  said.push(`\nreading ${READ_THROUGH} to the end:`);
  await page.evaluate((id) => (window as unknown as { game: any }).game.bookReader.openBook(id), READ_THROUGH);
  await waitPainted(page);
  for (let guard = 0; guard < 10; guard += 1) {
    const state = await readerState(page);
    if (state.spread >= state.spreads - 1) break;
    await turnAndWait(page, 'next');
  }
  const atEnd = await readerState(page);
  assert(atEnd.spread === atEnd.spreads - 1, 'turned to the last page', `spread ${atEnd.spread} of ${atEnd.spreads}`);
  await page.screenshot({ path: `${SHOTS}/${READ_THROUGH}-the-end.png` });
  await page.click('.book-close');
  await page.waitForFunction(() => !(window as unknown as { game: any }).game.bookReader.isOpen, undefined, { timeout: 10_000 });
  // Its bookmark is a collect: the Cute-o-dex opens with it big, and waits for a press.
  const readThroughTitle = BOOKS.find((book) => book.id === READ_THROUGH)?.title ?? READ_THROUGH;
  const shownOff = await sendRevealsHome(page);
  assert(
    shownOff.includes(readThroughTitle),
    'closing it shows its bookmark off in the Cute-o-dex, big, until a press',
    `shown off: ${JSON.stringify(shownOff)}`,
  );
  await page.evaluate(() => (window as unknown as { game: any }).game.cuteODex.openBook());
  // The shelf is drawn in 3D, not built of buttons: where the bookmark's space
  // is on the page is asked of the shelf itself, once it has scrolled to it.
  const bookmark = bookCollectionId(READ_THROUGH);
  const bookmarkAt = await page
    .waitForFunction(
      (id) => {
        const probe = (window as unknown as { game: any }).game.cuteODex.shelfProbe();
        if (!probe?.ready() || !probe.cubby(id)) return null;
        probe.scrollTo(id);
        return probe.openingRect(id) as { x: number; y: number; w: number; h: number } | null;
      },
      bookmark,
      { timeout: 10_000 },
    )
    .then((handle) => handle.jsonValue())
    .catch(() => null);
  const found = bookmarkAt !== null;
  assert(found, 'its bookmark is in the Cute-o-dex', found ? `${bookmark} is on the shelf` : `${bookmark} is missing`);
  await nextFrames(page);
  await page.screenshot({ path: `${SHOTS}/cute-o-dex-books.png` });
  if (bookmarkAt) {
    // Two presses: the first brings the book up front (#1051) — a real click,
    // picked by the shelf's own ray — the second is its "Read it again!" there.
    await page.mouse.click(bookmarkAt.x + bookmarkAt.w / 2, bookmarkAt.y + bookmarkAt.h / 2);
    // `DexReveal`'s VIEW_ARM_SECONDS: a press sooner than this is ignored.
    await page.waitForTimeout(500);
    await page.click('.dex-reveal-use', { timeout: 10_000 }).catch(() => {});
    const again = await page
      .waitForFunction(
        (id) => (window as unknown as { game: any }).game.bookReader.bookId === id,
        READ_THROUGH,
        { timeout: 10_000 },
      )
      .then(() => true)
      .catch(() => false);
    assert(again, 'pressing the bookmark opens the book again', again ? 'it did' : 'the reader did not open it');
  }

  // 7. Escape closes it and gives the park back.
  await page.keyboard.down('Escape');
  await page.waitForTimeout(150);
  await page.keyboard.up('Escape');
  const closed = await page
    .waitForFunction(() => !(window as unknown as { game: any }).game.bookReader.isOpen, undefined, { timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  assert(closed, 'Escape closes the book', closed ? 'closed' : 'still open');
  await page.waitForTimeout(500);
  await nextFrames(page);
  const back = await page.evaluate(() => {
    const g = (window as unknown as { game: any }).game;
    return {
      dt: g.frameContext.dt as number,
      menu: (document.querySelector('.hud-menu') as HTMLElement | null)?.style.display ?? 'missing',
    };
  });
  assert(back.dt > 0, 'the park runs again', `frameContext.dt = ${back.dt}`);
  assert(back.menu === '', 'the HUD menu is back', `.hud-menu display is "${back.menu}"`);

  // 7a. A book leaves nothing behind on the GPU. Read and opened in one
  // evaluate, and closed and read in another, so no unpaused park frame runs
  // in between to muddy the count.
  const LEAK_PROBE = BOOKS[5]?.id ?? FIRST;
  const memoryBefore = await page.evaluate((id) => {
    const g = (window as unknown as { game: any }).game;
    const memory = g.engine.renderer.info.memory;
    const before = { geometries: memory.geometries as number, textures: memory.textures as number };
    g.bookReader.openBook(id);
    return before;
  }, LEAK_PROBE);
  await waitPainted(page);
  await page.waitForTimeout(300);
  const memoryAfter = await page.evaluate(() => {
    const g = (window as unknown as { game: any }).game;
    g.bookReader.close();
    const memory = g.engine.renderer.info.memory;
    return { geometries: memory.geometries as number, textures: memory.textures as number };
  });
  assert(
    memoryAfter.geometries === memoryBefore.geometries && memoryAfter.textures === memoryBefore.textures,
    `opening and closing ${LEAK_PROBE} leaves nothing on the GPU`,
    `geometries ${memoryBefore.geometries} → ${memoryAfter.geometries}, textures ${memoryBefore.textures} → ${memoryAfter.textures}`,
  );

  // 8. The celebrations wait for the book, and take turns.
  said.push(`\nthe celebrations wait for the book (${LAST} completes the dex):`);
  const primed = await page.evaluate(async (lastId) => {
    // The game's own store and the dex's own list of what counts: Vite serves
    // each module at one URL, so these are the instances the page is running
    // — which the pill's tally below confirms rather than assumes.
    const { gameStore } = await import('/src/state/index.ts');
    const { dexEntries } = await import('/src/ui/CuteODex.ts');
    const entries = dexEntries() as { id: string; name: string; category: string }[];
    // Quietly: stocking the book for the check is not her finding 85 things,
    // each of which would otherwise be shown off big in turn.
    gameStore.quietly(() => {
      for (const entry of entries) {
        if (entry.id !== lastId) gameStore.collect(entry.id, entry.name, entry.category, 'shelf');
      }
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    // The pill is icon-only, so its tally is in its name (`CuteODex.render`).
    const pill = (document.querySelector('.pill--dex') as HTMLElement | null)?.getAttribute('aria-label') ?? '';
    return { total: entries.length, pill, hasLast: entries.some((entry) => entry.id === lastId) };
  }, bookCollectionId(LAST));
  assert(
    primed.hasLast && primed.pill.endsWith(`${primed.total - 1} of ${primed.total} found`),
    'the store the check drives is the game\'s own',
    `every entry but ${LAST} found; the dex pill reads "${primed.pill}" of ${primed.total} entries`,
  );
  await page.evaluate((id) => (window as unknown as { game: any }).game.bookReader.openBook(id), LAST);
  await waitPainted(page);
  for (let guard = 0; guard < 10; guard += 1) {
    const state = await readerState(page);
    if (state.spread >= state.spreads - 1) break;
    await turnAndWait(page, 'next');
  }
  await page.waitForTimeout(300);
  await nextFrames(page);
  const overLastPage = await openPrizes(page);
  const lastState = await readerState(page);
  assert(
    lastState.open && lastState.spread === lastState.spreads - 1 && overLastPage.length === 0,
    'no celebration bursts out over the open book',
    `on the last page of ${lastState.bookId} (spread ${lastState.spread} of ${lastState.spreads}): showing ${JSON.stringify(overLastPage)}`,
  );
  await page.screenshot({ path: `${SHOTS}/${LAST}-last-page-before-the-prize.png` });
  await page.click('.book-close');
  await page.waitForTimeout(400);
  await nextFrames(page);
  // The last thing she needed is shown off first, and lands in its space;
  // then the book bursts.
  const lastTitle = BOOKS.find((book) => book.id === LAST)?.title ?? LAST;
  const beforePrize = await openPrizes(page);
  const lastShown = await sendRevealsHome(page);
  assert(
    beforePrize.length === 0 && lastShown.includes(lastTitle),
    'closing the book shows the last bookmark off before any celebration',
    `celebrations showing before it: ${JSON.stringify(beforePrize)}; shown off: ${JSON.stringify(lastShown)}`,
  );
  await page.waitForTimeout(400);
  await nextFrames(page);
  const afterClose = await openPrizes(page);
  assert(
    afterClose.length === 1 && afterClose[0] === 'You found every cute thing!',
    'closing the book lets the Cute-o-dex celebration out, on its own',
    `showing ${JSON.stringify(afterClose)}`,
  );
  await page.screenshot({ path: `${SHOTS}/prize-dex.png` });
  if (afterClose.length > 0) await page.click('.dexprize[data-open="true"] .dexprize-ok');
  await page.waitForTimeout(400);
  await nextFrames(page);
  const afterDexPrize = await openPrizes(page);
  assert(
    afterDexPrize.length === 1 && afterDexPrize[0] === 'You read every picture book!',
    'closing that lets the library celebration out, on its own',
    `showing ${JSON.stringify(afterDexPrize)}`,
  );
  await page.screenshot({ path: `${SHOTS}/prize-books.png` });
  if (afterDexPrize.length > 0) await page.click('.dexprize[data-open="true"] .dexprize-ok');
  await page.waitForTimeout(400);
  await nextFrames(page);
  const afterBoth = await openPrizes(page);
  assert(afterBoth.length === 0, 'and then the park is back', `showing ${JSON.stringify(afterBoth)}`);

  await page.close();
}

/** 10 to 13: a book off its shelf, her card, and the Cute-o-dex, on a page and a save of their own. */
async function theShelf(): Promise<void> {
  // 10. A book straight off the shelf (#718; plan Step 5's served item).
  const shelf = SHELF_BOOKS[0];
  if (!shelf) throw new Error('check:book-reader: SHELF_BOOKS is empty — no readable book stands on a shelf to take down');
  const stand = { x: Number(shelf.slot.stand.x.toFixed(2)), z: Number(shelf.slot.stand.z.toFixed(2)) };
  const shelfPath = `/library?at=${stand.x},${stand.z}&facing=${shelf.slot.stand.facing}&seed=${SEED}`;
  const zoneId = shelfBookZoneId(shelf.book.id);
  said.push(`\n${shelfPath} — '${shelf.book.id}' taken down off ${shelf.slot.bookcase}:`);
  // A fresh profile, so nothing the books saved (every entry found, both prizes seen) rides in.
  const shelfContext = await browser.newContext({ viewport: { width: first.width, height: first.height } });
  try {
    const shelfPage = await shelfContext.newPage();
    shelfPage.on('pageerror', (error) => pageErrors.push(String((error as Error)?.stack ?? error)));
    watchPage(shelfPage);
    await shelfPage.goto(`${BASE}${shelfPath}`, { waitUntil: 'domcontentloaded' });
    await shelfPage.waitForFunction(
      ({ x, z, tolerance }) => {
        const g = (window as unknown as { game?: any }).game;
        const p = g?.player?.position;
        return g?.world?.library?.playerIsInside === true && !!p && Math.hypot(p.x - x, p.z - z) <= tolerance;
      },
      { x: LIBRARY_ORIGIN_X + stand.x, z: LIBRARY_ORIGIN_Z + stand.z, tolerance: SHELF_STAND_TOLERANCE },
      { timeout: BOOT_TIMEOUT_MS },
    );
    // Stood at the book's stand, the game's own selection must hold it: that is
    // what puts its chip over the book for a child to press.
    const held = await shelfPage
      .waitForFunction((id) => (window as unknown as { game: any }).game.selection?.selected?.id === id, zoneId, { timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    const holding = await shelfPage.evaluate(() => ((window as unknown as { game: any }).game.selection?.selected?.id as string | undefined) ?? null);
    assert(held, `off the shelf: standing at ${shelf.slot.stand.what}, the selection holds '${shelf.book.id}'`, `selected: ${holding ?? 'nothing'}`);
    await shelfPage.screenshot({ path: `${SHOTS}/shelf-${shelf.book.id}-chip.png` });
    // The zone's primary action — what its chip, or E, runs.
    const pressed = await shelfPage.evaluate(
      ({ id, primary }) => {
        const g = (window as unknown as { game: any }).game;
        const zone = (g.world.library.interactZones() as any[]).find((candidate) => candidate.id === id);
        const action = zone?.actions?.().find((candidate: any) => candidate.id === primary);
        action?.run();
        return { zone: !!zone, action: !!action };
      },
      { id: zoneId, primary: PRIMARY_ACTION },
    );
    assert(pressed.zone && pressed.action, `off the shelf: '${zoneId}' is offered, with a chip`, `zone ${pressed.zone ? 'found' : 'MISSING'}, primary action ${pressed.action ? 'run' : 'MISSING'}`);
    await shelfPage
      .waitForFunction(() => (window as unknown as { game: any }).game.bookReader.isOpen === true, undefined, { timeout: 10_000 })
      .catch(() => {});
    if ((await readerState(shelfPage)).open) await waitPainted(shelfPage);
    await nextFrames(shelfPage);
    const read = await readerState(shelfPage);
    const shelfMode = await shelfPage.evaluate(() => {
      const g = (window as unknown as { game: any }).game;
      return {
        dt: g.frameContext.dt as number,
        menu: (document.querySelector('.hud-menu') as HTMLElement | null)?.style.display ?? 'missing',
      };
    });
    assert(read.open && read.bookId === shelf.book.id, "off the shelf: the book's chip opens that book", `open=${read.open}, book=${read.bookId} (the shelf's book: ${shelf.book.id})`);
    assert(shelfMode.dt === 0, 'off the shelf: the park is paused under it', `frameContext.dt = ${shelfMode.dt}`);
    assert(shelfMode.menu === 'none', 'off the shelf: the HUD menu is off the screen', `.hud-menu display is "${shelfMode.menu}"`);
    await shelfPage.screenshot({ path: `${SHOTS}/shelf-${shelf.book.id}-open.png` });

    // 11. Her library card on her Cute-o-dex shelf, at full strength (#718;
    // browser QA round 1). It used to be a row in the backpack drawer; the
    // backpack is gone (16 Dec 2026) and the card has its own Keepsakes shelf.
    said.push('\nher library card on her Cute-o-dex shelf:');
    await shelfPage.keyboard.press('Escape');
    await shelfPage
      .waitForFunction(() => (window as unknown as { game: any }).game.bookReader.isOpen === false, undefined, { timeout: 10_000 })
      .catch(() => {});
    // The owl's own press — what her "Get a library card!" chip runs — wherever she stands.
    const carded = await shelfPage.evaluate(() => {
      const g = (window as unknown as { game: any }).game;
      g.world.library.owl.talk(g.player);
      return (g.world.library.owl.lastSaid as string | null) ?? null;
    });
    // `I` is the key the backpack used to answer; it opens her things, which are here now.
    await shelfPage.keyboard.press('KeyI');
    const opened = await shelfPage
      .waitForFunction(() => document.querySelector(".cutodex[data-open='true']") !== null, undefined, { timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    // Past any opening transition: what is read is the drawn space, settled.
    await shelfPage.waitForTimeout(600);
    await nextFrames(shelfPage);
    // The shelf is fetched the first time the book opens: wait for it to be stocked.
    await shelfPage
      .waitForFunction(() => (window as unknown as { game: any }).game.cuteODex.shelfProbe()?.ready() === true, undefined, { timeout: 15_000 })
      .catch(() => {});
    const cardSpace = await shelfPage.evaluate(() => {
      const probe = (window as unknown as { game: any }).game.cuteODex.shelfProbe();
      const cubby = probe?.cubby('card.library');
      if (!probe || !cubby) return null;
      probe.scrollTo('card.library');
      // The plate's strength is read back off its painted pixels.
      // CONTROL: the same section painted again with the card marked "not found
      // yet" must read as faded to this same instrument.
      const faded = probe.plateStrengthIf('card.library', false) as number | null;
      return { drawn: cubby.plateStrength as number, faded, found: cubby.found as boolean, name: cubby.words as string, shelf: cubby.shelf as string };
    });
    await nextFrames(shelfPage);
    await shelfPage.screenshot({ path: `${SHOTS}/cute-o-dex-library-card.png` });
    assert(
      opened && !!cardSpace && cardSpace.found && cardSpace.drawn >= 0.98 && cardSpace.name === 'Library card',
      'her library card on her Cute-o-dex shelf: there, found, and drawn at full strength',
      `the owl's press said "${carded ?? ''}"; Cute-o-dex open: ${opened}; the card's space ${cardSpace ? `on the "${cardSpace.shelf}" shelf, named "${cardSpace.name}", found ${cardSpace.found}, plate painted at strength ${cardSpace.drawn.toFixed(3)}` : 'NOT FOUND'}`,
    );
    assert(
      !!cardSpace && cardSpace.faded !== null && cardSpace.faded < 0.9,
      "CONTROL: the same space painted as 'not found yet' reads as faded to the same instrument",
      `strength ${cardSpace?.faded?.toFixed(3) ?? '?'} painted with found=false`,
    );

    // The book's cards and shelves are pictures of their own from here on: the
    // park under them is not looked at, and is most of every frame's cost.
    if (!PARK_SHOWN) {
      await shelfPage.evaluate(() => {
        (window as unknown as { game: any }).game.engine.scene.visible = false;
      });
    }

    // 12. Something she already has shows nothing.
    said.push('\ncollecting the same thing again:');
    await sendRevealsHome(shelfPage);
    const eatIceCreams = (times: number): Promise<void> =>
      shelfPage.evaluate(async (count) => {
        const { gameStore } = await import('/src/state/index.ts');
        const { shopItem } = await import('/src/world/building/shops/catalogue.ts');
        for (let i = 0; i < count; i += 1) gameStore.buy({ ...shopItem('ice.minty'), price: 0 });
      }, times);
    await eatIceCreams(1);
    const firstTime = await sendRevealsHome(shelfPage);
    await eatIceCreams(3);
    const nextTimes = await sendRevealsHome(shelfPage);
    const iceCream = await shelfPage.evaluate(async () => {
      const { gameStore } = await import('/src/state/index.ts');
      const cubby = (window as unknown as { game: any }).game.cuteODex.shelfProbe()?.cubby('ice.minty');
      return { eaten: gameStore.get().collection['ice.minty']?.count ?? 0, extras: (cubby?.extras as number | undefined) ?? null };
    });
    assert(firstTime.length === 1 && firstTime[0] === 'Minty Moon', 'CONTROL: the first Minty Moon brings up its card', `shown: ${JSON.stringify(firstTime)}`);
    assert(iceCream.eaten === 4 && nextTimes.length === 0, 'three more bring up no card', `eaten ${iceCream.eaten}; shown: ${JSON.stringify(nextTimes)}`);
    assert(iceCream.extras === 0, 'and no badge is painted on the shelf', `${iceCream.extras} thing(s) painted besides the heading and the plates`);

    // 13. Something she has not found comes up grey, with its hint over it.
    said.push('\nsomething not found yet:');
    const upFront = (): Promise<UpFront> =>
      shelfPage.evaluate(async () => {
        const dex = (window as unknown as { game: any }).game.cuteODex;
        const reveal = dex.reveal;
        // Drawn and read in one go: the canvas does not keep its picture.
        reveal.draw(performance.now() / 1000, 0);
        const gl = reveal.renderer.getContext() as WebGL2RenderingContext;
        const { drawingBufferWidth: w, drawingBufferHeight: h } = gl;
        const pixels = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        let drawn = 0;
        let coloured = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3]! < 250) continue;
          drawn += 1;
          const [r, g, b] = [pixels[i]!, pixels[i + 1]!, pixels[i + 2]!];
          if (Math.max(r, g, b) - Math.min(r, g, b) > 40) coloured += 1;
        }
        const clue = document.querySelector<HTMLElement>('.dex-reveal-clue')!;
        const box = clue.getBoundingClientRect();
        return {
          phase: document.querySelector<HTMLElement>('.dex-reveal')!.dataset.phase ?? '',
          name: document.querySelector('.dex-reveal-name')!.textContent ?? '',
          hint: clue.hidden ? null : clue.textContent,
          usable: !document.querySelector<HTMLElement>('.dex-reveal-use')!.hidden,
          onScreen: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
          fontPx: Number.parseFloat(getComputedStyle(clue).fontSize),
          rootPx: Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
          drawn,
          coloured: drawn > 0 ? coloured / drawn : Number.NaN,
        };
      });
    const phaseIs = (phase: string): Promise<boolean> =>
      shelfPage
        .waitForFunction((want) => document.querySelector<HTMLElement>('.dex-reveal')?.dataset.phase === want, phase, { timeout: 10_000 })
        .then(() => true)
        .catch(() => false);
    /** Past the pop and `DexReveal`'s arming time. */
    const settled = (): Promise<void> => shelfPage.waitForTimeout(600);
    const clickSpace = async (id: string): Promise<void> => {
      await shelfPage.evaluate((which) => (window as unknown as { game: any }).game.cuteODex.shelfProbe().scrollTo(which), id);
      await nextFrames(shelfPage);
      const at = await shelfPage.evaluate((which) => (window as unknown as { game: any }).game.cuteODex.shelfProbe().openingRect(which) as ScreenRect | null, id);
      if (!at) throw new Error(`check:book-reader: ${id} has no space on the shelf`);
      await shelfPage.mouse.click(at.x + at.w / 2, at.y + at.h / 2);
    };
    const wanted = shopItem('pet.kitten');
    if (!wanted) throw new Error("check:book-reader: 'pet.kitten' is not in the catalogue");
    await clickSpace('ice.minty');
    await phaseIs('big');
    await settled();
    const control = await upFront();
    assert(
      control.phase === 'big' && control.name === 'Minty Moon' && control.hint === null && control.coloured > 0.3,
      'CONTROL: a found thing comes up in colour, with no hint',
      `"${control.name}", ${control.phase}, hint ${JSON.stringify(control.hint)}, ${(control.coloured * 100).toFixed(1)}% of ${control.drawn} pixels coloured`,
    );
    await shelfPage.mouse.click(5, 5);
    await phaseIs('off');
    await clickSpace(wanted.id);
    const rose = await phaseIs('big');
    await settled();
    const mystery = await upFront();
    await shelfPage.screenshot({ path: `${SHOTS}/cute-o-dex-not-found.png` });
    assert(
      rose && mystery.name === '???' && mystery.hint === wanted.hint && !mystery.usable,
      'a click on an unfound space brings it up, still "???", with its own hint and nothing to use',
      `phase ${mystery.phase}, "${mystery.name}", hint ${JSON.stringify(mystery.hint)}, use button ${mystery.usable ? 'SHOWN' : 'hidden'}`,
    );
    assert(
      mystery.drawn > 1000 && mystery.coloured < 0.01,
      'and it is greyed out',
      `${(mystery.coloured * 100).toFixed(1)}% of ${mystery.drawn} pixels coloured`,
    );
    assert(
      mystery.onScreen && mystery.fontPx >= mystery.rootPx,
      'and its hint is on the screen and big enough to read',
      `${mystery.fontPx} px against the ${mystery.rootPx} px minimum; on screen ${mystery.onScreen}`,
    );
    await shelfPage.mouse.click(5, 5);
    assert(await phaseIs('off'), 'a press puts it back', 'back on the shelf');
    for (const key of ['KeyE', 'Enter', 'Space']) {
      await nextFrames(shelfPage);
      await shelfPage.keyboard.down(key);
      const up = await phaseIs('big');
      await shelfPage.keyboard.up(key);
      await settled();
      await shelfPage.keyboard.press('Escape');
      const down = await phaseIs('off');
      const open = await shelfPage.evaluate(() => (window as unknown as { game: any }).game.cuteODex.isOpen as boolean);
      assert(up && down && open, `${key} brings it up, and Escape puts it back with the book still open`, `up ${up}, back ${down}, book open ${open}`);
      await nextFrames(shelfPage);
    }
    // Every other unfound space, through the same door a click takes.
    const all = await shelfPage.evaluate(async () => {
      const dex = (window as unknown as { game: any }).game.cuteODex;
      const { dexEntries } = await import('/src/ui/CuteODex.ts');
      const hints = new Map((dexEntries() as { id: string; hint: string }[]).map((entry) => [entry.id, entry.hint]));
      const { gameStore } = await import('/src/state/index.ts');
      const programs = dex.reveal.renderer.info.programs as { cacheKey: string }[];
      const known = new Set(programs.map((program) => program.cacheKey));
      const wrong: string[] = [];
      const linked: string[] = [];
      let shown = 0;
      for (const [id, hint] of hints) {
        if (gameStore.get().collection[id]?.discovered) continue;
        dex.view(id);
        for (let i = 0; i < 300 && dex.reveal.model === 'wait'; i += 1) await new Promise((resolve) => setTimeout(resolve, 20));
        dex.reveal.draw(performance.now() / 1000, 0);
        const said = document.querySelector<HTMLElement>('.dex-reveal-clue');
        if (!said || said.hidden || said.textContent !== hint || !hint) wrong.push(id);
        for (const program of dex.reveal.renderer.info.programs as { cacheKey: string }[]) {
          if (known.has(program.cacheKey)) continue;
          known.add(program.cacheKey);
          linked.push(id);
        }
        shown += 1;
        dex.reveal.cancel();
        dex.viewingId = null;
        dex.heldId = null;
      }
      return { shown, wrong, linked };
    });
    assert(all.shown > 60 && all.wrong.length === 0, 'every unfound space shows its own hint', `${all.shown} spaces; wrong: ${JSON.stringify(all.wrong)}`);
    assert(all.linked.length === 0, 'and none links a shader program as it comes up', `linked by: ${JSON.stringify(all.linked)}`);
  } finally {
    await shelfContext.close();
  }
}

try {
  if (PART !== 'shelf') await theBooks();
  if (PART !== 'books') await theShelf();
} catch (error) {
  fouls.push(`threw — ${String((error as Error)?.stack ?? error).slice(0, 600)}`);
} finally {
  await browser.close().catch(() => {});
}

for (const error of pageErrors) fouls.push(`page error — ${error.split('\n')[0]}`);
for (const line of said) console.log(line);
process.stderr.write(
  PARK_SHOWN
    ? 'check:book-reader: the park was drawn under the book throughout (CHECK_BOOK_READER_PARK=shown).\n'
    : `check:book-reader: the park under the book was drawn for the first screenshot (${FIRST}-open.png) and hidden\n` +
        'after it — no assertion reads the composed frame; CHECK_BOOK_READER_PARK=shown keeps it drawn.\n',
);
process.stderr.write(
  'check:book-reader coverage note: this measures that every picture DREW (pixel coverage) and that\n' +
    'every word is big enough on screen; it does NOT judge whether a picture looks right — wrong model,\n' +
    `bad framing, an ugly page. That is visual QA, on the screenshots in ${SHOTS}.\n`,
);
console.log(`(park seed ${SEED}; CHECK_BOOK_READER_SEED=n for another)`);
if (fouls.length > 0) {
  console.error(`\ncheck:book-reader FAILED — ${fouls.length} problem(s)`);
  for (const foul of fouls) console.error(`  - ${foul}`);
  console.error(`\nthe page, as it ran (${pageLog.length} line(s)):`);
  for (const line of pageLog) console.error(`  ${line}`);
  process.exit(1);
}
console.log(`\ncheck:book-reader passed${PART ? ` — part ${PART} only` : ''}`);
