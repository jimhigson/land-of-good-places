import { INK, box, dot, iconDrawing, line, shape, tube } from '../../core/icons';
import { PALETTE } from '../../core/palette';
import { playerColourCss, sharePlayerColours } from '../session/playerColours';
import type { CursorKind } from './clickIntent';

/**
 * **Every mouse cursor a player sees**, drawn in the family of
 * `core/icons.ts`: its grid, its line, its palette, and its own drawings
 * wherever it already has the right one.
 *
 * Jim, 1 January 2027: *"We should never use the standard browser pointers,
 * but stylised ones with often showing extra info drawn in our standard art
 * style."* So there are two sorts here, and one owner of both:
 *
 * - **The page's**: the arrow, the pressing hand for anything that can be
 *   pressed (it arrives with the rainbow outline, as `cursor: pointer` did:
 *   the HIGHLIGHT RULE), the caret where text is typed, the open and the
 *   closed hand for what is dragged, the aim, and "no action".
 * - **The park's**, which say what a click will do (`clickIntent.ts`): a
 *   small pointing arrow with the drawing hung on it, so the place pointed at
 *   stays exact. The arrow's tip is the hot spot, and it is where the spot on
 *   the ground is marked.
 *
 * ### How they reach the screen
 *
 * A browser draws a cursor image no bigger than 32 CSS pixels (a bigger one
 * is ignored outright), so each is made at 32 and at 64 for a sharper screen
 * and given as an `image-set`. Each is **one CSS custom property** on the
 * page, `--cursor-press` and so on ({@link cursorSheet}), and every rule that
 * wants a cursor names the property with the browser's own as what to fall
 * back on: `cursor: var(--cursor-press, pointer)`. `style.css` and the other
 * sheets do that for the page, and the same sheet that holds the properties
 * does it for the park canvas, chosen by its `data-click`; `MouseCursor`
 * writes that attribute only when the answer changes. So a mouse waggled
 * about costs no style work at all until it crosses from one kind of thing to
 * another.
 *
 * ### Whose pointer it is
 *
 * {@link setPointerBadge} draws every cursor again with a small tag under it,
 * "P1": on the screens where two children choose, and in the park with two
 * players, where the mouse is always player one's.
 */

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
const SHINE = '#fffdf8';
const SKY = hex(PALETTE.markerSky);
const PINK = hex(PALETTE.markerPink);
const YELLOW = hex(PALETTE.flowerYellow);
const WOOD = hex(PALETTE.wood);
const SKIN = hex(PALETTE.skin);

/** Every cursor there is: the page's, then the park's (every {@link CursorKind} but `plain`, which is the page's arrow). */
export type DrawnCursor = 'arrow' | 'press' | 'text' | 'grab' | 'grabbing' | 'aim' | Exclude<CursorKind, 'plain'>;

/** The side of a cursor, CSS pixels: the most a browser will draw. */
export const CURSOR_PX = 32;

/**
 * **Two legs walking**: "a click here walks her to this spot". The back leg
 * pushing off on its toe, the front one stepping out, shoes in the marker's
 * pink.
 */
const LEGS =
  tube('M10.500 3.500 8.500 10.500 4.500 15.500', 3.400, SKY) +
  shape('M1.800 15.300 6.300 17.600 5.300 20.800C3.400 21.200 1.300 19.600.8 17.500z', PINK) +
  tube('M13.500 3.500 17 10.500 16.500 17.500', 3.400, SKY) +
  shape('M14 17.200h4.800l3.400 1.900c.9.700.500 2.400-.700 2.400H14z', PINK);

/**
 * **A door with an arrow pointing into it**: "a click here takes her in".
 * The door stands open a crack on the dark of the room behind.
 */
const DOOR =
  box(9.500, 2, 12.500, 20, 1.600, INK) +
  shape('M11.500 3.800 20 2.600v18.800l-8.500-1.200z', WOOD) +
  line('M13.600 6.800 17.800 6.200v5l-4.200.4z', INK, 1) +
  dot(13.400, 13.200, 1) +
  shape('M1.200 10h5.300V6.800L12.300 12l-5.800 5.200V14H1.200z', YELLOW);

