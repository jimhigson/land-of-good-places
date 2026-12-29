import { PALETTE } from '../../core/palette';
import { BARE, CHEST_SQUARES, DRAWING_W, SIDE_H, type Drawing } from '../../state/shirtDrawing';
import { ART } from '../style/artPalette';
import { WORN_CHEST, WORN_H, WORN_SQUARE, WORN_W } from './shirtCut';
import { KID_SKIN_TONES } from './skinTones';

/**
 * **What her own T-shirt is printed with**: the colours she draws in, where the
 * drawing goes on her body, and the drawing made smooth. `shirts.ts` prints it,
 * and the drawing screen (`src/drawShirt/`) shows it, from this one place, so
 * what she draws is what she wears.
 */

/** All that is printed, front or back, in body metres: this wide, from here down, about this far forward. The whole shirt, sleeves and all, as it is seen from there. */
export const DRAWN = { wide: WORN_W * WORN_SQUARE, top: 0.815, high: WORN_H * WORN_SQUARE, front: 0.29 } as const;
/** Her chest: what is on the stall's T-shirts. */
export const CHEST = { wide: CHEST_SQUARES.w * WORN_SQUARE, top: DRAWN.top - WORN_CHEST.y * WORN_SQUARE, high: CHEST_SQUARES.h * WORN_SQUARE } as const;

/** 0 is the front of her shirt, 1 the back. */
export type Side = 0 | 1;

export interface DrawingColour {
  readonly colour: number;
  readonly label: string;
}

/**
 * **Every colour there is to draw with. Number `i + 1` in a drawing is the one
 * at `i`, and drawings are in saves**: never move one or take one away. A new
 * one goes at the end, up to `MOST_COLOURS`. `sketch.test.ts` holds their order.
 */
const COLOURS: readonly DrawingColour[] = [
  { colour: PALETTE.ink, label: 'Plum' },
  { colour: ART.shine, label: 'White' },
  { colour: PALETTE.stoneGrey, label: 'Grey' },
  { colour: PALETTE.stoneGreyDark, label: 'Dark grey' },
  { colour: PALETTE.remoteBlack, label: 'Black' },
  { colour: ART.kitRed, label: 'Red' },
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
];

export const drawingColours = (): readonly DrawingColour[] => COLOURS;

/** Pixels to a square each way, on her shirt and on the screen. */
export const DRAWN_SCALE = 3;

