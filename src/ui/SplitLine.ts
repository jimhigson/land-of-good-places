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
export class SplitLine {
  private readonly root: HTMLElement;
  private axis: SplitAxis | null = null;
  private shown = false;
  private easing = true;

  /** Under the players' panes, so that whatever covers a half covers its side of the line too. */
  constructor(uiRoot: HTMLElement) {
    const root = document.createElement('div');
    root.className = 'split-line';
    root.setAttribute('aria-hidden', 'true');
    root.dataset.shown = 'false';
    root.dataset.eased = 'true';
    root.hidden = true;
    root.append(document.createElement('i'), document.createElement('i'));
    uiRoot.insertBefore(root, uiRoot.querySelector('.player-pane'));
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

  dispose(): void {
    this.root.remove();
  }
}
