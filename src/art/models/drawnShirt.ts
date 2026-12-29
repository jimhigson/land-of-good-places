import { PALETTE } from '../../core/palette';
import { BARE, DRAWING_H, DRAWING_W, type Drawing } from '../../state/shirtDrawing';
import { ART } from '../style/artPalette';
import { KID_SKIN_TONES } from './kid';

/**
 * **What her own T-shirt is printed with**: the colours she draws in, where the
 * drawing goes on her body, and the drawing made smooth. `shirts.ts` prints it,
 * and the drawing screen (`src/drawShirt/`) shows it, from this one place, so
 * what she draws is what she wears.
 */

/** The part of her front that is drawn on, in body metres: this wide, from here down. All of it that shows. */
export const DRAWN = { wide: 0.52, top: 0.705, high: 0.26 } as const;

export interface DrawingColour {
  readonly colour: number;
  readonly label: string;
}

let colours: readonly DrawingColour[] | null = null;

/**
 * **Every colour there is to draw with. Number `i + 1` in a drawing is the one
 * at `i`, and drawings are in saves**: never move one or take one away. A new
 * one goes at the end, up to `MOST_COLOURS`. `COLOUR_ROWS` in the drawing
 * screen says how they are laid out.
 */
export function drawingColours(): readonly DrawingColour[] {
  return (colours ??= [
    { colour: PALETTE.ink, label: 'Plum' },
    { colour: ART.shine, label: 'White' },
    { colour: PALETTE.stoneGrey, label: 'Grey' },
    { colour: PALETTE.stoneGreyDark, label: 'Dark grey' },
    { colour: PALETTE.remoteBlack, label: 'Black' },
    { colour: ART.arsenalRed, label: 'Red' },
    { colour: PALETTE.flowerRed, label: 'Coral' },
    { colour: PALETTE.markerPink, label: 'Pink' },
    { colour: PALETTE.blossomPink, label: 'Pale pink' },
    { colour: ART.castleTapestry, label: 'Rose' },
    { colour: PALETTE.keebBoingBoot, label: 'Orange' },
    { colour: ART.ripikaYellow, label: 'Yellow' },
    { colour: PALETTE.keebSparkPale, label: 'Pale yellow' },
    { colour: PALETTE.keebLeafLight, label: 'Lime' },
    { colour: PALETTE.leafMid, label: 'Green' },
    { colour: PALETTE.leafDeep, label: 'Dark green' },
    { colour: PALETTE.markerMint, label: 'Mint' },
    { colour: PALETTE.markerSky, label: 'Sky' },
    { colour: ART.trainBlue, label: 'Blue' },
    { colour: PALETTE.keebSparkBoot, label: 'Dark blue' },
    { colour: PALETTE.markerLilac, label: 'Lilac' },
    { colour: PALETTE.keebBoingEar, label: 'Purple' },
    ...[0, 2, 3, 4, 5, 6].map((tone) => KID_SKIN_TONES[tone]!),
  ]);
}

/** Pixels to a square each way, on her shirt and on the screen. */
export const DRAWN_SCALE = 4;

/** A part of the drawing, in squares. */
export interface Patch {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
export const WHOLE: Patch = { x: 0, y: 0, w: DRAWING_W, h: DRAWING_H };

/**
 * Paints `patch` of a drawing on a canvas {@link DRAWN_SCALE} times its size.
 * Not as squares: each pixel is the colour that has most of the four squares
 * round it, with a soft edge a pixel or two wide, so a line has smooth sides.
 */
export function paintDrawing(ctx: CanvasRenderingContext2D, drawing: Drawing, patch: Patch = WHOLE): void {
  const table = drawingColours();
  const image = ctx.createImageData(patch.w * DRAWN_SCALE, patch.h * DRAWN_SCALE);
  const out = image.data;
  const heap = [0, 0, 0, 0];
  let to = 0;
  for (let py = 0; py < image.height; py += 1) {
    const v = patch.y + (py + 0.5) / DRAWN_SCALE - 0.5;
    const top = Math.floor(v);
    const down = v - top;
    const row0 = Math.max(0, top) * DRAWING_W;
    const row1 = Math.min(DRAWING_H - 1, top + 1) * DRAWING_W;
    for (let px = 0; px < image.width; px += 1, to += 4) {
      const u = patch.x + (px + 0.5) / DRAWN_SCALE - 0.5;
      const left = Math.floor(u);
      const x0 = Math.max(0, left);
      const x1 = Math.min(DRAWING_W - 1, left + 1);
      const a = drawing[row0 + x0]!;
      const b = drawing[row0 + x1]!;
      const c = drawing[row1 + x0]!;
      const d = drawing[row1 + x1]!;
      if (a === b && a === c && a === d) {
        if (a !== BARE) put(out, to, table[a - 1]!.colour);
        continue;
      }
      const across = u - left;
      heap[0] = (1 - across) * (1 - down);
      heap[1] = across * (1 - down);
      heap[2] = (1 - across) * down;
      heap[3] = across * down;
      // Each colour's share goes to the first square that has it.
      if (b === a) take(heap, 0, 1);
      if (c === a) take(heap, 0, 2);
      else if (c === b) take(heap, 1, 2);
      if (d === a) take(heap, 0, 3);
      else if (d === b) take(heap, 1, 3);
      else if (d === c) take(heap, 2, 3);
      let most = 0;
      for (let i = 1; i < 4; i += 1) if (heap[i]! > heap[most]!) most = i;
      let next = most === 0 ? 1 : 0;
      for (let i = 0; i < 4; i += 1) if (i !== most && heap[i]! > heap[next]!) next = i;
      const at = [a, b, c, d];
      const share = Math.min(1, 0.5 + ((heap[most]! - heap[next]!) * DRAWN_SCALE) / 3);
      blend(out, to, at[most]!, at[next]!, share);
    }
  }
  ctx.putImageData(image, patch.x * DRAWN_SCALE, patch.y * DRAWN_SCALE);
}

function take(heap: number[], to: number, from: number): void {
  heap[to]! += heap[from]!;
  heap[from] = 0;
}

function put(out: Uint8ClampedArray, at: number, colour: number): void {
  out[at] = colour >> 16;
  out[at + 1] = (colour >> 8) & 255;
  out[at + 2] = colour & 255;
  out[at + 3] = 255;
}

function blend(out: Uint8ClampedArray, at: number, one: number, other: number, share: number): void {
  const table = drawingColours();
  if (one === BARE || other === BARE) {
    if (one === other) return;
    put(out, at, table[(one || other) - 1]!.colour);
    out[at + 3] = 255 * (one === BARE ? 1 - share : share);
    return;
  }
  const a = table[one - 1]!.colour;
  const b = table[other - 1]!.colour;
  for (let i = 0; i < 3; i += 1) {
    const shift = 16 - 8 * i;
    out[at + i] = ((a >> shift) & 255) * share + ((b >> shift) & 255) * (1 - share);
  }
  out[at + 3] = 255;
}

/** The whole drawing on a canvas of its own. */
export function drawingCanvas(drawing: Drawing): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = DRAWING_W * DRAWN_SCALE;
  canvas.height = DRAWING_H * DRAWN_SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('drawnShirt: no 2D canvas');
  paintDrawing(ctx, drawing);
  return canvas;
}
