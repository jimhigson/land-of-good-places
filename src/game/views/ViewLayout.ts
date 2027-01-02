/**
 * **Where each picture goes on the one canvas.** Pure arithmetic: no DOM, no
 * renderer, nothing of the game's. The one owner of how the screen is shared
 * out, so the drawing, the pointer and the HUD can all ask the same thing.
 *
 * Jim, 1 Jan 2027: the screen splits on its larger axis (left and right on a
 * landscape screen), and a player who opens the map has her own half divided
 * again on the other axis. Fireworks and a shared vehicle are one picture over
 * the whole screen.
 */

/** A rectangle of the canvas in the page's own pixels, measured from the canvas's top-left corner. */
export interface ViewRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** What is to be shown. */
export type ViewRequest =
  /** One player, the whole screen. */
  | { readonly kind: 'one' }
  /** Two players, a half each. `maps` says whose map is open: player one's, then player two's. */
  | { readonly kind: 'two'; readonly maps?: readonly [boolean, boolean]; /** Player one has the second half (the right-hand one, or the lower): the angled split, turned straight from that side (`AngledSplit.ts`). */ readonly flipped?: boolean }
  /**
   * Two players, the screen cut by a line at any angle (`angledRule.ts`): each picture is laid over the whole
   * screen and drawn only where its own child's part is (`AngledSplit.regions`).
   */
  | { readonly kind: 'angled' }
  /** Two players in one picture over the whole screen. */
  | { readonly kind: 'merged' };

/** Which way the screen is divided between two players: side by side, or one above the other. */
export type SplitAxis = 'columns' | 'rows';

export interface ViewLayout {
  /** The park's pictures, player one's first. One for `one` and `merged`. */
  readonly views: readonly ViewRect[];
  /** Beside each of {@link views}, where that player's map goes, or null while it is shut. */
  readonly maps: readonly (ViewRect | null)[];
  /** How the players' parts lie, or null when the screen is not divided. */
  readonly split: SplitAxis | null;
  /** The whole screen, where {@link views} do not cover it between them (each child's pane on an angled screen). */
  readonly screen?: ViewRect;
}

/** The larger axis is the one divided: side by side on a landscape screen and on a square one, one above the other on a portrait one. */
export function splitAxis(width: number, height: number): SplitAxis {
  return width >= height ? 'columns' : 'rows';
}

/**
 * `part` cut in two along `axis`, the first part first. Whole pixels, and the
 * two parts cover `part` exactly: an odd pixel goes to the second.
 */
export function halves(part: ViewRect, axis: SplitAxis): readonly [ViewRect, ViewRect] {
  if (axis === 'columns') {
    const first = Math.floor(part.width / 2);
    return [
      { x: part.x, y: part.y, width: first, height: part.height },
      { x: part.x + first, y: part.y, width: part.width - first, height: part.height },
    ];
  }
  const first = Math.floor(part.height / 2);
  return [
    { x: part.x, y: part.y, width: part.width, height: first },
    { x: part.x, y: part.y + first, width: part.width, height: part.height - first },
  ];
}

/**
 * The rectangles for `request` on a canvas `width` by `height` page pixels.
 * Asked when the canvas changes size or what is shown changes, not every
 * frame: it makes new objects.
 */
export function layoutViews(width: number, height: number, request: ViewRequest): ViewLayout {
  const whole: ViewRect = { x: 0, y: 0, width: Math.max(1, Math.floor(width)), height: Math.max(1, Math.floor(height)) };
  if (request.kind === 'angled') return { views: [whole, whole], maps: [null, null], split: splitAxis(whole.width, whole.height) };
  if (request.kind !== 'two') return { views: [whole], maps: [null], split: null };
  const split = splitAxis(whole.width, whole.height);
  const other: SplitAxis = split === 'columns' ? 'rows' : 'columns';
  const views: ViewRect[] = [];
  const maps: (ViewRect | null)[] = [];
  const [first, second] = halves(whole, split);
  (request.flipped ? [second, first] : [first, second]).forEach((half, player) => {
    if (request.maps?.[player]) {
      // Her own half again, the other way: her picture first, her map second.
      const [view, map] = halves(half, other);
      views.push(view);
      maps.push(map);
    } else {
      views.push(half);
      maps.push(null);
    }
  });
  return { views, maps, split };
}

/** Whether two requests ask for the same thing. */
export function sameRequest(a: ViewRequest, b: ViewRequest): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind !== 'two' || b.kind !== 'two') return true;
  if ((a.flipped ?? false) !== (b.flipped ?? false)) return false;
  return (a.maps?.[0] ?? false) === (b.maps?.[0] ?? false) && (a.maps?.[1] ?? false) === (b.maps?.[1] ?? false);
}

/** A rectangle of the drawing buffer in its own pixels, measured as the graphics card does: from the bottom-left corner. */
export interface BufferRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * `rect` in the drawing buffer's pixels, into `out`. The buffer is
 * `bufferWidth` by `bufferHeight` for a canvas `width` by `height` on the
 * page, and is not always a whole multiple of it (the quality governor steps
 * the pixel ratio through 1.25 and 1.5), so each **edge** is rounded, never a
 * width: two rectangles that share an edge on the page share it in the
 * buffer, with no pixel between them drawn twice or not at all, and an edge
 * at the canvas's own edge is the buffer's.
 */
export function bufferRect(rect: ViewRect, width: number, height: number, bufferWidth: number, bufferHeight: number, out: BufferRect): BufferRect {
  const across = bufferWidth / Math.max(1, width);
  const down = bufferHeight / Math.max(1, height);
  const left = edge(rect.x * across, bufferWidth);
  const right = edge((rect.x + rect.width) * across, bufferWidth);
  const top = edge(rect.y * down, bufferHeight);
  const bottom = edge((rect.y + rect.height) * down, bufferHeight);
  out.x = left;
  out.y = bufferHeight - bottom;
  out.width = right - left;
  out.height = bottom - top;
  return out;
}

const edge = (at: number, most: number): number => Math.min(most, Math.max(0, Math.round(at)));

/** Whether `rect` is the whole of a canvas `width` by `height`. */
export function isWhole(rect: ViewRect, width: number, height: number): boolean {
  return rect.x === 0 && rect.y === 0 && rect.width >= width && rect.height >= height;
}
