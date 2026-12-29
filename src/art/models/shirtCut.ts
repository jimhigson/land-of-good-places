import { BARE, blankDrawing, CHEST_SQUARES, DRAWING_W, readDrawing, SIDE_H, type Drawing } from '../../state/shirtDrawing';

/**
 * **How a T-shirt drawn flat goes on to her.** She draws on an ordinary T-shirt
 * laid flat ({@link FLAT}); the one she wears is wider, and much shorter, with
 * its sleeves down. The middle of the chest and of the back are printed as they
 * are drawn, so a circle there is a circle on her. What does not fit gives a
 * little at a time towards the neck, the hem and the sides, and the sleeves are
 * joined on where the body leaves off.
 *
 * All of it is done once, square by square, before the shirt is painted: what
 * is printed is a picture of her front (and back) as it is seen, and the shader
 * (`shirts.ts`) knows nothing of this.
 */

/**
 * The shirt laid flat, in a box this big: its body, one sleeve (the other is
 * its mirror) with the seam between them, and its neck.
 */
export const FLAT = {
  wide: 344,
  high: 340,
  body: 'M112 10Q172 58 232 10L294 34V326Q172 342 50 326V34z',
  sleeve: 'M54 33Q20 46 4 128L54 144z',
  sleeveLine: 'M50 34Q20 46 4 128L50 143',
  seam: 'M50 34V138',
  neck: 'M112 10Q172 58 232 10',
} as const;
/** The rim of the neck, half of it off the shirt. */
export const FLAT_RIM = 26;
/** The lines inside it. */
export const FLAT_LINE = 6;

/** One of {@link FLAT}'s units, in squares. */
const UNIT = DRAWING_W / FLAT.wide;

/** What is printed on her, a side at a time: this many squares, each {@link WORN_SQUARE} body metres, with the middle of her in the middle. */
export const WORN_W = 396;
export const WORN_H = 186;
export const WORN_SQUARE = 0.0025;
/** Where a drawing of only her chest is in it. */
export const WORN_CHEST = { x: 94, y: 44 } as const;

