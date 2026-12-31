/**
 * **The far-away shapes, worked out once and shipped** — what
 * `simplifyWithin` (`core/instancedLod.ts`) says of every model the park is
 * built with.
 *
 * Which corners a pet's head can lose at eighty metres is a fact about the
 * model and nothing else, and working it out for all five hundred of them was
 * half a second of every opening of the game (two on a slow phone).
 * `pnpm run save:far-shapes` works them out into `src/art/farShapes.json`; the
 * boot fetches that (`boot/farShapesFile.ts`).
 *
 * **A shape is kept under what it was made from** ({@link farShapeKey}: the
 * model's own numbers), so a model that has changed is simply not in the file:
 * it is worked out on the spot, as before, and is never drawn wrong.
 * `pnpm run build` does so itself (`scripts/save-start.mts`).
 *
 * What is kept is not the corners' numbers but which of the model's own each
 * corner of the cheap shape takes. `null`: the model has no cheaper shape.
 */
let shapes: Readonly<Record<string, string | null>> = {};

/** For a tool making the file: every shape is worked out, and noted here. */
interface ShapeNotes {
  __LGP_FAR_SHAPES__?: Map<string, string | null>;
}

/** How many shapes this page read, and how many it had to work out: for a check, which counts them. */
export const FAR_SHAPES = { read: 0, computed: 0 };

export function provideFarShapes(file: Readonly<Record<string, string | null>>): void {
  shapes = file;
}

/** The kept shape, `null` for a model known to have none, or `undefined` where it must be worked out. */
export function keptFarShape(key: string, corners: Int32Array): Int32Array | null | undefined {
  const text = shapes[key];
  if (text === undefined) {
    FAR_SHAPES.computed += 1;
    return undefined;
  }
  FAR_SHAPES.read += 1;
  return text === null ? null : readCorners(text, corners);
}

export function noteFarShape(key: string, shape: Int32Array | null, corners: Int32Array): void {
  (globalThis as ShapeNotes).__LGP_FAR_SHAPES__?.set(key, shape && writeCorners(shape, corners));
}

/** A nought with a minus sign, which is the same number as one without. */
const MINUS_NOUGHT = 0x80000000 | 0;

/** Stirs `words` in, every other one into each half: half a million of them are asked of at every opening. */
function mixWords([a, b]: readonly [number, number], words: Int32Array): readonly [number, number] {
  for (let i = 0; i < words.length; i += 2) {
    const first = words[i]!;
    const second = i + 1 < words.length ? words[i + 1]! : 0;
    a = Math.imul(a ^ (first === MINUS_NOUGHT ? 0 : first), 0x01000193);
    a ^= (a >>> 15) ^ b;
    b = Math.imul(b ^ (second === MINUS_NOUGHT ? 0 : second), 0x5bd1e995);
    b ^= b >>> 13;
  }
  return [a, b];
}

/** What a simplification is made from, as a short word: the numbers themselves, and how far it may stray. */
export function farShapeKey(arrays: readonly { readonly name: string; readonly array: ArrayLike<number> }[], tolerance: number, textured: boolean): string {
  const one = new Float32Array([tolerance, textured ? 1 : 0]);
  let mixed = mixWords([0x811c9dc5 | 0, 0x9747b28c | 0], new Int32Array(one.buffer));
  for (const { name, array } of arrays) {
    mixed = mixWords(mixed, Int32Array.from([...name].map((letter) => letter.charCodeAt(0)).concat(array.length)));
    mixed = mixWords(mixed, array instanceof Float32Array ? new Int32Array(array.buffer, array.byteOffset, array.length) : array instanceof Int32Array ? array : Int32Array.from(array));
  }
  const [a, b] = mixed;
  // Eight letters are enough: a key is all the file cannot be packed smaller by, and there are fifteen hundred of them.
  return ((a >>> 0).toString(36) + (b >>> 0).toString(36)).slice(0, 8);
}

/** The letters a number is written in: the first half end it, the second half say there is more. */
const FIRST = 35;
const HALF = 45;
/** The one letter among them JSON would write as two, and what is written for it. */
const BACKSLASH = 92;
const FOR_BACKSLASH = 33;

/**
 * A shape as text. `corners` is the model's: three numbers a triangle, which of
 * its corners each uses. A run of triangles dropped, a run kept as they are and
 * a run kept with a corner moved, in turn; for each of the last, how far each
 * corner's number has moved. `shape` is the same length as `corners`, with -1
 * for a dropped triangle.
 */
export function writeCorners(shape: Int32Array, corners: Int32Array): string {
  let text = '';
  const put = (value: number): void => {
    for (; ; value = Math.floor(value / HALF)) {
      const more = value >= HALF;
      const at = FIRST + (value % HALF) + (more ? HALF : 0);
      text += String.fromCharCode(at === BACKSLASH ? FOR_BACKSLASH : at);
      if (!more) return;
    }
  };
  const isDropped = (t: number): boolean => shape[t]! < 0;
  const isStill = (t: number): boolean => shape[t] === corners[t] && shape[t + 1] === corners[t + 1] && shape[t + 2] === corners[t + 2];
  const isMoved = (t: number): boolean => !isDropped(t) && !isStill(t);
  let t = 0;
  while (t < corners.length) {
    for (const each of [isDropped, isStill, isMoved]) {
      const from = t;
      while (t < corners.length && each(t)) t += 3;
      put((t - from) / 3);
      if (each !== isMoved) continue;
      for (let i = from; i < t; i += 1) {
        const moved = shape[i]! - corners[i]!;
        put(moved < 0 ? -2 * moved - 1 : 2 * moved);
      }
    }
  }
  return text;
}

/** {@link writeCorners}'s shape back. */
export function readCorners(text: string, corners: Int32Array): Int32Array {
  const shape = new Int32Array(corners.length).fill(-1);
  let at = 0;
  const next = (): number => {
    let value = 0;
    for (let scale = 1; ; scale *= HALF) {
      const code = text.charCodeAt(at++);
      const digit = (code === FOR_BACKSLASH ? BACKSLASH : code) - FIRST;
      if (digit < HALF) return value + digit * scale;
      value += (digit - HALF) * scale;
    }
  };
  let i = 0;
  while (at < text.length) {
    i += next() * 3;
    for (const end = i + next() * 3; i < end; i += 1) shape[i] = corners[i]!;
    for (const end = i + next() * 3; i < end; i += 1) {
      const moved = next();
      shape[i] = corners[i]! + (moved & 1 ? -(moved + 1) / 2 : moved / 2);
    }
  }
  return shape;
}
