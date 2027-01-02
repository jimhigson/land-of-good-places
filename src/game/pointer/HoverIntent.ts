import { Matrix4 } from 'three';
import type { FrameContext, GameSystem } from '../../core/types';
import type { ScreenPoint } from '../../core/input/PointerControls';
import { TapMarker } from '../../art/models/tapMarker';
import { newClickIntent, resolveClick, type ClickDeps, type ClickIntent } from './clickIntent';
import type { MouseCursor } from './cursors';

export interface HoverDeps {
  readonly clicks: ClickDeps;
  readonly cursor: MouseCursor;
  /**
   * The mouse is not pointing at the park: it is off it, or lying where it
   * was left while she uses a controller or walks with the keys
   * (`Selection.pointerIdle`). The thing under it is not lit then either.
   */
  idle(): boolean;
  /** She is moving herself, with the keys or a stick: no spot is marked for a walk she is not asking for. */
  steering(): boolean;
  /** What her picture is drawn through: while it has not moved and the mouse has not, the answer is asked less often. */
  view(): { readonly matrixWorld: Matrix4 };
  /** The real clock, milliseconds. `performance.now` unless a test keeps its own. */
  now?(): number;
}

/**
 * **How often the question is asked**, in milliseconds of the real clock.
 * Finding the ground under the mouse is the dear part: the tap's own pick, a
 * march down the ray from a camera some 90 m up, 0.44 ms on the M4 this was
 * built on. So not every frame: every {@link ASK_EVERY_MS} while the mouse or
 * the picture is moving (30 times a second whatever the screen's rate: 0.11 ms
 * a frame on average at 120 frames), and every {@link ASK_STILL_MS} while both
 * are still, when only the park itself can have changed the answer.
 */
export const ASK_EVERY_MS = 33;
export const ASK_STILL_MS = 240;

/**
 * **What the mouse says before it is clicked**: the cursor for what a click
 * where it is would do, and the spot on the ground she would walk to
 * (`clickIntent.ts` has Jim's words).
 *
 * In the frame and never on a mouse event: an event only leaves the place
 * ({@link hover}). The answer can change with the mouse still, as she walks
 * and the picture moves under it, so it is asked again and again while the
 * mouse is pointing at the park ({@link ASK_EVERY_MS}), through the same
 * {@link resolveClick} the click itself goes through. Nothing is allocated
 * in asking, and the cursor is written only when it changes (`MouseCursor`).
 *
 * Only a mouse comes here. A finger has no hover and a controller has no
 * pointer, so neither sees a cursor or a spot.
 */
export class HoverIntent implements GameSystem {
  readonly name = 'hover-intent';
  /** The spot a click would send her to, fainter than the one she is walking to. Add {@link group} to the scene once. */
  private readonly marker = new TapMarker(true);
  private readonly deps: HoverDeps;
  private readonly point = { owner: 0, ndcX: 0, ndcY: 0 };
  private pointing = false;
  /** What a click would do where the mouse is: as of the last frame it pointed at anything. */
  readonly intent: ClickIntent = newClickIntent();
  /** Is {@link intent} this frame's: the mouse is pointing. */
  live = false;

  constructor(deps: HoverDeps) {
    this.deps = deps;
  }

  get group(): TapMarker['root'] {
    return this.marker.root;
  }

  /** Where the mouse is on her picture, or null once it has left the park. From the pointer's hover. */
  hover(point: ScreenPoint | null): void {
    this.pointing = point !== null;
    if (!point) return;
    if (point.ndcX !== this.point.ndcX || point.ndcY !== this.point.ndcY) this.moved = true;
    this.point.ndcX = point.ndcX;
    this.point.ndcY = point.ndcY;
  }

  update({ dt, elapsed }: FrameContext): void {
    const { deps, point, marker } = this;
    // Over another player's picture she points at nothing of her own, but the cursor still has to say so.
    const other = Math.abs(point.ndcX) > 1 || Math.abs(point.ndcY) > 1;
    const live = this.pointing && (other || !deps.idle());
    if (!live) {
      this.live = false;
      deps.cursor.show('plain');
      this.fade(dt, elapsed);
      return;
    }
    const { matrixWorld } = deps.view();
    const moved = this.moved || !this.askedFrom.equals(matrixWorld);
    const now = deps.now ? deps.now() : performance.now();
    // At once when the mouse comes onto the park; after that, every so often.
    if (!this.live || now - this.askedAt >= (moved ? ASK_EVERY_MS : ASK_STILL_MS)) {
      this.live = true;
      this.askedAt = now;
      this.moved = false;
      this.askedFrom.copy(matrixWorld);
      const intent = resolveClick(deps.clicks, point, true, this.intent);
      deps.cursor.show(intent.cursor);
      if (intent.spot) marker.moveTo(intent.at.x, intent.at.y, intent.at.z);
    }
    if (!this.intent.spot || deps.steering() || dt <= 0) this.fade(dt, elapsed);
    else marker.update(dt, elapsed, true);
  }
  private moved = false;
  private askedAt = 0;
  private readonly askedFrom = new Matrix4();

  dispose(): void {
    this.deps.cursor.show('plain');
    this.marker.dispose();
  }

  /** The spot goes: faded while the park runs, at once while it stands still. */
  private fade(dt: number, elapsed: number): void {
    if (dt > 0) this.marker.update(dt, elapsed, false);
    else this.marker.hide();
  }
}