const smooth = (from: number, to: number, at: number): number => {
  const t = Math.max(0, Math.min(1, (at - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

// ------------------------------------------------------------- the shirt laid flat

/** A path of M, L, H, V and Q as corners, in squares, its curves in twelve. */
function corners(path: string): [number, number][] {
  const points: [number, number][] = [];
  for (const [, kind, numbers] of path.matchAll(/([MLHVQ])([\d. ]+)/g)) {
    const n = numbers!.trim().split(' ').map(Number);
    const [x, y] = points[points.length - 1] ?? [0, 0];
    if (kind === 'H') points.push([n[0]!, y]);
    else if (kind === 'V') points.push([x, n[0]!]);
    else if (kind !== 'Q') points.push([n[0]!, n[1]!]);
    else {
      for (let i = 1; i <= 12; i += 1) {
        const t = i / 12;
        points.push([0, 1].map((k) => (1 - t) ** 2 * [x, y][k]! + 2 * t * (1 - t) * n[k]! + t * t * n[2 + k]!) as [number, number]);
      }
    }
  }
  return points.map(([x, y]) => [x * UNIT, y * UNIT]);
}

/** How far under its line, in squares, the paint goes: so none of the cloth shows between. */
const UNDER = 2;

/** Inside a shape, or no more than `under` outside it. */
function isIn(shape: readonly (readonly [number, number])[], x: number, y: number, under: number): boolean {
  let inside = false;
  for (let i = 0; i < shape.length; i += 1) {
    const [ax, ay] = shape[i]!;
    const [bx, by] = shape[(i + 1) % shape.length]!;
    if (ay > y !== by > y && x < ax + ((y - ay) * (bx - ax)) / (by - ay)) inside = !inside;
    const long = (bx - ax) ** 2 + (by - ay) ** 2;
    const along = long === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / long));
    if (Math.hypot(ax + along * (bx - ax) - x, ay + along * (by - ay) - y) <= under) return true;
  }
  return inside;
}

let onIt: Uint8Array | null = null;
/** For each square of one side, 1 if it is on the shirt. */
export function shirtSquares(): Uint8Array {
  if (onIt) return onIt;
  const body = corners(FLAT.body);
  const sleeve = corners(FLAT.sleeve);
  onIt = new Uint8Array(DRAWING_W * SIDE_H);
  for (let y = 0; y < SIDE_H; y += 1) {
    for (let x = 0; x < DRAWING_W; x += 1) {
      const [ax, ay] = [x + 0.5, y + 0.5];
      if (isIn(body, ax, ay, UNDER) || isIn(sleeve, ax, ay, UNDER) || isIn(sleeve, DRAWING_W - ax, ay, UNDER)) onIt[y * DRAWING_W + x] = 1;
    }
  }
  return onIt;
}

/** The first and last row of a shape in each column of the left half. */
function reach(path: string): [top: Float32Array, bottom: Float32Array] {
  const shape = corners(path);
  const top = new Float32Array(DRAWING_W / 2).fill(-1);
  const bottom = new Float32Array(DRAWING_W / 2).fill(-1);
  for (let x = 0; x < DRAWING_W / 2; x += 1) {
    for (let y = 0; y < SIDE_H; y += 1) {
      if (!isIn(shape, x + 0.5, y + 0.5, 0)) continue;
      if (top[x]! < 0) top[x] = y;
      bottom[x] = y;
    }
  }
  return [top, bottom];
}

// ------------------------------------------------------------- from flat to her

/** Half the flat body's width, and half her body's as it is seen: up to her sleeves, and at her hem. */
const FLAT_SIDE = 122 * UNIT;
const SIDE = 133;
const HEM_SIDE = 160;
/** Where her body goes out to her hem. */
const FLARE = [138, 156] as const;
/** The ends of the flat body, and where they are on her: under her chin, and under her hem. */
const FLAT_ENDS = [9, 300] as const;
const ENDS = [6, 185] as const;
/** Printed as it is drawn about here, down the flat shirt; and at least this much of its height towards the neck, and towards the hem. */
const TRUE_AT = 110;
const LEAST_UP = 0.7;
const LEAST_DOWN = 0.36;

/** Where a row of the flat shirt is on her, for every row. */
const rows = /* @__PURE__ */ (() => {
  const [from, to] = FLAT_ENDS;
  const [top, bottom] = ENDS;
  const along = (wide: number): Float64Array => {
    const at = new Float64Array(SIDE_H + 1);
    for (let y = 1; y <= SIDE_H; y += 1) {
      const least = y <= TRUE_AT ? LEAST_UP : LEAST_DOWN;
      at[y] = at[y - 1]! + least + (1 - least) * Math.exp(-(((y - 0.5 - TRUE_AT) / wide) ** 6));
    }
    return at;
  };
  // As wide a band of it is true as leaves the whole as long as she is.
  let [less, more] = [10, 200];
  for (let i = 0; i < 40; i += 1) {
    const at = along((less + more) / 2);
    if (at[to]! - at[from]! < bottom - top) less = (less + more) / 2;
    else more = (less + more) / 2;
  }
  const at = along(less);
  const lift = top - at[from]!;
  return at.map((y) => y + lift);
})();
const rowOnHer = (y: number): number => {
  const i = Math.max(0, Math.min(SIDE_H - 1, Math.floor(y)));
  return rows[i]! + (y - i) * (rows[i + 1]! - rows[i]!);
};
function rowOnFlat(y: number): number {
  let [low, high] = [0, SIDE_H];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (rows[middle]! <= y) low = middle;
    else high = middle;
  }
  return low + (y - rows[low]!) / (rows[low + 1]! - rows[low]!);
}

const WIDEN = (SIDE - FLAT_SIDE) / FLAT_SIDE ** 3;
const flare = (row: number): number => 1 + (HEM_SIDE / SIDE - 1) * smooth(FLARE[0], FLARE[1], row);
/** How far from her middle something this far from the flat shirt's middle is. */
const outOnHer = (x: number, row: number): number => (x + WIDEN * x ** 3) * flare(row);
function outOnFlat(x: number, row: number): number {
  const to = x / flare(row);
  let at = Math.min(to, FLAT_SIDE);
  for (let i = 0; i < 6; i += 1) at -= (at + WIDEN * at ** 3 - to) / (1 + 3 * WIDEN * at * at);
  return at;
}

/** Her sleeve as it is seen: how far out it goes, where its round top is, and where her hand comes out of it. */
const SLEEVE = { out: 194, top: 20, round: 42, end: 131 } as const;
/** The flat sleeve: the ends of its seam, and how much higher the other end of its cuff is, which it gives way to from here down. */
const SEAM = { x: 54 * UNIT, top: 33 * UNIT, bottom: 144 * UNIT } as const;
const CUFF_UP = 16 * UNIT;
const CUFF_FROM = 90 * UNIT;
/** Where her sleeve stops going on as her body does, to be at the flat one's cuff by its end. */
const LET_GO = 92;

/**
 * Where on the flat sleeve something on hers is. Straight across is straight
 * across on both, but for the last of it, where the flat one's cuff goes up.
 */
function sleeveOnFlat(out: number, row: number, down: number, outer: Float32Array): readonly [x: number, y: number] {
  const off = Math.max(0, Math.min(1, (SLEEVE.top + SLEEVE.round - row) / SLEEVE.round));
  const edge = SLEEVE.out - SLEEVE.round * (1 - Math.sqrt(1 - off * off));
  const across = Math.min(1, (out - SIDE) / (edge - SIDE));
  // At the seam it is as the body is, so what crosses it goes straight on.
  const to = SEAM.bottom + ((down - SEAM.bottom) * (SLEEVE.end - Math.min(row, SLEEVE.end))) / SLEEVE.end;
  const at = Math.max(SEAM.top, Math.min(SEAM.bottom, down + (to - down) * smooth(LET_GO, SLEEVE.end, row)));
  const y = at - CUFF_UP * smooth(CUFF_FROM, SEAM.bottom, at) * across;
  const end = outer[Math.floor(Math.min(y, SEAM.bottom - CUFF_UP - 1))]!;
  return [SEAM.x + (end - SEAM.x) * across, y];
}

let flatAt: Int32Array | null = null;
/** For each square printed on one side of her, the square of the flat shirt that goes there. */
function cut(): Int32Array {
  if (flatAt) return flatAt;
  const [bodyTop, bodyBottom] = reach(FLAT.body);
  const [sleeveTop, sleeveBottom] = reach(FLAT.sleeve);
  // The sleeve's outer edge, row by row.
  const sleeveEdge = Float32Array.from({ length: SIDE_H }, (_, y) => Math.max(0, sleeveTop.findIndex((top) => top >= 0 && top <= y)));
  const middle = DRAWING_W / 2;
  flatAt = new Int32Array(WORN_W * WORN_H);
  for (let y = 0; y < WORN_H; y += 1) {
    const row = y + 0.5;
    const down = rowOnFlat(row);
    for (let x = 0; x < WORN_W / 2; x += 1) {
      const out = WORN_W / 2 - x - 0.5;
      let column: number;
      let at: number;
      const onSleeve = out > SIDE && (row < FLARE[0] + 8 || out > HEM_SIDE + 2);
      if (onSleeve) {
        const [x, y] = sleeveOnFlat(out, row, down, sleeveEdge);
        column = Math.max(4, Math.min(SEAM.x - 1, x));
        at = Math.max(sleeveTop[Math.floor(column)]! + 1, Math.min(sleeveBottom[Math.floor(column)]! - 1, y));
      } else {
        column = Math.max(middle - FLAT_SIDE + 1, middle - outOnFlat(out, row));
        at = Math.max(bodyTop[Math.floor(column)]! + 1, Math.min(bodyBottom[Math.floor(column)]! - 1, down));
      }
      const square = Math.floor(at) * DRAWING_W + Math.floor(column);
      flatAt[y * WORN_W + x] = square;
      flatAt[y * WORN_W + WORN_W - 1 - x] = Math.floor(at) * DRAWING_W + DRAWING_W - 1 - Math.floor(column);
    }
  }
  return flatAt;
}

// ------------------------------------------------------------- a drawing out of the save

/** A drawing to go on with, laid flat. */
export function openDrawing(packed: unknown): Drawing | null {
  const read = readDrawing(packed);
  if (!read) return null;
  if (!read.chest) return read.squares;
  // Of her chest alone, from before there was a whole shirt: as near as squares go to what lands where it was.
  const drawing = blankDrawing();
  const { w, h } = CHEST_SQUARES;
  const middle = DRAWING_W / 2;
  const shirt = shirtSquares();
  for (let y = 0; y < SIDE_H; y += 1) {
    const row = rowOnHer(y + 0.5);
    const from = Math.floor(row) - WORN_CHEST.y;
    if (from < 0 || from >= h) continue;
    for (let x = 0; x < DRAWING_W; x += 1) {
      const out = x + 0.5 - middle;
      if (Math.abs(out) > FLAT_SIDE || !shirt[y * DRAWING_W + x]) continue;
      const column = Math.floor(WORN_W / 2 + Math.sign(out) * outOnHer(Math.abs(out), row)) - WORN_CHEST.x;
      if (column >= 0 && column < w) drawing[y * DRAWING_W + x] = read.squares[from * w + column]!;
    }
  }
  return drawing;
}

/** A drawing as it is on her: her front, and her back if there is anything on it. */
export function wornDrawing(packed: unknown): readonly Uint8Array[] | null {
  const read = readDrawing(packed);
  if (!read) return null;
  if (read.chest) {
    const front = new Uint8Array(WORN_W * WORN_H);
    const { w, h } = CHEST_SQUARES;
    for (let y = 0; y < h; y += 1) front.set(read.squares.subarray(y * w, (y + 1) * w), (WORN_CHEST.y + y) * WORN_W + WORN_CHEST.x);
    return [front];
  }
  return onHer(read.squares);
}

/** The same for one that is not packed. */
export function onHer(drawing: Drawing): readonly Uint8Array[] {
  const from = cut();
  const one = DRAWING_W * SIDE_H;
  const [front, back] = [drawing.subarray(0, one), drawing.subarray(one)];
  const sides = back.some((square) => square !== BARE) ? [front, back] : [front];
  return sides.map((side) => Uint8Array.from(from, (at) => side[at]!));
}
