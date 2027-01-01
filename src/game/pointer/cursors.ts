import { INK, box, dot, iconDrawing, line, shape, tube } from '../../core/icons';
import { PALETTE } from '../../core/palette';
import type { CursorKind } from './clickIntent';

/**
 * **The mouse cursors that say what a click will do** (Jim, 1 January 2027).
 * One drawing for each {@link CursorKind} but `plain`, in the family of
 * `core/icons.ts`: its grid, its line, its palette, and its own drawings
 * wherever it already has the right one.
 *
 * A cursor is a small pointing arrow with the drawing hung on it, so the
 * place pointed at stays exact: the arrow's tip is the hot spot, and it is
 * where the spot on the ground is marked. Only "no action" is the sign on its
 * own, with its middle as the hot spot, as the browsers' own is.
 *
 * ### How they reach the screen
 *
 * A browser draws a cursor image no bigger than 32 CSS pixels (a bigger one
 * is ignored outright), so each is made at 32 and at 64 for a sharper screen
 * and given as an `image-set`. They are rules in one style sheet, on the park
 * canvas alone, chosen by its `data-click` ({@link cursorCss});
 * `MouseCursor` writes that attribute only when the answer changes. So a
 * mouse waggled about costs no style work at all until it crosses from one
 * kind of thing to another, and the HUD's buttons keep the HIGHLIGHT RULE's
 * own `cursor: pointer` (`style.css`), which these rules cannot reach.
 */

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
const SHINE = '#fffdf8';
const SKY = hex(PALETTE.markerSky);
const PINK = hex(PALETTE.markerPink);
const YELLOW = hex(PALETTE.flowerYellow);
const WOOD = hex(PALETTE.wood);

/** Every cursor that is a drawing. */
export type DrawnCursor = Exclude<CursorKind, 'plain'>;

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

/** The little arrow every cursor but "no action" points with: its tip is the hot spot. */
const ARROW = `<path d="M1.500 1.500v11.200l3.100-2.700 4.900-.3z" fill="${SHINE}"/>`;

interface CursorDrawing {
  /** On the icons' 24-unit grid. */
  readonly drawing: string;
  /** With the pointing arrow, and the drawing hung below and right of it. Without: the drawing alone, its middle the hot spot. */
  readonly arrow: boolean;
  /** What the browser shows until the picture is made, and wherever it will not take one. */
  readonly fallback: 'default' | 'pointer' | 'not-allowed';
}

export const CURSORS: Readonly<Record<DrawnCursor, CursorDrawing>> = {
  walk: { drawing: LEGS, arrow: true, fallback: 'default' },
  door: { drawing: DOOR, arrow: true, fallback: 'pointer' },
  talk: { drawing: SPEECH, arrow: true, fallback: 'pointer' },
  use: { drawing: iconDrawing('hand'), arrow: true, fallback: 'pointer' },
  ride: { drawing: TICKET, arrow: true, fallback: 'pointer' },
  getUp: { drawing: iconDrawing('hop'), arrow: true, fallback: 'pointer' },
  comeDown: { drawing: iconDrawing('down'), arrow: true, fallback: 'pointer' },
  skip: { drawing: iconDrawing('after'), arrow: true, fallback: 'pointer' },
  steer: { drawing: iconDrawing('parachute'), arrow: true, fallback: 'pointer' },
  none: { drawing: iconDrawing('none'), arrow: false, fallback: 'not-allowed' },
};

export const DRAWN_CURSORS = Object.keys(CURSORS) as readonly DrawnCursor[];

/** Where a cursor points, CSS pixels in from its top-left corner. */
export function cursorHotSpot(kind: DrawnCursor): readonly [number, number] {
  return CURSORS[kind].arrow ? [2, 2] : [CURSOR_PX / 2, CURSOR_PX / 2];
}

/**
 * One cursor as an `<svg>` of its own, `pixels` square. On a 32-unit grid:
 * the arrow in the top-left corner and the drawing, at 22 of its 24 units,
 * below and right of it. A pale rim goes round everything, so the ink line
 * is not lost over dark grass or the night.
 */
