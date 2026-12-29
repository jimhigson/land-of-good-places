import { hexToCss, PALETTE } from '../../core/palette';
import { BARE, CHEST_SQUARES, DRAWING_W, hasBack, SIDE_H, type Drawing } from '../../state/shirtDrawing';
import { ART } from '../style/artPalette';
import { KID_SKIN_TONES } from './skinTones';

/**
 * **What her own T-shirt is printed with**: the colours she draws in, where the
 * drawing goes on her body, and the drawing made smooth. `shirts.ts` prints it,
 * and the drawing screen (`src/drawShirt/`) shows it, from this one place, so
 * what she draws is what she wears.
 */

/** One square of a drawing, in body metres. */
const SQUARE = 0.0025;
/** All that is drawn on, front or back, in body metres: this wide, from here down. The whole shirt, sleeves and all, as it is seen from there. */
export const DRAWN = { wide: DRAWING_W * SQUARE, top: 0.815, high: SIDE_H * SQUARE } as const;
/** Her chest, about this far forward: what a close look at a drawing is of, and what is on the stall's T-shirts. */
export const CHEST = { wide: CHEST_SQUARES.w * SQUARE, top: DRAWN.top - CHEST_SQUARES.y * SQUARE, high: CHEST_SQUARES.h * SQUARE, front: 0.29 } as const;

/** The shirt's lines on a flat picture of it, in squares. */
export const SHIRT_LINE = 5;

/** A picture of one side of her shirt with `drawn` on it, over the whole of a canvas's {@link WHOLE}, in squares. */
export function paintShirt(ctx: CanvasRenderingContext2D, drawn: HTMLCanvasElement | null, { cloth, sleeves, trim }: { readonly cloth: string; readonly sleeves: string; readonly trim: string }): void {
  const { body, sleeves: two, trim: shades, lines } = SHIRT_PATHS;
  ctx.fillStyle = sleeves;
  for (const path of two) ctx.fill(new Path2D(path));
  ctx.fillStyle = cloth;
  ctx.fill(new Path2D(body));
  ctx.fillStyle = trim;
  for (const path of shades) ctx.fill(new Path2D(path));
  if (drawn) ctx.drawImage(drawn, 0, 0, DRAWING_W, SIDE_H);
  ctx.strokeStyle = hexToCss(PALETTE.ink);
  ctx.lineWidth = SHIRT_LINE;
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const path of [...two, body, ...lines]) ctx.stroke(new Path2D(path));
}

/** 0 is the front of her shirt, 1 the back. */
export type Side = 0 | 1;

type Step = readonly ['M' | 'L', number, number] | readonly ['Q', number, number, number, number];
const MIDDLE = DRAWING_W / 2;
/** Its left half, from the middle of the neck to the middle of the hem, and the right as its mirror. */
const both = (half: readonly Step[]): Step[] => {
  const ends = half.map((step) => [step[step.length - 2] as number, step[step.length - 1] as number] as const);
  const back = half.slice(1).map((step, i): Step => {
    const [x, y] = ends[i]!;
    return step[0] === 'Q' ? ['Q', DRAWING_W - step[1], step[2], DRAWING_W - x, y] : ['L', DRAWING_W - x, y];
  });
  return [...half, ...back.reverse()];
};
/**
 * **Her shirt as it is on her, seen from the front, in squares**: its body from
 * the rim to the hem, and one sleeve (the other is its mirror). The drawing
 * screen shows it, paint goes no further, and `whole-shirt.test.ts` holds it to
 * the shirt she wears.
 */
const BODY = both([
  ['M', MIDDLE, 12], ['Q', 130, 12, 63, 5], ['Q', 57, 16, 63, 27], ['L', 66, 50], ['L', 66, 132], ['L', 70, 148],
  ['Q', 40, 149, 39, 166], ['Q', 40, 179, 72, 181], ['Q', 130, 185, MIDDLE, 185],
]);
const SLEEVE: readonly Step[] = [['M', 64, 27], ['Q', 56, 20, 46, 20], ['Q', 4, 22, 4, 64], ['L', 4, 124], ['Q', 4, 131, 11, 131], ['L', 66, 131]];
/** The lines across it: under its rim, and over its hem. */
const RIM: readonly Step[] = [['M', 63, 27], ['Q', 130, 30, MIDDLE, 30], ['Q', 266, 30, 333, 27]];
const HEM: readonly Step[] = [['M', 70, 148], ['Q', 130, 152, MIDDLE, 152], ['Q', 266, 152, 326, 148]];

const svg = (steps: readonly Step[]): string => steps.map(([kind, ...at]) => kind + at.join(' ')).join('');
const mirrored = (steps: readonly Step[]): Step[] =>
  steps.map((step) => (step[0] === 'Q' ? ['Q', DRAWING_W - step[1], step[2], DRAWING_W - step[3], step[4]] : [step[0], DRAWING_W - step[1], step[2]]));
/** The same as paths, for a picture of it. */
export const SHIRT_PATHS = {
  body: `${svg(BODY)}z`,
  sleeves: [SLEEVE, mirrored(SLEEVE)].map((steps) => `${svg(steps)}z`),
  /** The rim and the hem, which are a shade darker. */
  trim: [`${svg(BODY.slice(0, 3))}${svg(RIM).replace('M', 'L')}${svg(BODY.slice(-2))}z`, `M70 148${svg(BODY.slice(6, 12))}${svg(mirrored(HEM)).replace('M', 'L')}z`],
  lines: [svg(RIM), svg(HEM)],
} as const;

