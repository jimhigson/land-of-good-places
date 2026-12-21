/**
 * **How far down the Cute-o-dex shelf she has scrolled, and how it moves** —
 * a finger's drag, the fling it leaves behind, the bounce at either end, a
 * mouse wheel or a trackpad, and the glide that brings a chosen cubby into
 * view.
 *
 * The shelf is drawn in 3D (`DexShelfView`), so the page does none of this for
 * it; what it does do is the thing the page's own scrolling could not — it
 * moves the shelf *in the frame that draws it*, so nothing on the shelf can
 * ever be drawn a frame behind anything else.
 *
 * Pure arithmetic on a clock the caller passes in (seconds), so it is tested
 * without a browser (`test/ui/dexShelfScroll.test.ts`).
 */

/**
 * A fling's speed falls by e every this many seconds — the classic kinetic
 * scrolling constant, which is what a phone's own lists feel like.
 */
const FLING_TIME_CONSTANT = 0.325;
/** Slower than this, in px/s, and a released finger leaves the shelf where it is. */
const FLING_MIN_SPEED = 60;
/** A fling stops once it is this slow. */
const FLING_STOP_SPEED = 8;
/** Only the finger's last this-many seconds count towards the speed it lets go at. */
const RELEASE_WINDOW = 0.1;
/** How hard the bounce at either end pulls back (rad/s): critically damped, settled in about a third of a second. */
const BOUNCE_STIFFNESS = 14;
/** Dragged past an end, the shelf follows the finger less and less — this much of the view's height at most. */
const RUBBER_BAND = 0.55;
/** A wheel step this big or more is a mouse's notch, and glides; smaller is a trackpad, and follows exactly. */
const WHEEL_NOTCH = 50;
const WHEEL_GLIDE = 0.14;

type Motion =
  | { readonly kind: 'rest' }
  | { readonly kind: 'drag'; readonly grabY: number; readonly grabPos: number }
  | { readonly kind: 'fling'; readonly start: number; readonly from: number; readonly speed: number }
  | { readonly kind: 'bounce'; readonly start: number; readonly bound: number; readonly offset: number; readonly speed: number }
  | { readonly kind: 'glide'; readonly start: number; readonly from: number; readonly to: number; readonly duration: number };

export class ShelfScroll {
  /** How far down the shelf the view's top is, CSS pixels. */
  pos = 0;
  private max = 0;
  /** The view's height, for the rubber band. */
  private view = 1;
  private dpr = 1;
  private motion: Motion = { kind: 'rest' };
  private readonly samples: { t: number; pos: number }[] = [];

  /** The furthest the shelf scrolls (its height less the view's), and the view's height. */
  setRange(max: number, view: number, dpr: number): void {
    this.max = Math.max(0, max);
    this.view = Math.max(1, view);
    this.dpr = Math.max(1, dpr);
    if (this.motion.kind === 'rest') this.pos = this.snap(clamp(this.pos, 0, this.max));
  }

  get limit(): number {
    return this.max;
  }

  /** True while the shelf is moving by itself — a fling, a bounce or a glide. */
  get moving(): boolean {
    return this.motion.kind === 'fling' || this.motion.kind === 'bounce' || this.motion.kind === 'glide';
  }

  /** How fast a fling (or the bounce it ends in) is carrying the shelf at `t`, px/s — 0 when nothing is. */
  flingSpeed(t: number): number {
    const motion = this.motion;
    if (motion.kind === 'fling') return Math.abs(motion.speed * Math.exp(-(t - motion.start) / FLING_TIME_CONSTANT));
    if (motion.kind === 'bounce') {
      const elapsed = t - motion.start;
      const w = BOUNCE_STIFFNESS;
      const b = motion.speed + w * motion.offset;
      return Math.abs((b - w * (motion.offset + b * elapsed)) * Math.exp(-w * elapsed));
    }
    return 0;
  }

  get dragging(): boolean {
    return this.motion.kind === 'drag';
  }

  /** A finger (or a mouse button) goes down at screen height `y`: whatever was moving stops under it. */
  grab(t: number, y: number): void {
    this.step(t);
    this.motion = { kind: 'drag', grabY: y, grabPos: this.pos };
    this.samples.length = 0;
    this.samples.push({ t, pos: this.pos });
  }

  /** The finger is at `y` now. The shelf goes with it exactly, and gives way past either end. */
  drag(t: number, y: number): void {
    if (this.motion.kind !== 'drag') return;
    const raw = this.motion.grabPos + (this.motion.grabY - y);
    this.pos = this.rubber(raw);
    this.samples.push({ t, pos: this.pos });
    while (this.samples.length > 2 && t - (this.samples[0]?.t ?? t) > RELEASE_WINDOW) this.samples.shift();
  }

