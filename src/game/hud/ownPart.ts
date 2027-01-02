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
export function ownInsets(own: Part, all: readonly Part[], split: boolean, screen?: Part): OwnInsets {
  if (!split) return WHOLE;
  // `screen`: the whole of it, where the parts do not cover it between them (an angled split's panes).
  let right = screen ? screen.x + screen.width : 0;
  let bottom = screen ? screen.y + screen.height : 0;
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
 * Where player one's own purse and buttons go on an angled screen, which are
 * the page's still: `--own-hud-top`, `-right`, `-bottom`, `-left` on `root`
 * (style.css's `#ui-root` keeps its rows inside them), so that they are in
 * the corner of the display her part holds and never over the other
 * child's. Null: none is set, the straight split and one player, where they
 * are where they always were.
 */
export function setOwnHud(root: HTMLElement, insets: OwnInsets | null, right = false, down = false, across = 3): void {
  // Which corner of the display hers is: her rows go to that corner of her part (style.css).
  if (insets && right) root.dataset.ownRight = 'true';
  else delete root.dataset.ownRight;
  if (insets && down) root.dataset.ownDown = 'true';
  else delete root.dataset.ownDown;
  // How many of her buttons there is room for side by side (`angledRule.ts`'s `buttonsAcross`).
  if (insets && across < 3) root.dataset.ownAcross = String(across);
  else delete root.dataset.ownAcross;
  for (const side of SIDES) {
    if (insets) root.style.setProperty(`--own-hud-${side}`, `${insets[side]}px`);
    else root.style.removeProperty(`--own-hud-${side}`);
  }
}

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