/** How far under its line, in squares, the paint goes: so none of the cloth shows between. */
const UNDER = 2;
let onIt: Uint8Array | null = null;
/** For each square of one side, 1 if it is on the shirt. */
export function shirtSquares(): Uint8Array {
  if (onIt) return onIt;
  const shapes = [BODY, SLEEVE, mirrored(SLEEVE)].map(corners);
  onIt = new Uint8Array(DRAWING_W * SIDE_H);
  for (let y = 0; y < SIDE_H; y += 1) for (let x = 0; x < DRAWING_W; x += 1) if (shapes.some((shape) => isIn(shape, x + 0.5, y + 0.5))) onIt[y * DRAWING_W + x] = 1;
  return onIt;
}

/** A path's corners, its curves in twelve. */
function corners(steps: readonly Step[]): [number, number][] {
  const points: [number, number][] = [];
  for (const step of steps) {
    if (step[0] !== 'Q') {
      points.push([step[1], step[2]]);
      continue;
    }
    const [x, y] = points[points.length - 1]!;
    const [, cx, cy, ex, ey] = step;
    for (let i = 1; i <= 12; i += 1) {
      const t = i / 12;
      points.push([(1 - t) ** 2 * x + 2 * t * (1 - t) * cx + t * t * ex, (1 - t) ** 2 * y + 2 * t * (1 - t) * cy + t * t * ey]);
    }
  }
  return points;
}

/** Inside a shape, or no more than {@link UNDER} outside it. */
function isIn(shape: readonly (readonly [number, number])[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0; i < shape.length; i += 1) {
    const [ax, ay] = shape[i]!;
    const [bx, by] = shape[(i + 1) % shape.length]!;
    if (ay > y !== by > y && x < ax + ((y - ay) * (bx - ax)) / (by - ay)) inside = !inside;
    const long = (bx - ax) ** 2 + (by - ay) ** 2;
    const along = long === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / long));
    if (Math.hypot(ax + along * (bx - ax) - x, ay + along * (by - ay) - y) <= UNDER) return true;
  }
  return inside;
}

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
export const WHOLE: Patch = { x: 0, y: 0, w: DRAWING_W, h: SIDE_H };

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
 * Paints `patch` of one side of a drawing on a canvas {@link DRAWN_SCALE} times its size.
 * Not as squares: each pixel is the colour that has most of what is round it,
 * with a soft edge a pixel or two wide, so a line has smooth sides. What is
 * drawn changes the picture up to {@link PAINT_REACH} squares away. `down` is
 * how many squares from the canvas's top the side begins.
 */
export function paintDrawing(ctx: CanvasRenderingContext2D, whole: Drawing, side: Side, patch: Patch = WHOLE, down = 0): void {
  const drawing = whole.subarray(side * SIDE_H * DRAWING_W, (side + 1) * SIDE_H * DRAWING_W);
  const table = drawingColours();
  const image = ctx.createImageData(patch.w * DRAWN_SCALE, patch.h * DRAWN_SCALE);
  const out = image.data;
  const has = new Float32Array(table.length + 1);
  const rows = [0, 0, 0, 0];
  const columns = [0, 0, 0, 0];
  for (let y = 0; y < patch.h; y += 1) {
    for (let x = 0; x < patch.w; x += 1) {
      const middle = drawing[(patch.y + y) * DRAWING_W + patch.x + x]!;
      const to = (y * image.width + x) * DRAWN_SCALE * 4;
      const same = allRound(drawing, patch.x + x, patch.y + y, middle);
      for (let v = 0; v < DRAWN_SCALE; v += 1) {
        const shares = SHARES[v]!;
        for (let i = 0; i < 4; i += 1) rows[i] = Math.max(0, Math.min(SIDE_H - 1, patch.y + y + shares.from + i)) * DRAWING_W;
        for (let u = 0; u < DRAWN_SCALE; u += 1) {
          const at = to + (v * image.width + u) * 4;
          if (same) {
            if (middle !== BARE) put(out, at, table[middle - 1]!.colour);
            continue;
          }
          const across = SHARES[u]!;
          for (let i = 0; i < 4; i += 1) columns[i] = Math.max(0, Math.min(DRAWING_W - 1, patch.x + x + across.from + i));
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
function allRound(drawing: Drawing, x: number, y: number, colour: number): boolean {
  for (let row = Math.max(0, y - PAINT_REACH); row <= Math.min(SIDE_H - 1, y + PAINT_REACH); row += 1) {
    for (let column = Math.max(0, x - PAINT_REACH); column <= Math.min(DRAWING_W - 1, x + PAINT_REACH); column += 1) {
      if (drawing[row * DRAWING_W + column] !== colour) return false;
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

/** One side of a drawing on a canvas of its own; or both, the back under the front, if there is anything on the back. */
export function drawingCanvas(drawing: Drawing, side?: Side): HTMLCanvasElement {
  const sides: readonly Side[] = side !== undefined ? [side] : hasBack(drawing) ? [0, 1] : [0];
  const canvas = document.createElement('canvas');
  canvas.width = DRAWING_W * DRAWN_SCALE;
  canvas.height = SIDE_H * DRAWN_SCALE * sides.length;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('drawnShirt: no 2D canvas');
  sides.forEach((each, i) => paintDrawing(ctx, drawing, each, WHOLE, i * SIDE_H));
  return canvas;
}