/** **A speech bubble**: "a click here talks to them". */
const SPEECH =
  shape('M4.500 3.500h15a2.500 2.500 0 0 1 2.500 2.500v8a2.500 2.500 0 0 1-2.500 2.500H12l-5.500 4.500v-4.500h-2A2.500 2.500 0 0 1 2 14V6a2.500 2.500 0 0 1 2.500-2.500z', SHINE) +
  dot(7.500, 10, 1.300) +
  dot(12, 10, 1.300) +
  dot(16.500, 10, 1.300);

/** **A ride ticket**: "a click here gets her on". */
const TICKET =
  shape('M2.500 6.500h19v3.400a2.100 2.100 0 0 0 0 4.200v3.400h-19v-3.400a2.100 2.100 0 0 0 0-4.200z', PINK) +
  line('M8.500 7.500v2M8.500 11v2M8.500 14.500v2', INK, 1.100) +
  shape('M14.500 8.300l1.200 2.500 2.700.4-2 1.900.5 2.700-2.400-1.300-2.400 1.300.5-2.700-2-1.900 2.700-.4z', YELLOW);

/**
 * **A hand pressing with one finger**: "this can be pressed". The fingertip
 * is the hot spot. On the icons' grid, like the rest.
 */
const PRESS = shape(
  'M8.500 12.500V3.800a1.900 1.900 0 0 1 3.800 0V9.800a1.800 1.800 0 0 1 3.500.400v.700a1.750 1.750 0 0 1 3.400.500v.700a1.650 1.650 0 0 1 3.200.500V16c0 4-2.800 6.500-6.800 6.500h-1.400c-2.600 0-4.200-1.100-5.600-3.300L3.200 15.300c-1-1.700 1.200-3.400 2.700-1.900z',
  SKIN,
);

/** **A hand closed on what it drags.** */
const FIST = shape(
  'M6.500 11.500a1.700 1.700 0 0 1 3.300-.500 1.700 1.700 0 0 1 3.300-.300 1.700 1.700 0 0 1 3.300.300 1.650 1.650 0 0 1 3.100.800v3.700c0 4-2.800 6.500-6.500 6.500-3 0-5-1.500-6.500-4.200l-1.500-2.800c-.8-1.600 1.200-2.900 2.300-1.700z',
  SKIN,
);

/** **The caret**, where text is typed: its middle is the hot spot. */
const CARET = tube('M12 5v14M8.500 3.500C10.500 3.500 12 4 12 5.500 12 4 13.500 3.500 15.500 3.500M8.500 20.500C10.500 20.500 12 20 12 18.500 12 20 13.500 20.500 15.500 20.500', 1.500, SHINE);

/** The little arrow each of the park's cursors points with: its tip is the hot spot. */
const ARROW = `<path d="M1.500 1.500v11.200l3.100-2.700 4.900-.3z" fill="${SHINE}"/>`;
/** The page's arrow, on its own: the same one, bigger. */
const BIG_ARROW = `<path d="M1.500 1.500v19.500l5.400-4.700 8.500-.5z" fill="${SHINE}"/>`;

/** A drawing of the icons' 24-unit grid hung below and right of the little arrow. */
const hung = (drawing: string): string => `<g transform="translate(9.500 9.500) scale(0.9)">${drawing}</g>${ARROW}`;
/** One on its own, filling the cursor. */
const alone = (drawing: string): string => `<g transform="translate(2.500 2.500) scale(1.125)">${drawing}</g>`;

interface CursorDrawing {
  /** On the cursor's own 32-unit grid. */
  readonly body: string;
  /** Where it points, in from its top-left corner. */
  readonly hotSpot: readonly [number, number];
  /** What the browser shows wherever it will not take a picture. */
  readonly fallback: 'default' | 'pointer' | 'not-allowed' | 'text' | 'grab' | 'grabbing' | 'crosshair';
}

const TIP = [2, 2] as const;
const MIDDLE = [CURSOR_PX / 2, CURSOR_PX / 2] as const;

