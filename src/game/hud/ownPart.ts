/** A part of the screen, in CSS pixels from its top left. */
interface Part {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** How far each side of a child's own part of the screen is in from the screen's, CSS pixels. */
export interface OwnInsets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

const WHOLE: OwnInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * **Where a child's own part of the screen is**, as the page wants it: what
 * to keep in from each edge of the screen so that something of hers (a layer
 * that takes her presses, a button) is over her picture and no other child's.
 *
 * `own` is her picture, `all` every picture drawn. In one picture of them
 * both (`split` false) there is no part that is hers alone: the whole screen.
 */
export function ownInsets(own: Part, all: readonly Part[], split: boolean): OwnInsets {
  if (!split) return WHOLE;
  let right = 0;
  let bottom = 0;
  for (const part of all) {
    right = Math.max(right, part.x + part.width);
    bottom = Math.max(bottom, part.y + part.height);
  }
  return {
    top: Math.max(0, own.y),
    right: Math.max(0, right - own.x - own.width),
    bottom: Math.max(0, bottom - own.y - own.height),
    left: Math.max(0, own.x),
  };
}

const SIDES = ['top', 'right', 'bottom', 'left'] as const;

/**
 * Player one's own part of the screen, for what is still the page's and not
 * her pane's: `--own-part-top`, `-right`, `-bottom`, `-left` on `root`
 * (style.css's `.keeper-talk` keeps inside them). With one player none is
 * set, and each reads as nothing.
 */
export function setOwnPart(root: HTMLElement, insets: OwnInsets | null): void {
  for (const side of SIDES) {
    if (insets) root.style.setProperty(`--own-part-${side}`, `${insets[side]}px`);
    else root.style.removeProperty(`--own-part-${side}`);
  }
}
