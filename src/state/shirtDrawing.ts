/**
 * **A picture she has drawn on her T-shirt, small enough for the save**: a
 * colour number for each square of a fixed grid, packed into a string. Never a
 * PNG, and never the picture on the screen.
 *
 * This file knows numbers and no colours: which colour a number is belongs to
 * `art/models/drawnShirt.ts`. It imports nothing, so the store, the checks and
 * the drawing screen share it.
 *
 * A packed picture is `2` (this format) and then base64 of one byte saying how,
 * and the squares, row by row, the front's and then the back's:
 *
 * - `0`: five bits each. The most one can ever take: {@link MOST_PACKED}.
 * - `1`: runs. A byte's low five bits are the colour, or {@link AS_ABOVE} for "as
 *   the row above"; its top three are how many, or 0 with the count in the next
 *   bytes, seven bits in each. A child's drawing is mostly this, one to four
 *   thousand characters.
 *
 * One that begins with `1` is from when only {@link CHEST_SQUARES} of the front
 * was drawn on, packed the same way. It is read, and never written.
 */
/** The whole shirt from the front, sleeves and all; its back is as big. */
export const DRAWING_W = 396;
export const SIDE_H = 186;
/** The front, and the back under it. */
export const DRAWING_H = SIDE_H * 2;
/** The part of the front there was at first: `1`'s own size, and where it is. */
export const CHEST_SQUARES = { x: 94, y: 44, w: 208, h: 104 } as const;

/** Nothing drawn here: her shirt shows. */
export const BARE = 0;
/** Colours are 1 to 30. */
export const MOST_COLOURS = 30;
const AS_ABOVE = 31;

const FORMAT = '2';
const FORMAT_CHEST = '1';
const flatBytes = (squares: number): number => 1 + Math.ceil((squares * 5) / 8);
const SQUARES = DRAWING_W * DRAWING_H;
const FLAT_BYTES = flatBytes(SQUARES);
/** The longest a packed picture can be, in characters. Anything longer in a save is damage, and is not read. */
export const MOST_PACKED = 1 + Math.ceil(FLAT_BYTES / 3) * 4;

/** How many pictures she keeps. */
export const DESIGN_COUNT = 3;

/** One colour number for each square, row by row from the top left. */
export type Drawing = Uint8Array;

export const blankDrawing = (): Drawing => new Uint8Array(SQUARES);
export const isBlank = (drawing: Drawing): boolean => drawing.every((square) => square === BARE);
/** Is there anything on its back? */
export const hasBack = (drawing: Drawing): boolean => !isBlank(drawing.subarray(DRAWING_W * SIDE_H));

function runs(drawing: Drawing): number[] {
  const bytes = [1];
  for (let at = 0; at < SQUARES; ) {
    let above = 0;
    while (at >= DRAWING_W && at + above < SQUARES && drawing[at + above] === drawing[at + above - DRAWING_W]) above += 1;
    let same = 1;
    while (at + same < SQUARES && drawing[at + same] === drawing[at]) same += 1;
    const count = Math.max(above, same);
    const what = above >= same ? AS_ABOVE : drawing[at]!;
    if (count < 8) bytes.push((count << 5) | what);
    else {
      bytes.push(what);
      let left = count;
      for (; left > 127; left >>>= 7) bytes.push((left & 127) | 128);
      bytes.push(left);
    }
    at += count;
  }
  return bytes;
}

function flat(drawing: Drawing): Uint8Array {
  const bytes = new Uint8Array(FLAT_BYTES);
  drawing.forEach((square, i) => {
    const bit = 8 + i * 5;
    const pair = square << (11 - (bit & 7));
    bytes[bit >> 3]! |= pair >> 8;
    if ((bit & 7) > 3) bytes[(bit >> 3) + 1]! |= pair & 255;
  });
  return bytes;
}

/** The picture as the save keeps it: empty for one with nothing on it. */
export function packDrawing(drawing: Drawing): string {
  if (isBlank(drawing)) return '';
  const short = runs(drawing);
  const bytes = short.length < FLAT_BYTES ? short : flat(drawing);
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return FORMAT + btoa(text);
}

/** Back again. `null` for anything {@link packDrawing} did not write whole: never half a picture, never a throw. */
export function unpackDrawing(packed: unknown): Drawing | null {
  if (typeof packed !== 'string' || packed.length > MOST_PACKED) return null;
  if (packed[0] === FORMAT) return readSquares(packed, DRAWING_W, DRAWING_H);
  if (packed[0] !== FORMAT_CHEST) return null;
  const { x, y, w, h } = CHEST_SQUARES;
  const chest = readSquares(packed, w, h);
  if (!chest) return null;
  const drawing = blankDrawing();
  for (let row = 0; row < h; row += 1) drawing.set(chest.subarray(row * w, (row + 1) * w), (y + row) * DRAWING_W + x);
  return drawing;
}

/** The squares in a packed picture, after the first letter of it. */
function readSquares(packed: string, wide: number, high: number): Uint8Array | null {
  const squares = wide * high;
  let text: string;
  try {
    text = atob(packed.slice(1));
  } catch {
    return null;
  }
  const drawing = new Uint8Array(squares);
  if (text.charCodeAt(0) === 0) {
    if (text.length !== flatBytes(squares)) return null;
    for (let i = 0; i < squares; i += 1) {
      const bit = 8 + i * 5;
      const pair = (text.charCodeAt(bit >> 3) << 8) | ((bit & 7) > 3 ? text.charCodeAt((bit >> 3) + 1) : 0);
      const square = (pair >> (11 - (bit & 7))) & 31;
      if (square > MOST_COLOURS) return null;
      drawing[i] = square;
    }
    return drawing;
  }
  if (text.charCodeAt(0) !== 1) return null;
  let at = 0;
  for (let i = 1; i < text.length; ) {
    const byte = text.charCodeAt(i);
    i += 1;
    let count = byte >> 5;
    if (count === 0) {
      for (let shift = 0; ; shift += 7) {
        if (i >= text.length || shift > 14) return null;
        const more = text.charCodeAt(i);
        i += 1;
        count |= (more & 127) << shift;
        if (more < 128) break;
      }
    }
    const what = byte & 31;
    if (count === 0 || at + count > squares || (what === AS_ABOVE && at < wide)) return null;
    for (const end = at + count; at < end; at += 1) drawing[at] = what === AS_ABOVE ? drawing[at - wide]! : what;
  }
  return at === squares ? drawing : null;
}

/** Her pictures as a save has them: one that cannot be read is an empty one, and the rest are kept. */
export function readDesigns(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return Array.from({ length: DESIGN_COUNT }, (_, i) => (unpackDrawing(value[i]) ? (value[i] as string) : ''));
}