export const CURSORS: Readonly<Record<DrawnCursor, CursorDrawing>> = {
  arrow: { body: BIG_ARROW, hotSpot: TIP, fallback: 'default' },
  // The fingertip: (10.4, 2) on the icons' grid, as {@link alone} places it.
  press: { body: alone(PRESS), hotSpot: [14, 5], fallback: 'pointer' },
  text: { body: alone(CARET), hotSpot: MIDDLE, fallback: 'text' },
  grab: { body: alone(iconDrawing('hand')), hotSpot: MIDDLE, fallback: 'grab' },
  grabbing: { body: alone(FIST), hotSpot: MIDDLE, fallback: 'grabbing' },
  aim: { body: alone(iconDrawing('aim')), hotSpot: MIDDLE, fallback: 'crosshair' },
  none: { body: alone(iconDrawing('none')), hotSpot: MIDDLE, fallback: 'not-allowed' },
  walk: { body: hung(LEGS), hotSpot: TIP, fallback: 'default' },
  door: { body: hung(DOOR), hotSpot: TIP, fallback: 'pointer' },
  talk: { body: hung(SPEECH), hotSpot: TIP, fallback: 'pointer' },
  use: { body: hung(iconDrawing('hand')), hotSpot: TIP, fallback: 'pointer' },
  ride: { body: hung(TICKET), hotSpot: TIP, fallback: 'pointer' },
  getUp: { body: hung(iconDrawing('hop')), hotSpot: TIP, fallback: 'pointer' },
  comeDown: { body: hung(iconDrawing('down')), hotSpot: TIP, fallback: 'pointer' },
  skip: { body: hung(iconDrawing('after')), hotSpot: TIP, fallback: 'pointer' },
  steer: { body: hung(iconDrawing('parachute')), hotSpot: TIP, fallback: 'pointer' },
};

export const DRAWN_CURSORS = Object.keys(CURSORS) as readonly DrawnCursor[];
/** The park's own: what the canvas's `data-click` can be. */
export const PARK_CURSORS: readonly Exclude<CursorKind, 'plain'>[] = ['none', 'walk', 'door', 'talk', 'use', 'ride', 'getUp', 'comeDown', 'skip', 'steer'];

/** Where a cursor points, CSS pixels in from its top-left corner. */
export function cursorHotSpot(kind: DrawnCursor): readonly [number, number] {
  return CURSORS[kind].hotSpot;
}

/**
 * How much of its size a cursor keeps when a tag is drawn under it
 * ({@link setPointerBadge}): it is drawn smaller **about its hot spot**, so it
 * points at the same place, and the bottom of the square is the tag's.
 */
export const BADGED_SCALE = 0.72;

/**
 * One cursor as an `<svg>` of its own, `pixels` square, on a 32-unit grid. A
 * pale rim goes round everything, so the ink line is not lost over dark grass
 * or the night. `badged`: drawn smaller, to leave room for a tag.
 */
export function cursorSvg(kind: DrawnCursor, pixels: number = CURSOR_PX, badged = false): string {
  const { body, hotSpot } = CURSORS[kind];
  const [x, y] = hotSpot;
  const placed = badged ? `<g transform="translate(${x} ${y}) scale(${BADGED_SCALE}) translate(${-x} ${-y})">${body}</g>` : body;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CURSOR_PX} ${CURSOR_PX}" width="${pixels}" height="${pixels}">` +
    `<filter id="rim" x="-10%" y="-10%" width="120%" height="120%">` +
    `<feMorphology in="SourceAlpha" operator="dilate" radius="0.9" result="fat"/>` +
    `<feFlood flood-color="${SHINE}"/><feComposite in2="fat" operator="in"/>` +
    `<feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>` +
    `<g filter="url(#rim)" stroke="${INK}" stroke-width="1.600" stroke-linejoin="round" stroke-linecap="round">${placed}</g></svg>`
  );
}

/** A cursor's picture at both sizes, as URLs a style sheet can name; or one URL that is sharp at any size. */
export type CursorPictures = { readonly one: string; readonly two: string } | { readonly any: string };

