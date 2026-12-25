import { ICON_LINE_EM, INK } from '../core/icons';

/**
 * **The one outline round every picture of a model shown as an icon** — Jim,
 * 25 December 2026: *"When showing renders as icons, make them outlined in black
 * only to match the icons, with the outline at the same line thickness"*.
 *
 * The drawn icons' own ink (`core/icons.ts`' `INK`), round the outside of the
 * model's silhouette and nowhere else, as thick **on screen** as a drawn icon's
 * line. A model's own dark edge is left off the picture first (`modelIcon.ts`),
 * so there is one line and not two.
 *
 * How thick that is in the picture's own pixels depends on the size it is shown
 * at, so it is always worked out from that: {@link outlinedForEm} for a picture
 * that scales with the text round it, as the drawn icons do, and
 * {@link OutlinedPicture} for one a canvas draws at any size it likes. The
 * Cute-o-dex's shelf, whose things are live models rather than pictures, has the
 * same line in 3D (`inkHull.ts`).
 */

/** A picture's longer side in the page, in `em`: `.thing-icon`'s box in `style.css`. */
export const PICTURE_EM = 1.25;

/** Paints `picture`'s silhouette, `radius` pixels bigger all round, in ink, then the picture on it. The margin is `pad`. */
function paintOutlined(into: HTMLCanvasElement, picture: HTMLCanvasElement, radius: number, pad: number): void {
  const { width, height } = picture;
  const [w, h] = [width + pad * 2, height + pad * 2];
  into.width = w;
  into.height = h;
  const half = scratch(0, w, h);
  const out = context(into);
  // A disc is two discs of half its radius, one round the other: two short
  // rings of copies fill it, where one ring would leave thin things hollow.
  stamp(half, picture, pad, radius / 2);
  stamp(out, half.canvas, 0, radius / 2);
  out.globalCompositeOperation = 'source-in';
  out.fillStyle = INK;
  out.fillRect(0, 0, w, h);
  out.globalCompositeOperation = 'source-over';
  out.drawImage(picture, pad, pad);
}

const COPIES = 16;

function stamp(ctx: CanvasRenderingContext2D, picture: HTMLCanvasElement, at: number, radius: number): void {
  ctx.drawImage(picture, at, at);
  for (let i = 0; i < COPIES; i += 1) {
    const angle = (i / COPIES) * Math.PI * 2;
    ctx.drawImage(picture, at + Math.cos(angle) * radius, at + Math.sin(angle) * radius);
  }
}

const scratches: CanvasRenderingContext2D[] = [];

/** A cleared canvas, used again for every picture. */
function scratch(index: number, width: number, height: number): CanvasRenderingContext2D {
  const ctx = (scratches[index] ??= context(document.createElement('canvas')));
  ctx.canvas.width = width;
  ctx.canvas.height = height;
  return ctx;
}

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('inkOutline: 2D canvas context unavailable');
  return ctx;
}

/**
 * `picture` outlined, to be shown with its longer side `boxEm` of the text round
 * it. The line is then a drawn icon's at that text size, whatever size that is.
 */
export function outlinedForEm(picture: HTMLCanvasElement, boxEm: number = PICTURE_EM): HTMLCanvasElement {
  // The line is part of the outlined picture's own longer side, both ends of it.
  const share = ICON_LINE_EM / boxEm;
  const radius = (share * Math.max(picture.width, picture.height)) / (1 - 2 * share);
  const out = document.createElement('canvas');
  paintOutlined(out, picture, radius, Math.ceil(radius));
  return out;
}

/** The line is drawn again once it would be this much too thick or too thin: a hair, under a tenth of a pixel. */
const LINE_STEP = 1.06;

/**
 * **A picture a canvas draws at any size, with a line that does not change.**
 * The outline is made for the size it is asked for, and made again only when
 * that has changed enough to see.
 */
export class OutlinedPicture {
  private readonly picture: HTMLCanvasElement;
  private readonly outlined = document.createElement('canvas');
  private radius = 0;

  constructor(picture: HTMLCanvasElement) {
    this.picture = picture;
  }

  /** Draws the picture into `(left, top, width, height)`, its line `line` thick round the outside of that. */
  draw(ctx: CanvasRenderingContext2D, left: number, top: number, width: number, height: number, line: number): void {
    const scale = this.picture.width / width;
    const radius = line * scale;
    if (radius > this.radius * LINE_STEP || radius < this.radius / LINE_STEP) {
      this.radius = radius;
      paintOutlined(this.outlined, this.picture, radius, Math.ceil(radius));
    }
    const pad = Math.ceil(this.radius) / scale;
    ctx.drawImage(this.outlined, left - pad, top - pad, width + pad * 2, height + pad * 2);
  }
}
