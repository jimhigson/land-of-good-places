/**
 * **Zooming by holding a button**: `+` and `-`, or a controller's triggers.
 *
 * Answers are natural logs, so a second of holding is the same ratio wherever
 * the zoom starts, and speeds are per second, so they do not depend on the
 * frame rate.
 */

/** A key held: this many natural logs a second. The park's whole range is about 2.6. */
export const KEY_ZOOM_RATE = 1;
/** A trigger pulled all the way, clearly faster than a key. */
export const TRIGGER_ZOOM_RATE = 2.6;
/** Over 1, so the first half of a trigger's travel is the careful half. */
const TRIGGER_CURVE = 1.5;
/** What a quick tap is worth: about one notch of the wheel at the ordinary zoom. */
export const TAP_ZOOM = 0.15;
/** Let go within this many seconds, it was a tap. */
const TAP_SECONDS = 0.25;

/** The speed one zoom button asks for: `pull` is a trigger's travel, 0..1; `key` anything held that has none. */
export function zoomRate(pull: number, key: boolean): number {
  return Math.max(key ? KEY_ZOOM_RATE : 0, TRIGGER_ZOOM_RATE * Math.pow(pull, TRIGGER_CURVE));
}

export class HoldZoom {
  /** Which way this hold goes; 0 when nothing is held. */
  private direction = 0;
  private seconds = 0;
  private moved = 0;
  private lastFrame = -1;

  /**
   * This frame's share, for a signed `rate` a second. A hold that nobody asked
   * about for a frame is over: whoever had the controls then has them no more.
   */
  step(rate: number, frame: number, dt: number): number {
    if (frame !== this.lastFrame + 1) this.direction = 0;
    this.lastFrame = frame;

    const direction = Math.sign(rate);
    let amount = 0;
    if (direction !== this.direction) {
      // Let go of a tap: what it had left to give. So a tap is worth the same
      // however few frames it lasted.
      if (this.direction !== 0 && this.seconds < TAP_SECONDS) {
        amount = this.direction * Math.max(0, TAP_ZOOM - this.moved);
      }
      this.direction = direction;
      this.seconds = 0;
      this.moved = 0;
    }
    if (direction !== 0) {
      this.seconds += dt;
      this.moved += Math.abs(rate) * dt;
      amount += rate * dt;
    }
    return amount;
  }
}