/** The custom property a cursor is: `--cursor-press`, `--cursor-come-down`. */
export function cursorProperty(kind: DrawnCursor): string {
  return `--cursor-${kind.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
}

/** What a rule writes to show a cursor: the property, and the browser's own where there is none. */
export function cursorValue(kind: DrawnCursor): string {
  return `var(${cursorProperty(kind)},${CURSORS[kind].fallback})`;
}

/**
 * **The style sheet**: a custom property for each cursor that has a picture,
 * and for the park canvas (`selector`) the rule that shows each of the park's
 * while it carries `data-click="<kind>"`.
 *
 * `imageSet`: the browser takes an `image-set` for a cursor, so it is given
 * both sizes; one that does not is given the smaller. A property cannot carry
 * two tries the way two declarations can, so this is asked once, of the
 * browser (`CSS.supports`).
 */
export function cursorSheet(selector: string, pictures: Partial<Record<DrawnCursor, CursorPictures>>, imageSet = true): string {
  let css = ':root{';
  for (const kind of DRAWN_CURSORS) {
    const picture = pictures[kind];
    if (!picture) continue;
    const [x, y] = cursorHotSpot(kind);
    const image = 'any' in picture ? `url("${picture.any}")` : imageSet ? `image-set(url("${picture.one}") 1x,url("${picture.two}") 2x)` : `url("${picture.one}")`;
    css += `${cursorProperty(kind)}:${image} ${x} ${y},${CURSORS[kind].fallback};`;
  }
  css += '}\n';
  for (const kind of PARK_CURSORS) css += `${selector}[data-click='${kind}']{cursor:${cursorValue(kind)};}\n`;
  return css;
}

/** Who {@link MouseCursor} writes to: the park canvas, or a stand-in for a test. */
export interface CursorTarget {
  readonly dataset: { click?: string };
}

/**
 * **Which cursor the park canvas shows.** Told every frame, and writes the
 * canvas's `data-click` only when the answer is a different one: an attribute
 * written is a style recalculation, and a frame has 8.3 ms.
 */
export class MouseCursor {
  private readonly target: CursorTarget;
  private shown: CursorKind = 'plain';

  constructor(target: CursorTarget) {
    this.target = target;
  }

  /** What is showing. */
  get kind(): CursorKind {
    return this.shown;
  }

  show(kind: CursorKind): void {
    if (kind === this.shown) return;
    this.shown = kind;
    if (kind === 'plain') delete this.target.dataset.click;
    else this.target.dataset.click = kind;
  }
}

/** A small tag under every cursor, saying whose it is. */
export interface PointerBadge {
  /** Two or three characters: "P1". More will not be read at this size. */
  readonly text: string;
  /** The tag's colour, as CSS. */
  readonly colour: string;
}

/** Player `index`'s tag (player one is 0): "P1", "P2", each in her own colour (`session/playerColours.ts`). */
export function playerBadge(index: number): PointerBadge {
  return { text: `P${index + 1}`, colour: playerColourCss(index) };
}

/** The park canvas's id (`index.html`), for the rules that go by its `data-click`. */
const CANVAS = 'canvas#game-canvas';

let sheet: HTMLStyleElement | null = null;
let badge: PointerBadge | null = null;
/** Counts the drawings asked for: one that finishes after a later one was asked for is thrown away. */
let asked = 0;

/**
 * **Puts the cursors in the page.** At once as the drawings themselves, which
 * a browser can show without waiting, and again as pictures at both sizes
 * when those have been made. Once, as early as the page has a script
 * (`bootstrap.ts`); asking again does nothing.
 */
export function installCursors(): void {
  if (typeof document === 'undefined' || sheet) return;
  // Each player's colour, for every sheet that draws in one: before any screen is up.
  sharePlayerColours();
  sheet = document.createElement('style');
  sheet.dataset.cursors = 'drawn';
  const drawn: Partial<Record<DrawnCursor, CursorPictures>> = {};
  for (const kind of DRAWN_CURSORS) drawn[kind] = { any: svgUrl(kind, CURSOR_PX, false) };
  sheet.textContent = cursorSheet(CANVAS, drawn);
  document.head.append(sheet);
  redraw();
}

/**
 * **Whose pointer it is**: every cursor is drawn again with `tag` under it,
 * or without one for `null`. For the screens where two children choose
 * (`setPointerBadge(playerBadge(1))`), and the park with two players.
 */
export function setPointerBadge(tag: PointerBadge | null): void {
  if (tag?.text === badge?.text && tag?.colour === badge?.colour) return;
  badge = tag;
  if (sheet) redraw();
}

/** The tag being shown, or null. */
export function pointerBadge(): PointerBadge | null {
  return badge;
}

function redraw(): void {
  asked += 1;
  const mine = asked;
  const tag = badge;
  void drawCursorPictures(tag).then((pictures) => {
    if (mine !== asked || !sheet) return;
    sheet.textContent = cursorSheet(CANVAS, pictures, imageSetCursors());
    sheet.dataset.cursors = tag ? `pictures ${tag.text}` : 'pictures';
  });
}

/** Does this browser take an `image-set` for a cursor? */
function imageSetCursors(): boolean {
  return typeof CSS !== 'undefined' && CSS.supports('cursor', 'image-set(url("a.png") 1x, url("b.png") 2x) 0 0, auto');
}

const svgUrl = (kind: DrawnCursor, pixels: number, badged: boolean): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cursorSvg(kind, pixels, badged))}`;

/** Every cursor drawn to a picture at 32 and at 64 pixels, with `tag` under each if there is one. One it cannot draw is left out, and keeps the browser's own. */
export async function drawCursorPictures(tag: PointerBadge | null = null): Promise<Partial<Record<DrawnCursor, CursorPictures>>> {
  const pictures: Partial<Record<DrawnCursor, CursorPictures>> = {};
  const font = tag ? await badgeFont() : '';
  await Promise.all(
    DRAWN_CURSORS.map(async (kind) => {
      const [one, two] = await Promise.all([picture(kind, CURSOR_PX, tag, font), picture(kind, CURSOR_PX * 2, tag, font)]);
      if (one !== null && two !== null) pictures[kind] = { one, two };
    }),
  );
  return pictures;
}

/** The game's own lettering (`--lgp-font`), once the page has it to draw with. */
async function badgeFont(): Promise<string> {
  const family = getComputedStyle(document.documentElement).getPropertyValue('--lgp-font').trim() || 'sans-serif';
  try {
    await document.fonts.load(`800 16px ${family}`, 'P1');
  } catch {
    // Drawn in whatever the page falls back to.
  }
  return family;
}

/** The tag's box on the cursor's 32-unit grid: along the bottom, from the left. */
const BADGE = { x: 0.8, y: 21.6, height: 9.6, pad: 2.2, text: 8.6 } as const;

function picture(kind: DrawnCursor, pixels: number, tag: PointerBadge | null, font: string): Promise<string | null> {
  return new Promise((done) => {
    const image = new Image();
    image.addEventListener('error', () => done(null), { once: true });
    image.addEventListener(
      'load',
      () => {
        const canvas = document.createElement('canvas');
        canvas.width = pixels;
        canvas.height = pixels;
        const context = canvas.getContext('2d');
        if (!context) {
          done(null);
          return;
        }
        context.drawImage(image, 0, 0, pixels, pixels);
        if (tag) drawBadge(context, pixels / CURSOR_PX, tag, font);
        done(canvas.toDataURL('image/png'));
      },
      { once: true },
    );
    image.src = svgUrl(kind, pixels, tag !== null);
  });
}

/** The tag: a pill in the player's colour with the family's ink line and pale rim, and its letters in ink. */
function drawBadge(context: CanvasRenderingContext2D, scale: number, tag: PointerBadge, font: string): void {
  context.save();
  context.scale(scale, scale);
  context.font = `800 ${BADGE.text}px ${font}`;
  context.textBaseline = 'middle';
  const width = Math.min(CURSOR_PX - 2 * BADGE.x, context.measureText(tag.text).width + 2 * BADGE.pad);
  const pill = (grow: number): void => {
    context.beginPath();
    context.roundRect(BADGE.x - grow, BADGE.y - grow, width + 2 * grow, BADGE.height + 2 * grow, BADGE.height / 2 + grow);
  };
  pill(0.8);
  context.fillStyle = SHINE;
  context.fill();
  pill(0);
  context.fillStyle = tag.colour;
  context.fill();
  context.lineWidth = 1.1;
  context.strokeStyle = INK;
  context.stroke();
  context.fillStyle = INK;
  context.fillText(tag.text, BADGE.x + BADGE.pad, BADGE.y + BADGE.height / 2 + 0.5, width - 2 * BADGE.pad);
  context.restore();
}
