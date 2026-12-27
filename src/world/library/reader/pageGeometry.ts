/**
 * **Where things go on a painted page** — the page canvas, its margins, the
 * picture box and the chapter page's layout numbers, in canvas pixels. The one
 * owner: `pageFaces.ts` paints with them, `pagePictures.ts` renders pictures at
 * the picture box's size, and `check:book-reader` measures every painted page
 * against them from outside. A leaf with no imports, so a Node check can read
 * it without loading three.js or a single model.
 */

/** The page canvas. 3:4, the shape of a page (`READER_PAGE_WIDTH` × `READER_PAGE_HEIGHT`). */
export const PAGE_CANVAS_WIDTH = 768;
export const PAGE_CANVAS_HEIGHT = 1024;

/** Width and height of a rendered picture, in pixels. 7:6 — the shape of the picture box on a page. */
export const PICTURE_WIDTH = 672;
export const PICTURE_HEIGHT = 576;

/** The page's margins: either side (the picture box's own), above the picture, below the words. */
export const PAGE_MARGIN_X = (PAGE_CANVAS_WIDTH - PICTURE_WIDTH) / 2;
export const PAGE_MARGIN_TOP = 56;
export const PAGE_MARGIN_BOTTOM = 52;

/** Between the picture and the words. */
export const PAGE_GAP = 34;

/** Where the paper's cover-coloured frame is drawn: inset from the edge, and its stroke's width. */
export const PAGE_FRAME_INSET = 22;
export const PAGE_FRAME_STROKE = 6;

/**
 * **The least a picture book's page (or any title page) draws its picture**,
 * against its full size.
 */
export const MIN_PICTURE_SCALE = 0.4;

/**
 * **The least a chapter page draws its picture.** Smaller than a picture
 * book's: on a chapter page the paragraph is the point, and on the smallest
 * phone held upright a forty-word page set in a wide fallback font needs the
 * room (measured: at the 375 x 667 floor, in type a third wider than this
 * Mac's, every book still fits). A smaller picture beats asking her to turn a
 * phone that is already upright. A chapter page that would need less still
 * does not fit (`pageFaces.ts`'s `chapterLayout`).
 */
export const CHAPTER_MIN_PICTURE_SCALE = 0.24;

/**
 * **A chapter page's paragraph**, against the floor: it starts this much
 * bigger and comes down to the floor before the picture gives way. A
 * picture book's one sentence starts at 1.55; a paragraph is many lines, and
 * every line it saves is picture kept.
 */
export const CHAPTER_DESIGN_SCALE = 1.2;

/**
 * A chapter page's leading, as a multiple of the font size: the picture books'
 * own 1.2. A looser 1.25 was tried and measured out: it cost a forty-word page
 * a whole line on a small phone held upright, and with a wide fallback font
 * that was the line that stopped the page fitting.
 */
export const CHAPTER_LINE_HEIGHT = 1.2;

/**
 * The tallest the long book's page grows on a tall screen with room to spare,
 * canvas pixels: a printed novel's shape, and its cover's drawing still fills it.
 */
export const TALLEST_PAGE = 1184;

/** Which side of the open book a page is on. */
export type PageSide = 'left' | 'right';

/** A page's margins, canvas pixels: where its words and pictures stop, and where its small lines go. */
export interface PageMargins {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  /** The middle of the running head's line, and of the page number's. */
  readonly headY: number;
  readonly numberY: number;
}

/** Between a page number and a picture book's frame. */
const NUMBER_CLEAR = 5;

/**
 * **The margins of a page whose least letters are `floor`.** A page of a book
 * with chapters is a printed novel's: narrowest at the spine, wider at the top
 * and the outside, widest at the foot, with the running head and the number
 * out in them, away from the spine. The smaller the screen, the bigger `floor` is against the page,
 * and the closer they draw in. A picture book keeps its frame, and its number
 * is a line of its own inside the frame's foot. The long book's page may be
 * taller than the others' ({@link TALLEST_PAGE}): `height`, canvas pixels.
 */
export function pageMargins(kind: 'picture' | 'chapter' | 'long', side: PageSide, floor: number, height = PAGE_CANVAS_HEIGHT): PageMargins {
  const sides = (inner: number, outer: number): { left: number; right: number } =>
    side === 'left' ? { left: outer, right: inner } : { left: inner, right: outer };
  if (kind === 'picture') {
    const foot = PAGE_FRAME_INSET + PAGE_FRAME_STROKE / 2 + NUMBER_CLEAR;
    return {
      ...sides(PAGE_MARGIN_X, PAGE_MARGIN_X),
      top: PAGE_MARGIN_TOP,
      bottom: Math.max(PAGE_MARGIN_BOTTOM, Math.ceil(foot + floor * 1.1)),
      headY: 0,
      numberY: height - foot - floor / 2,
    };
  }
  // A laptop or a tablet; a phone upright; a phone on its side.
  const room = floor <= 38
    ? { inner: 68, outer: 102, edge: 52, foot: kind === 'long' ? 84 : 66, clear: 0.9, long: 2 }
    : floor <= 54
      ? kind === 'long'
        ? { inner: 48, outer: 66, edge: 40, foot: 52, clear: 0.6, long: 1.5 }
        : { inner: 46, outer: 52, edge: 30, foot: 30, clear: 0.25, long: 0 }
      : { inner: 44, outer: 56, edge: 26, foot: 28, clear: 0.3, long: 0.75 };
  // Between the words and the head and the number; more in the long book.
  const clear = kind === 'long' ? room.long : room.clear;
  return {
    ...sides(room.inner, room.outer),
    top: Math.round(kind === 'long' ? room.edge + floor * (1 + clear) : room.edge * 1.3),
    bottom: Math.round(room.foot + floor * (1 + clear)),
    headY: room.edge + floor / 2,
    numberY: height - room.foot - floor / 2,
  };
}

/** The number on the page that is face `index` of a book: the front cover is 1, so left is even and right is odd. */
export const pageNumber = (index: number): number => index + 2;
