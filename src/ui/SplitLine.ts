import './splitLine.css';
import type { SplitAxis } from '../game/views/ViewLayout';

/**
 * **The line between two players' halves**: two bands, each the colour of
 * the child beside it (`game/session/playerColours.ts`, on the page as
 * `--player-0` and `--player-1`). Jim, 1 Jan 2027: *"a line between them,
 * drawn in two bands, with the player's colours on each side of the band"*.
 *
 * It grows from the screen's edge when the screen splits and shrinks back to
 * it when the pictures join; the style sheet does the moving, so nothing is
 * written to the page in a frame in which nothing has changed.
 */
/** A turn smaller than this is not written to the page, radians: under half a pixel at the end of the longest line. */
const TURNED = 0.0004;

export class SplitLine {
  private readonly root: HTMLElement;
  private axis: SplitAxis | null = null;
  private shown = false;
  private easing = true;

  /** Under everything else on the page: whatever covers a half covers its side of the line too. */
  constructor(uiRoot: HTMLElement) {
    const root = document.createElement('div');
    root.className = 'split-line';
    root.setAttribute('aria-hidden', 'true');
    root.dataset.shown = 'false';
    root.dataset.eased = 'true';
    root.hidden = true;
    root.append(document.createElement('i'), document.createElement('i'));
    uiRoot.prepend(root);
    this.root = root;
  }

  /**
   * Which way the screen is divided (null: it is not, and there is no line),
   * whether the line is out, and whether it grows or shrinks to that
   * (`eased`) or is simply there or gone. Free unless one has changed.
   */
  set(axis: SplitAxis | null, shown: boolean, eased: boolean): void {
    const { root } = this;
    if (axis !== this.axis) {
      this.axis = axis;
      root.hidden = axis === null;
      if (axis) root.dataset.axis = axis;
    }
    if (eased !== this.easing) {
      this.easing = eased;
      root.dataset.eased = String(eased);
    }
    if (shown !== this.shown) {
      this.shown = shown;
      root.dataset.shown = String(shown);
    }
  }

  /**
   * **The line at any angle** (two players' angled split): `angle` is its
   * normal, radians, the way from player one's side to player two's in the
   * page's own axes; null for the straight line {@link set}'s axis says.
   * Free unless it has turned far enough to see.
   */
  turn(angle: number | null): void {
    const { root } = this;
    if (angle === null) {
      if (this.angled) {
        this.angled = false;
        this.angle = NaN;
        delete root.dataset.angled;
        root.style.removeProperty('rotate');
      }
      return;
    }
    if (!this.angled) {
      this.angled = true;
      root.dataset.angled = 'true';
    }
    if (Math.abs(angle - this.angle) < TURNED) return;
    this.angle = angle;
    root.style.rotate = `${angle.toFixed(4)}rad`;
  }
  private angled = false;
  private angle = NaN;

  dispose(): void {
    this.root.remove();
  }
}
