import { BARE, blankDrawing, DRAWING_W, isBlank, SIDE_H, type Drawing } from '../state/shirtDrawing';
import { PAINT_REACH, shirtSquares, WHOLE, type Patch, type Side } from '../art/models/drawnShirt';

/** A little picture to press on to the drawing: a colour number for each square, {@link BARE} where there is none of it. */
export interface Stamp {
  readonly w: number;
  readonly h: number;
  readonly squares: Uint8Array;
}

/** How far back she can go. A drawing is 147 kB, so this is six megabytes. */
const MOST_PAST = 40;

/**
 * **One drawing, and all that can be done to it.** Places are in squares, from
 * the top left of the {@link side} she is looking at, and may be off it: what is
 * not on the shirt is left alone. Everything that changes it answers with the
 * part that changed, for the screen to paint, or `null` for nothing.
 *
 * {@link begin} comes before each thing she does, and is where undo goes back to.
 */
export class Sketch {
  drawing: Drawing;
  /** Which side is drawn on. */
  side: Side = 0;
  private readonly past: Drawing[] = [];
  private future: Drawing[] = [];

  constructor(drawing: Drawing | null) {
    this.drawing = drawing ?? blankDrawing();
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /** The squares of the side she is looking at. */
  private get squares(): Uint8Array {
    return this.drawing.subarray(this.side * SIDE_H * DRAWING_W, (this.side + 1) * SIDE_H * DRAWING_W);
  }

  begin(): void {
    this.past.push(this.drawing.slice());
    if (this.past.length > MOST_PAST) this.past.shift();
    this.future = [];
  }

  /** As it was at {@link begin}, with that forgotten too: a touch that turned out to be a palm, a stamp being moved about. */
  takeBack(): void {
    const before = this.past.pop();
    if (before) this.drawing = before;
  }

  /** It is done: true if anything changed. If not, it is no step to undo. */
  end(): boolean {
    const before = this.past[this.past.length - 1];
    if (!before || before.some((square, i) => square !== this.drawing[i])) return true;
    this.past.pop();
    return false;
  }

  undo(): boolean {
    const before = this.past.pop();
    if (!before) return false;
    this.future.push(this.drawing);
    this.turnTo(before);
    return true;
  }

  redo(): boolean {
    const after = this.future.pop();
    if (!after) return false;
    this.past.push(this.drawing);
    this.turnTo(after);
    return true;
  }

  /** Another drawing in this one's place, seen from the side where they differ. */
  private turnTo(other: Drawing): void {
    const first = other.findIndex((square, i) => square !== this.drawing[i]);
    if (first >= 0) this.side = first < DRAWING_W * SIDE_H ? 0 : 1;
    this.drawing = other;
  }

  /** Nothing on this side again. {@link undo} brings it all back. False if there was nothing on it. */
  startAgain(): boolean {
    if (isBlank(this.squares)) return false;
    this.begin();
    this.squares.fill(BARE);
    return true;
  }

  /** A line from one place to another with round ends, `radius` squares either side: a dot when they are the same. */
  line(x0: number, y0: number, x1: number, y1: number, radius: number, colour: number): Patch | null {
    const patch = patchOf(Math.min(x0, x1) - radius, Math.min(y0, y1) - radius, Math.max(x0, x1) + radius, Math.max(y0, y1) + radius);
    if (!patch) return null;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const long = dx * dx + dy * dy;
    const { squares } = this;
    const shirt = shirtSquares();
    for (let y = patch.y; y < patch.y + patch.h; y += 1) {
      for (let x = patch.x; x < patch.x + patch.w; x += 1) {
        const ax = x + 0.5 - x0;
        const ay = y + 0.5 - y0;
        const along = long === 0 ? 0 : Math.max(0, Math.min(1, (ax * dx + ay * dy) / long));
        const ox = ax - along * dx;
        const oy = ay - along * dy;
        if (ox * ox + oy * oy <= radius * radius && shirt[y * DRAWING_W + x]) squares[y * DRAWING_W + x] = colour;
      }
    }
    return patch;
  }

  /** Colours all that is joined to a place and the same colour as it. */
  fill(x: number, y: number, colour: number): Patch | null {
    const column = Math.floor(x);
    const row = Math.floor(y);
    if (column < 0 || row < 0 || column >= DRAWING_W || row >= SIDE_H) return null;
    const drawing = this.squares;
    const shirt = shirtSquares();
    if (!shirt[row * DRAWING_W + column]) return null;
    const was = drawing[row * DRAWING_W + column]!;
    if (was === colour) return null;
    const next = [row * DRAWING_W + column];
    drawing[next[0]!] = colour;
    const reach = (at: number): void => {
      if (drawing[at] !== was || !shirt[at]) return;
      drawing[at] = colour;
      next.push(at);
    };
    for (let at = next.pop(); at !== undefined; at = next.pop()) {
      const across = at % DRAWING_W;
      if (across > 0) reach(at - 1);
      if (across < DRAWING_W - 1) reach(at + 1);
      if (at >= DRAWING_W) reach(at - DRAWING_W);
      if (at < drawing.length - DRAWING_W) reach(at + DRAWING_W);
    }
    return WHOLE;
  }

  /** Presses a stamp on with its middle at a place. */
  stamp({ w, h, squares }: Stamp, x: number, y: number): Patch | null {
    const left = Math.round(x - w / 2);
    const top = Math.round(y - h / 2);
    const patch = patchOf(left, top, left + w, top + h);
    if (!patch) return null;
    const drawing = this.squares;
    const shirt = shirtSquares();
    for (let row = Math.max(0, top); row < Math.min(SIDE_H, top + h); row += 1) {
      for (let column = Math.max(0, left); column < Math.min(DRAWING_W, left + w); column += 1) {
        const square = squares[(row - top) * w + column - left]!;
        if (square !== BARE && shirt[row * DRAWING_W + column]) drawing[row * DRAWING_W + column] = square;
      }
    }
    return patch;
  }
}

/** The squares between, and those about them that are smoothed against them; `null` off the drawing. */
function patchOf(x0: number, y0: number, x1: number, y1: number): Patch | null {
  const x = Math.max(0, Math.floor(x0) - PAINT_REACH);
  const y = Math.max(0, Math.floor(y0) - PAINT_REACH);
  const w = Math.min(DRAWING_W, Math.ceil(x1) + PAINT_REACH) - x;
  const h = Math.min(SIDE_H, Math.ceil(y1) + PAINT_REACH) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}
