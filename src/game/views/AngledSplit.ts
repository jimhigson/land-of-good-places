import { cameraViewHalfHeight } from '../../core/constants';
import { choosePane, cutRegion, newRegion, ownerAt, straightFirst, straightFlipped, straightNear, STRAIGHTEN_FASTEST, STRAIGHTEN_SECONDS, STRAIGHT_WITHIN, TURN_FASTEST, TURN_SECONDS, turnToward, wrapAngle, type Region } from './angledRule';
import { halves, splitAxis } from './ViewLayout';

/**
 * **`?split=straight`: the split as it was**, a half each with the line up
 * or across the middle, for comparing with the angled one. A developer's
 * link, like `?views=2`. Anything else is angled.
 */
export function splitAsked(search: string = typeof location === 'undefined' ? '' : location.search): 'straight' | 'angled' {
  return new URLSearchParams(search).get('split') === 'straight' ? 'straight' : 'angled';
}

/** The page is told of a turn of the line once it has gone this far, radians (`revision`): the iris's outline, the panes. */
const TOLD_EVERY = 0.008;

/**
 * **The angled split as it stands this frame** (`angledRule.ts` is the
 * arithmetic): where the line is, each child's part of the screen, and
 * whether the line is lying straight because something needs a rectangle.
 *
 * Made only for two players, and not under `?split=straight`. Nothing is
 * allocated in a frame.
 */
export class AngledSplit {
  /** The line's normal, radians: the way from player one's part to player two's, in the page's axes. */
  angle = 0;
  /**
   * The line is lying straight for something that needs a rectangle (a map,
   * a panel, a curtain game, a camera of a child's own), and has got there:
   * the screen is laid out as the straight split's two halves.
   */
  straight = true;
  /** Straight, and player one has the right-hand half (or the lower): the halves the other way round. */
  flipped = false;
  /** Each child's part of the screen, player one's first. As of the last {@link place}. */
  readonly regions: readonly [Region, Region] = [newRegion(), newRegion()];
  /** Goes up when what is laid over the pictures has to be placed again: a pane has moved, or the line has turned far enough to be told. */
  revision = 0;
  /** Goes up when a child's pane goes to another corner of the display: the page eases that move. */
  hops = 0;
  /**
   * How far each child's camera has her in the middle of her own part, 0 to 1:
   * 0 is the middle of the whole screen, which is where the one picture of
   * them both has its camera looking (`Together.ts` moves it as the screen
   * splits and joins).
   */
  readonly weights: [number, number] = [1, 1];
  private told = NaN;
  private width = 0;
  private height = 0;
  private placedAt = NaN;

  /**
   * **A frame of the line.** `wayX`, `wayY`: the way from player one to
   * player two on the screen (right and **down**), of any length, and
   * `known` whether that is worth turning to (not when they are close, nor
   * in different places). `rect`: something needs a rectangle, so the line
   * turns straight. `seen`: the line is on the screen; when it is not (one
   * picture of them both, or something has the whole screen) it is simply
   * put where it should be. `fixed`: always the straight split as it has
   * always been (a child who plays by touch alone).
   */
  turn(width: number, height: number, wayX: number, wayY: number, known: boolean, rect: boolean, seen: boolean, fixed: boolean, dt: number): void {
    const axis = splitAxis(width, height);
    if (fixed) {
      this.angle = straightFirst(axis);
      this.straight = true;
    } else if (!seen) {
      if (known) this.angle = Math.atan2(wayY, wayX);
      if (rect) this.angle = straightNear(axis, this.angle);
      this.straight = rect;
    } else if (rect) {
      if (!this.straight) {
        const to = straightNear(axis, this.angle);
        this.angle = turnToward(this.angle, to, dt, STRAIGHTEN_SECONDS, STRAIGHTEN_FASTEST);
        if (Math.abs(wrapAngle(to - this.angle)) < STRAIGHT_WITHIN) {
          this.angle = to;
          this.straight = true;
        }
      } else this.angle = straightNear(axis, this.angle);
    } else {
      this.straight = false;
      if (known) this.angle = turnToward(this.angle, Math.atan2(wayY, wayX), dt, TURN_SECONDS, TURN_FASTEST);
    }
    this.flipped = this.straight && straightFlipped(axis, this.angle);
  }

  /** Each child's part of a screen `width` by `height` as the line lies now. Free unless the line or the screen has changed. */
  place(width: number, height: number): void {
    if (this.angle === this.placedAt && width === this.width && height === this.height) return;
    const resized = width !== this.width || height !== this.height;
    this.placedAt = this.angle;
    this.width = width;
    this.height = height;
    let moved = resized;
    for (let i = 0; i < 2; i += 1) {
      const region = this.regions[i]!;
      const { x, y, width: w, height: h } = region.pane;
      cutRegion(width, height, this.angle, i, region);
      if (choosePane(width, height, this.angle, i, region) && !resized) this.hops += 1;
      const { pane } = region;
      if (pane.x !== x || pane.y !== y || pane.width !== w || pane.height !== h) moved = true;
    }
    if (moved || !(Math.abs(wrapAngle(this.angle - this.told)) < TOLD_EVERY)) {
      this.told = this.angle;
      this.revision += 1;
    }
  }

  /** Whose part of the screen a place is in, page pixels from the canvas's top-left corner: 0 or 1. */
  ownerAt(x: number, y: number): number {
    return ownerAt(x, y, this.width, this.height, this.angle);
  }

  /**
   * How many times what its shape alone would show a camera with the whole
   * screen shows, so that a child is as big in her part of an angled screen
   * as she is in her half of a straight one, and nothing changes size when
   * the line turns straight. 1 on a wide screen; more on a tall one, whose
   * halves are one above the other.
   */
  static frameTimes(width: number, height: number): number {
    const half = halves({ x: 0, y: 0, width, height }, splitAxis(width, height))[0];
    const inHalf = cameraViewHalfHeight(half.width / Math.max(1, half.height)) / Math.max(1, half.height);
    const inWhole = cameraViewHalfHeight(width / Math.max(1, height)) / Math.max(1, height);
    return inHalf / inWhole;
  }
}
