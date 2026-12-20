/**
 * **A long journey fast-forwards the world.** The one owner of how fast game
 * time runs against the wall clock.
 *
 * Jim, 19 December 2026: *"instead of running super-fast, time should speed up
 * when travelling a long way."* A long tapped (or map-picked, or chip-asked)
 * walk used to be a dash: she alone ran at up to 85 m/s while the park went on
 * at its own pace. Now she walks at her own speed and **everything** runs
 * faster while she does — the clock and the sky, the crowd, the pets, the
 * rides — because every system reads one `frameContext.dt`, and this is what
 * makes it. It is pause turned the other way: pause gives the world no time,
 * this gives it more.
 *
 * How much faster is still `tapDash.ts`'s curve (a journey of 1.5 s or less at
 * a walk is real time; longer ones are fast-forwarded so that the longest
 * routes in the park take about 4 s door to door), asked of `TapNavigator`
 * every frame as `timeScale`. This class only decides how the world gets
 * there:
 *
 * - **It eases in.** The scale rises at a steady rate in proportion to itself
 *   ({@link WARP_RISE_PER_SECOND}), so a jump from real time to eleven times it
 *   takes about half a second and reads as the world winding up, not a cut.
 * - **It eases out on the journey's own terms.** Near the end the navigator
 *   asks for less and less (`dashBoostNow`, an exponential brake over the last
 *   couple of metres), and this follows at once, so she arrives at real time,
 *   walking into the marker exactly as a short walk does.
 * - **A journey taken away stops it at once.** A thumb on the stick, a ride, a
 *   new short tap: the very next frame is real time, so whatever she pressed
 *   is not fast-forwarded with her.
 * - **A hitch is not fast-forwarded** (#745's QA, moved here from
 *   `FrameStrides`). A frame much longer than the recent ones (the first tap of
 *   a session plans a lattice; that frame can be half a second) adds only a
 *   typical frame's worth of extra time, so the world never jumps.
 *
 * And nothing is handed a step it cannot take. `FrameStrides` cuts her part of
 * a fast frame into strides no longer than `DASH_STRIDE`, and `Game.tick` steps
 * the physics in slices no longer than `Physics`'s `MAX_STEP`.
 */

/**
 * How fast the speed-up winds up, in e-folds a second: the scale is multiplied
 * by `e` every this-many-th of a second until it reaches what the journey
 * asked for. From real time to the fastest journey in the park (about 11×)
 * takes `ln 11 / 5` ≈ 0.5 s; a 50 m journey (2.5×) under a fifth of one.
 */
export const WARP_RISE_PER_SECOND = 5;

/**
 * A frame longer than this many times the recent typical frame is a hitch, and
 * only this many typical frames of it are fast-forwarded. See {@link TimeWarp}.
 */
export const WARP_HITCH_FRAMES = 1.25;

/**
 * **The most of any one frame that is fast-forwarded**, real seconds: a 30 fps
 * frame's hitch allowance. A device steadily slower than that (12 fps, clamped
 * at `MAX_FRAME_DELTA`) learns its long frame as typical, and fast-forwarding
 * all of it handed every system in the park 0.675 s at once at the fastest
 * journey's speed-up; held to this, the longest frame anywhere is the one
 * `check:tap-dash` bounds (a hitch at 30 fps, 0.38 s), and the slow device's
 * journey simply takes longer. 60 and 30 fps are untouched.
 */
export const WARP_STEADY_MAX = WARP_HITCH_FRAMES / 30;

export class TimeWarp {
  private scaleValue = 1;
  /**
   * The recent typical frame, in real seconds — an average that a single long
   * frame moves only a tenth of the way.
   */
  private typicalDt = 1 / 60;

  /** Game seconds per real second, as of the last {@link advance}. 1 = real time. */
  get scale(): number {
    return this.scaleValue;
  }

  /** Starts the typical frame at `dt`, as a device steadily running at it would have it. */
  settleAt(dt: number): void {
    this.typicalDt = dt;
  }

  /** Back to real time, now. */
  stop(): void {
    this.scaleValue = 1;
  }

  /**
   * One frame of `realDt` real seconds, while the journey asks for the world
   * to run `wanted` times faster: returns the game seconds the frame lasts.
   * Exactly `realDt` whenever the scale is 1.
   */
  advance(realDt: number, wanted: number): number {
    const target = wanted > 1 ? wanted : 1;
    // **A frame in which no time passes** — the world held for an iris or a
    // lazy room under `?clock=` (`core/checkClock.ts` draws every frame as a
    // tick of 0) — is not a frame of time: it teaches the typical frame
    // nothing (dragged to 0 by held frames, the next real frame read as a
    // hitch and the speed-up crawled) and winds nothing up. An ended journey
    // still ends here, so what is drawn is never sped up.
    if (!(realDt > 0)) {
      if (target < this.scaleValue) this.scaleValue = target;
      return 0;
    }
    const typical = this.typicalDt;
    this.typicalDt += (realDt - typical) * 0.1;
    // The part of this frame that may be fast-forwarded: all of an ordinary
    // frame, a typical frame's worth of a hitch, and never more than
    // {@link WARP_STEADY_MAX}.
    const steady = Math.min(realDt, typical * WARP_HITCH_FRAMES, WARP_STEADY_MAX);
    this.scaleValue =
      target <= this.scaleValue ? target : Math.min(target, this.scaleValue * Math.exp(WARP_RISE_PER_SECOND * steady));
    if (this.scaleValue === 1) return realDt;
    return realDt + (this.scaleValue - 1) * steady;
  }
}
