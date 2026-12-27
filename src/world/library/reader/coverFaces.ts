import type { CanvasTexture } from 'three';
import { ART } from '../../../art/style/artPalette';
import { hexToCss, PALETTE } from '../../../core/palette';
import type { LibraryBook } from '../books';
import { COVER_DRAWING, DRAWINGS } from '../longBooks/trollLayout';
import { drawHeart, fitText, font, mix, pageTexture, wrap } from './pageFaces';
import { PAGE_CANVAS_WIDTH } from './pageGeometry';

/**
 * **What is printed on the outside of a book's covers.** The library's own
 * books wear the cover they show on the shelf (`scripts/lib/coverSheetPage.ts`):
 * the picture from their title page, cut out and big, on a pale oval on the
 * cover's colour, with the title over it. The long book wears its author's.
 */
export const COVER_CANVAS_WIDTH = PAGE_CANVAS_WIDTH;

/** What a cover was painted with, for the checks to read. */
export interface PaintedCover {
  readonly texture: CanvasTexture;
  /** The title's letters, canvas pixels; 0 where there is none, or the author drew it. */
  readonly fontPx: number;
  readonly lines: readonly string[];
  readonly floor: number;
}

export interface CoverRequest {
  readonly book: LibraryBook;
  readonly which: 'front' | 'back';
  /** Its height for its width. */
  readonly aspect: number;
  readonly minFontPx: number;
  /** The book's own picture on nothing at all; not asked for by the long book. */
  readonly picture: () => HTMLCanvasElement;
  /** One of the author's drawings, or null while it is on its way. */
  readonly drawing: (file: string) => HTMLImageElement | null;
}

export function paintCover(request: CoverRequest): PaintedCover {
  const { book, which, aspect, minFontPx } = request;
  const canvas = document.createElement('canvas');
  const w = (canvas.width = COVER_CANVAS_WIDTH);
  const h = (canvas.height = Math.round(w * aspect));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('coverFaces: no 2D context to paint a cover into.');
  ctx.imageSmoothingQuality = 'high';
  const cover = PALETTE[book.cover];
  ctx.fillStyle = hexToCss(cover);
  ctx.fillRect(0, 0, w, h);
  const lines = book.long ? paintAuthors(ctx, w, h, which, request.drawing) : which === 'front' ? paintFront(ctx, w, h, request, cover) : paintBack(ctx, w, h, request, cover);
  const texture = pageTexture(canvas, `book:${book.id}:${which}`);
  return { texture, ...lines, floor: minFontPx };
}

type Lines = Pick<PaintedCover, 'fontPx' | 'lines'>;
const NO_LINES: Lines = { fontPx: 0, lines: [] };

/** The author's own cover, whole: what it lacks in width is its own edges drawn out. On the back, his troll. */
function paintAuthors(ctx: CanvasRenderingContext2D, w: number, h: number, which: 'front' | 'back', drawing: CoverRequest['drawing']): Lines {
  const front = drawing(COVER_DRAWING.file);
  if (front) {
    const [iw, ih] = [front.naturalWidth, front.naturalHeight];
    const wide = which === 'front' ? (iw * h) / ih : 0;
    const left = (w - wide) / 2;
    ctx.drawImage(front, 1, 0, 2, ih, 0, 0, w / 2 + 1, h);
    ctx.drawImage(front, iw - 3, 0, 2, ih, w / 2, 0, w / 2, h);
    if (which === 'front') ctx.drawImage(front, left, 0, wide, h);
  }
  if (which === 'front') return NO_LINES;
  const troll = DRAWINGS.find((spot) => spot.file === 'ch1-troll')!;
  const [tw, th] = troll.size;
  const scale = (w * 0.56) / tw;
  oval(ctx, w / 2, h * 0.47, w * 0.4, h * 0.2, PALETTE.signBoard);
  const image = drawing(troll.file);
  if (image) {
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(image, (w - tw * scale) / 2, h * 0.47 - (th * scale) / 2, tw * scale, th * scale);
    ctx.globalCompositeOperation = 'source-over';
  }
  return NO_LINES;
}

function paintFront(ctx: CanvasRenderingContext2D, w: number, h: number, request: CoverRequest, cover: number): Lines {
  const room = w * 0.84;
  const fit = fitText(ctx, request.book.title, request.minFontPx * 2.4, request.minFontPx, room, h * 0.26, 1.1);
  ctx.font = font(fit.px);
  const lines = wrap(ctx, request.book.title, room);
  const step = fit.px * 1.1;
  const top = h * 0.06;
  ctx.fillStyle = hexToCss(PALETTE.ink);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, index) => ctx.fillText(line, w / 2, top + step * (index + 0.5)));
  const under = top + lines.length * step + h * 0.035;
  const foot = h * 0.95;
  const middle = (under + foot) / 2;
  oval(ctx, w / 2, middle, w * 0.44, (foot - under) / 2, pale(cover));
  paintCutOut(ctx, request.picture(), w / 2, middle, w * 0.86, (foot - under) * 0.96);
  return { fontPx: fit.px, lines };
}

function paintBack(ctx: CanvasRenderingContext2D, w: number, h: number, request: CoverRequest, cover: number): Lines {
  oval(ctx, w / 2, h * 0.45, w * 0.27, h * 0.19, pale(cover));
  paintCutOut(ctx, request.picture(), w / 2, h * 0.45, w * 0.44, h * 0.32);
  for (const side of [-1, 0, 1]) drawHeart(ctx, w / 2 + side * w * 0.1, h * (0.75 + Math.abs(side) * -0.012), w * 0.026, pale(cover));
  return NO_LINES;
}

const pale = (cover: number): number => mix(cover, ART.cream, 0.82);

function oval(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, colour: number): void {
  ctx.fillStyle = hexToCss(colour);
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Draws only what there is of a picture, as big as it goes in a box round (x, y). */
function paintCutOut(ctx: CanvasRenderingContext2D, picture: HTMLCanvasElement, x: number, y: number, w: number, h: number): void {
  const box = drawnBox(picture);
  if (!box) return;
  const scale = Math.min(w / box.w, h / box.h);
  ctx.drawImage(picture, box.x, box.y, box.w, box.h, x - (box.w * scale) / 2, y - (box.h * scale) / 2, box.w * scale, box.h * scale);
}

function drawnBox(canvas: HTMLCanvasElement): { x: number; y: number; w: number; h: number } | null {
  const { width, height } = canvas;
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      if (pixels[(y * width + x) * 4 + 3]! < 40) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return right < 0 ? null : { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}