/** A part of one side of the drawing, in squares. */
export interface Patch {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
/** All of one side of the shirt she draws on, laid flat. */
export const WHOLE: Patch = { x: 0, y: 0, w: DRAWING_W, h: SIDE_H };
/** All of one side of the shirt as it is on her. */
export const WORN: Patch = { x: 0, y: 0, w: WORN_W, h: WORN_H };

/** How far each square's colour spreads, in squares: enough to round off its corners, and a line one square wide is still a line. */
const SPREAD = 0.66;
/** For each pixel across a square, how much of it is from each of the four squares about it. */
const SHARES = Array.from({ length: DRAWN_SCALE }, (_, pixel) => {
  const at = (pixel + 0.5) / DRAWN_SCALE - 0.5;
  const from = at < 0 ? -2 : -1;
  const near = [0, 1, 2, 3].map((i) => Math.exp(-((from + i - at) ** 2) / (2 * SPREAD * SPREAD)));
  const all = near.reduce((sum, each) => sum + each, 0);
  return { from, near: near.map((each) => each / all) };
});

/**
 * Paints `patch` of one side of a drawing, which is `all` this big, on a canvas {@link DRAWN_SCALE} times its size.
 * Not as squares: each pixel is the colour that has most of what is round it,
 * with a soft edge a pixel or two wide, so a line has smooth sides. What is
 * drawn changes the picture up to {@link PAINT_REACH} squares away. `down` is
 * how many squares from the canvas's top the side begins.
 */
export function paintDrawing(ctx: CanvasRenderingContext2D, drawing: Uint8Array, all: Patch, patch: Patch = all, down = 0): void {
  const table = drawingColours();
  const image = ctx.createImageData(patch.w * DRAWN_SCALE, patch.h * DRAWN_SCALE);
  const out = image.data;
  const has = new Float32Array(table.length + 1);
  const rows = [0, 0, 0, 0];
  const columns = [0, 0, 0, 0];
  for (let y = 0; y < patch.h; y += 1) {
    for (let x = 0; x < patch.w; x += 1) {
      const middle = drawing[(patch.y + y) * all.w + patch.x + x]!;
      const to = (y * image.width + x) * DRAWN_SCALE * 4;
      const same = allRound(drawing, all, patch.x + x, patch.y + y, middle);
      for (let v = 0; v < DRAWN_SCALE; v += 1) {
        const shares = SHARES[v]!;
        for (let i = 0; i < 4; i += 1) rows[i] = Math.max(0, Math.min(all.h - 1, patch.y + y + shares.from + i)) * all.w;
        for (let u = 0; u < DRAWN_SCALE; u += 1) {
          const at = to + (v * image.width + u) * 4;
          if (same) {
            if (middle !== BARE) put(out, at, table[middle - 1]!.colour);
            continue;
          }
          const across = SHARES[u]!;
          for (let i = 0; i < 4; i += 1) columns[i] = Math.max(0, Math.min(all.w - 1, patch.x + x + across.from + i));
          let most = middle;
          let next = middle;
          for (let i = 0; i < 16; i += 1) has[drawing[rows[i >> 2]! + columns[i & 3]!]!]! += shares.near[i >> 2]! * across.near[i & 3]!;
          for (let i = 0; i < 16; i += 1) if (has[drawing[rows[i >> 2]! + columns[i & 3]!]!]! > has[most]!) most = drawing[rows[i >> 2]! + columns[i & 3]!]!;
          let second = 0;
          for (let i = 0; i < 16; i += 1) {
            const each = drawing[rows[i >> 2]! + columns[i & 3]!]!;
            if (each === most || has[each]! <= second) continue;
            second = has[each]!;
            next = each;
          }
          const share = second === 0 ? 1 : Math.min(1, 0.5 + ((has[most]! - second) * DRAWN_SCALE) / 3);
          for (let i = 0; i < 16; i += 1) has[drawing[rows[i >> 2]! + columns[i & 3]!]!] = 0;
          blend(out, at, most, next, share);
        }
      }
    }
  }
  ctx.putImageData(image, patch.x * DRAWN_SCALE, (patch.y + down) * DRAWN_SCALE);
}

/** How far from a square a change to it shows. */
export const PAINT_REACH = 2;

/** Is everything within {@link PAINT_REACH} of a square the same as it? Most of a drawing is. */
function allRound(drawing: Uint8Array, all: Patch, x: number, y: number, colour: number): boolean {
  for (let row = Math.max(0, y - PAINT_REACH); row <= Math.min(all.h - 1, y + PAINT_REACH); row += 1) {
    for (let column = Math.max(0, x - PAINT_REACH); column <= Math.min(all.w - 1, x + PAINT_REACH); column += 1) {
      if (drawing[row * all.w + column] !== colour) return false;
    }
  }
  return true;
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

/** One side of a drawing laid flat, its squares. */
export const sideOf = (drawing: Drawing, side: Side): Uint8Array => drawing.subarray(side * SIDE_H * DRAWING_W, (side + 1) * SIDE_H * DRAWING_W);

/** Drawings, all of them `all` this big, one under the other on a canvas of their own. */
export function drawingCanvas(sides: readonly Uint8Array[], all: Patch): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = all.w * DRAWN_SCALE;
  canvas.height = all.h * DRAWN_SCALE * sides.length;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('drawnShirt: no 2D canvas');
  sides.forEach((side, i) => paintDrawing(ctx, side, all, all, i * all.h));
  return canvas;
}
