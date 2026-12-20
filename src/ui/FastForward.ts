import { ART } from '../art/style/artPalette';
import { hexToCss } from '../core/palette';

/**
 * **Fast-forward, on screen.** While a long journey speeds the world up
 * (`entities/timeWarp.ts`), the edges of the screen blur and streak, and a
 * ⏩ blinks in the middle, the way a TV's on-screen display does when you
 * hold fast-forward.
 *
 * Jim, 19 December 2026: *"when fast-forwarding, show speed blur, and a
 * fast-forward icon in the middle of the screen, flashing like a TV OSD."*
 *
 * Driven by one number, the world's time scale this frame ({@link update}),
 * so it comes and goes exactly as the speed-up eases in and out, and is gone
 * the frame a journey is taken away.
 *
 * **Cheap on purpose**: the budget is 120 fps. It is DOM over the canvas, not
 * a post-processing pass in the renderer. The blur is a single
 * `backdrop-filter` that the compositor runs, masked to the edges so the middle
 * of the screen, where she is, stays sharp. The streaks are one
 * `repeating-conic-gradient`, moved only by a CSS transform. The blink is a
 * CSS animation. A frame writes the DOM only when the shown strength changes
 * by a step, which is never while the world runs at real time. The styles are
 * the `.fast-forward` rules in `style.css`.
 *
 * **Nothing here may sit above an opacity, filter or mask.** Each of those
 * makes its element a backdrop root, and a `backdrop-filter` under one blurs
 * nothing at all. So the strength goes on the blur and the streaks
 * themselves, as `--ff`, and never on their parent.
 */

/** The time scale at and below which nothing is shown: the very start of the ease-in and the very end of the ease-out. */
const SHOWN_ABOVE = 1.15;
/** The time scale at which the blur and streaks are at full strength. */
const FULL_AT = 3;
/** Steps the strength is written in: 0.02, so an ease is about fifty DOM writes and real time is none. */
const STEPS = 50;

export class FastForwardOverlay {
  private readonly root: HTMLElement;
  private shown = 0;
  private iconOn = false;

  /** Mounted first in `host`, so everything else in the HUD draws over it. */
  constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'fast-forward';
    this.root.setAttribute('aria-hidden', 'true');

    const blur = document.createElement('div');
    blur.className = 'fast-forward__blur';
    const lines = document.createElement('div');
    lines.className = 'fast-forward__lines';
    const icon = document.createElement('div');
    icon.className = 'fast-forward__icon';
    // Two fat rounded triangles, white with the park's ink round them: the
    // ⏩ every remote control has, drawn rather than an emoji, so it looks the
    // same on every phone.
    const ink = hexToCss(ART.ink);
    icon.innerHTML =
      `<svg viewBox="0 0 120 80" xmlns="http://www.w3.org/2000/svg">` +
      `<g fill="#fffdf8" stroke="${ink}" stroke-width="7" stroke-linejoin="round">` +
      `<path d="M10 10 L58 40 L10 70 Z"/><path d="M58 10 L106 40 L58 70 Z"/>` +
      `</g></svg>`;
    this.root.append(blur, lines, icon);
    host.prepend(this.root);
  }

  /** The element, for a check or a capture to find. */
  get element(): HTMLElement {
    return this.root;
  }

  /**
   * The world's time scale this frame: 1 (real time, or paused) hides it all.
   */
  update(scale: number): void {
    const raw = (scale - SHOWN_ABOVE) / (FULL_AT - SHOWN_ABOVE);
    const strength = Math.round(Math.min(1, Math.max(0, raw)) * STEPS) / STEPS;
    if (strength !== this.shown) {
      if ((strength > 0) !== (this.shown > 0)) this.root.classList.toggle('fast-forward--on', strength > 0);
      this.root.style.setProperty('--ff', String(strength));
      this.shown = strength;
    }
    const iconOn = scale > SHOWN_ABOVE;
    if (iconOn !== this.iconOn) {
      this.root.classList.toggle('fast-forward--icon', iconOn);
      this.iconOn = iconOn;
    }
  }

  dispose(): void {
    this.root.remove();
  }
}