  /** The finger lifts: the shelf flies on at the speed it was going, or springs back inside its ends. */
  release(t: number): void {
    if (this.motion.kind !== 'drag') return;
    const first = this.samples[0];
    const last = this.samples[this.samples.length - 1];
    let speed = 0;
    // A finger that stopped before it lifted leaves the shelf still.
    if (first && last && last.t > first.t && t - last.t < RELEASE_WINDOW) speed = (last.pos - first.pos) / (last.t - first.t);
    this.samples.length = 0;
    if (this.pos < 0 || this.pos > this.max) {
      this.bounce(t, speed);
      return;
    }
    if (Math.abs(speed) < FLING_MIN_SPEED) {
      this.settle();
      return;
    }
    this.motion = { kind: 'fling', start: t, from: this.pos, speed };
  }

  /** A wheel or a trackpad moved by `delta` CSS pixels. */
  wheel(t: number, delta: number): void {
    this.step(t);
    if (Math.abs(delta) >= WHEEL_NOTCH) {
      const target = this.motion.kind === 'glide' ? this.motion.to : this.pos;
      this.glideTo(t, target + delta, WHEEL_GLIDE);
      return;
    }
    this.pos = this.snap(clamp(this.pos + delta, 0, this.max));
    this.motion = { kind: 'rest' };
  }

  /** Glides to `target` over `duration` seconds — or jumps there, given 0. */
  glideTo(t: number, target: number, duration: number): void {
    const to = this.snap(clamp(target, 0, this.max));
    if (duration <= 0 || Math.abs(to - this.pos) < 0.5) {
      this.pos = to;
      this.motion = { kind: 'rest' };
      return;
    }
    this.motion = { kind: 'glide', start: t, from: this.pos, to, duration };
  }

  /** Where the shelf is at time `t`. True while it is still moving. */
  step(t: number): boolean {
    const motion = this.motion;
    switch (motion.kind) {
      case 'rest':
      case 'drag':
        return false;
      case 'fling': {
        const elapsed = t - motion.start;
        const decay = Math.exp(-elapsed / FLING_TIME_CONSTANT);
        const pos = motion.from + motion.speed * FLING_TIME_CONSTANT * (1 - decay);
        const speed = motion.speed * decay;
        if (pos < 0 || pos > this.max) {
          // Flown into an end: it bounces off it, carrying the speed it hit with.
          const bound = pos < 0 ? 0 : this.max;
          this.pos = pos;
          this.motion = { kind: 'bounce', start: t, bound, offset: pos - bound, speed };
          return true;
        }
        this.pos = pos;
        if (Math.abs(speed) < FLING_STOP_SPEED) this.settle();
        return true;
      }
      case 'bounce': {
        // A critically damped spring: x(t) = (A + B t) e^(-wt).
        const elapsed = t - motion.start;
        const w = BOUNCE_STIFFNESS;
        const a = motion.offset;
        const b = motion.speed + w * a;
        const offset = (a + b * elapsed) * Math.exp(-w * elapsed);
        this.pos = motion.bound + offset;
        if (elapsed > 0.1 && Math.abs(offset) < 0.25) {
          this.pos = motion.bound;
          this.motion = { kind: 'rest' };
        }
        return true;
      }
      case 'glide': {
        const through = Math.min(1, (t - motion.start) / motion.duration);
        const eased = 1 - (1 - through) ** 3;
        this.pos = motion.from + (motion.to - motion.from) * eased;
        if (through >= 1) {
          this.pos = motion.to;
          this.motion = { kind: 'rest' };
        }
        return true;
      }
    }
  }

  /** Stops dead where it is, snapped to the device pixel grid so the painted plates are crisp. */
  stop(): void {
    this.settle();
  }

  private settle(): void {
    this.pos = this.snap(clamp(this.pos, 0, this.max));
    this.motion = { kind: 'rest' };
  }

  private bounce(t: number, speed: number): void {
    const bound = this.pos < 0 ? 0 : this.max;
    this.motion = { kind: 'bounce', start: t, bound, offset: this.pos - bound, speed };
  }

  /** Past an end, each further pixel dragged moves the shelf less: iOS's own curve. */
  private rubber(raw: number): number {
    const band = (over: number): number => (1 - 1 / ((over * RUBBER_BAND) / this.view + 1)) * this.view;
    if (raw < 0) return -band(-raw);
    if (raw > this.max) return this.max + band(raw - this.max);
    return raw;
  }

  private snap(value: number): number {
    return Math.round(value * this.dpr) / this.dpr;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