export function cursorSvg(kind: DrawnCursor, pixels: number = CURSOR_PX): string {
  const { drawing, arrow } = CURSORS[kind];
  const placed = arrow ? `<g transform="translate(9.500 9.500) scale(0.9)">${drawing}</g>${ARROW}` : `<g transform="translate(2.500 2.500) scale(1.125)">${drawing}</g>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CURSOR_PX} ${CURSOR_PX}" width="${pixels}" height="${pixels}">` +
    `<filter id="rim" x="-10%" y="-10%" width="120%" height="120%">` +
    `<feMorphology in="SourceAlpha" operator="dilate" radius="0.9" result="fat"/>` +
    `<feFlood flood-color="${SHINE}"/><feComposite in2="fat" operator="in"/>` +
    `<feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>` +
    `<g filter="url(#rim)" stroke="${INK}" stroke-width="1.600" stroke-linejoin="round" stroke-linecap="round">${placed}</g></svg>`
  );
}

/** A cursor's picture at both sizes, as URLs a style sheet can name. */
export interface CursorPictures {
  readonly one: string;
  readonly two: string;
}

/**
 * **The style sheet**: for each cursor, the rule that shows it while the
 * element `selector` names carries `data-click="<kind>"`. A kind with no
 * picture yet gets its fallback alone. Two declarations where there is a
 * picture, the plain one first: a browser that does not know `image-set` in
 * a cursor drops the second and keeps the first.
 */
export function cursorCss(selector: string, pictures: Partial<Record<DrawnCursor, CursorPictures>>): string {
  let css = '';
  for (const kind of DRAWN_CURSORS) {
    const { fallback } = CURSORS[kind];
    const picture = pictures[kind];
    const [x, y] = cursorHotSpot(kind);
    css += `${selector}[data-click='${kind}']{`;
    if (picture) {
      css += `cursor:url("${picture.one}") ${x} ${y},${fallback};`;
      css += `cursor:image-set(url("${picture.one}") 1x,url("${picture.two}") 2x) ${x} ${y},${fallback};`;
    } else css += `cursor:${fallback};`;
    css += '}\n';
  }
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

/**
 * Puts the cursors' style sheet in the page, for the canvas with this `id`:
 * at once with each kind's fallback, so "no action" is the browser's own sign
 * from the first frame, and again with the pictures when they have been made
 * ({@link drawCursorPictures}). Once; it is never taken out.
 */
export function installCursors(canvasId: string): void {
  if (typeof document === 'undefined') return;
  // `canvas#id`: one more than `#game-canvas[data-hover]`'s own weight in `style.css`, whichever sheet comes last.
  const selector = `canvas#${canvasId}`;
  const sheet = document.createElement('style');
  sheet.dataset.cursors = 'true';
  sheet.textContent = cursorCss(selector, {});
  document.head.append(sheet);
  void drawCursorPictures().then((pictures) => {
    sheet.textContent = cursorCss(selector, pictures);
  });
}

/** Every cursor drawn to a picture at 32 and at 64 pixels. One it cannot draw is left out, and keeps its fallback. */
export async function drawCursorPictures(): Promise<Partial<Record<DrawnCursor, CursorPictures>>> {
  const pictures: Partial<Record<DrawnCursor, CursorPictures>> = {};
  await Promise.all(
    DRAWN_CURSORS.map(async (kind) => {
      const [one, two] = await Promise.all([picture(kind, CURSOR_PX), picture(kind, CURSOR_PX * 2)]);
      if (one !== null && two !== null) pictures[kind] = { one, two };
    }),
  );
  return pictures;
}

function picture(kind: DrawnCursor, pixels: number): Promise<string | null> {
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
        done(canvas.toDataURL('image/png'));
      },
      { once: true },
    );
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cursorSvg(kind, pixels))}`;
  });
}
