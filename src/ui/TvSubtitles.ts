/**
 * **The hotel telly's subtitles, and where everything goes on the screen
 * while she watches** — what each show's narrator, host or characters are
 * saying while she sits watching the big telly in her suite
 * (`world/hotel/tv/SuiteTv.ts`).
 *
 * Jim, 21 Dec 2026, looking at the telly on a laptop: *"the subtitles are
 * taking up so much of the screen it is crazy, just show them in the huge
 * amount of free space we have, move the remote to the side and put it at
 * the bottom of the display"*. So ({@link tvLayout}, the one owner of it):
 *
 * - **The subtitles are never on the picture.** They go along the bottom of
 *   the window, centred, a size smaller than they were (still the TEXT RULE's
 *   shared sizes), on a dark pill that hugs the words.
 * - **The remote goes in the bottom corner**, beside them — still the real
 *   remote, in the world, pressed by tap, key or pad (`art/models/tvRemote.ts`).
 * - **The telly and her pets fill the rest**: on a window wider than tall,
 *   the part above the subtitles and clear of the remote's side; on a phone
 *   held upright, the top of it, the subtitles and the remote under them in
 *   the free space below.
 * - **And the picture is never less than 60% of the window's width** — Jim,
 *   the same day: *"I want the field of view narrower, so the tv takes up
 *   more of the display - should not be below 60% of the device screen"*.
 *   Where the telly and her pets together would come out smaller, the view
 *   zooms in on the picture and her pets go down off the bottom of the
 *   screen as far as they must ({@link TvLayout.picture}).
 */

/** A box in the window, each edge a fraction of the window's width or height (0 left/top, 1 right/bottom). */
export interface ScreenBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Where the three things on the screen go while she watches, each a box of the window. */
export interface TvLayout {
  /** The telly and her pets are fitted into this. Neither the subtitles nor the remote are ever in it. */
  readonly clear: ScreenBox;
  /** The remote, in the bottom corner: fitted into this, against its bottom right. */
  readonly remote: ScreenBox;
  /** The subtitles: centred across this, sat on its bottom edge. */
  readonly subtitles: ScreenBox;
  /**
   * **The least the picture is drawn at**: the telly's shape, {@link PICTURE_LEAST_OF_WIDTH}
   * of the window's width, centred across the clear box at its top. Inside the
   * clear box, so the view zoomed in to it still has neither the subtitles
   * nor the remote on the picture.
   */
  readonly picture: ScreenBox;
}

/** What the subtitles are the subtitles of. */
export interface TvSubtitleModel {
  /** What is being said on the telly this moment, or null. */
  subtitle(): string | null;
  /** The telly's picture: its height for its width. */
  readonly pictureTallPerWide: number;
}

/** The sizes {@link tvLayout} lays out with, CSS pixels. */
export interface TvLayoutSizes {
  readonly width: number;
  readonly height: number;
  /** The root UI scale (the TEXT RULE's one size), pixels to the rem. */
  readonly rem: number;
  /** One line of subtitle, as drawn, and the pill's padding above and below it together. */
  readonly line: number;
  readonly pad: number;
  /** The telly's picture: its height for its width. */
  readonly pictureTallPerWide: number;
}

/**
 * **Where everything goes** — see the header. Two ways of arranging it, and
 * whichever lets the telly and her pets be bigger:
 *
 * - **Beside**: the remote in the bottom right corner and the subtitles along
 *   the bottom, between it and its mirror on the left; the telly over the
 *   subtitles, kept off the remote's side (and so the other side too, to
 *   stay centred). A window wider than tall.
 * - **Above**: the remote in the bottom right corner, the subtitles across
 *   the window just over it, and the telly over them. A phone held upright,
 *   where the strip beside the remote is too narrow to read.
 */
export function tvLayout(sizes: TvLayoutSizes): TvLayout {
  const width = Math.max(1, sizes.width);
  const height = Math.max(1, sizes.height);
  const { rem, line, pad } = sizes;
  const edge = EDGE_REM * rem;
  const gap = GAP_REM * rem;
  const remoteTall = Math.min(REMOTE_TALL_REM * rem, REMOTE_MOST_OF_HEIGHT * height);
  const remote = {
    left: width - edge - remoteTall * REMOTE_WIDE_PER_TALL,
    top: height - edge - remoteTall,
    right: width - edge,
    bottom: height - edge,
  };
  /** The subtitles' height, for a strip this wide: one line where the longest line fits on one, else two. */
  const band = (across: number): number => (across >= SUBTITLE_ONE_LINE_REM * rem ? 1 : 2) * line + pad;

  const inset = width - remote.left + gap;
  const besideBand = band(width - 2 * inset);
  const beside = {
    clear: { left: inset, top: 0, right: width - inset, bottom: height - edge - besideBand - gap },
    subtitles: { left: inset, top: height - edge - besideBand, right: width - inset, bottom: height - edge },
  };
  const aboveBottom = remote.top - gap;
  const aboveBand = band(width - 2 * edge);
  const above = {
    clear: { left: 0, top: 0, right: width, bottom: aboveBottom - aboveBand - gap },
    subtitles: { left: edge, top: aboveBottom - aboveBand, right: width - edge, bottom: aboveBottom },
  };
  // How big the telly and her pets come out in a box: whichever way runs out first.
  const room = (box: { left: number; top: number; right: number; bottom: number }): number =>
    Math.min(box.right - box.left, (box.bottom - box.top) / CONTENT_TALL_PER_WIDE);
  const besideReads = width - 2 * inset >= SUBTITLE_NARROWEST_REM * rem;
  const pick = besideReads && room(beside.clear) >= room(above.clear) ? beside : above;
  const fraction = (box: { left: number; top: number; right: number; bottom: number }): ScreenBox => ({
    left: box.left / width,
    top: Math.max(0, box.top) / height,
    right: box.right / width,
    bottom: Math.max(0, box.bottom) / height,
  });
  // The picture at its least, at the top of the clear box and across its middle — never out of it.
  const clear = pick.clear;
  const top = clear.top + PICTURE_TOP_REM * rem;
  const across = Math.max(
    0,
    Math.min(PICTURE_LEAST_OF_WIDTH * width, clear.right - clear.left, (clear.bottom - top) / Math.max(1e-6, sizes.pictureTallPerWide)),
  );
  const middle = (clear.left + clear.right) / 2;
  const picture = { left: middle - across / 2, top, right: middle + across / 2, bottom: top + across * sizes.pictureTallPerWide };
  return { clear: fraction(clear), remote: fraction(remote), subtitles: fraction(pick.subtitles), picture: fraction(picture) };
}

export class TvSubtitles {
  private model: TvSubtitleModel | null = null;
  private readonly container: HTMLElement;
  private readonly subtitles: HTMLElement;
  private readonly subtitleText: HTMLElement;
  /** What the subtitles say now, so the DOM is touched only when it changes. */
  private said: string | null = null;
  private placedAt = '';

  constructor(container: HTMLElement) {
    this.container = container;
    this.subtitles = document.createElement('div');
    this.subtitles.className = 'tv-subtitles';
    this.subtitles.dataset.shown = 'false';
    this.subtitles.setAttribute('aria-live', 'polite');
    this.subtitleText = document.createElement('span');
    this.subtitleText.className = 'tv-subtitles-text';
    this.subtitles.appendChild(this.subtitleText);
    container.append(this.subtitles);
  }

  /**
   * **Where everything goes in the window as it is now** ({@link tvLayout}),
   * and the subtitles put in their place. Asked while they are open: before,
   * the picture is taken to be square, the most room it could want.
   */
  layout(): TvLayout {
    const text = getComputedStyle(this.subtitleText);
    const rem = rootRem();
    const layout = tvLayout({
      width: this.container.clientWidth,
      height: this.container.clientHeight,
      rem,
      line: Number.parseFloat(text.lineHeight) || rem * 1.4,
      pad: (Number.parseFloat(text.paddingTop) || 0) + (Number.parseFloat(text.paddingBottom) || 0),
      pictureTallPerWide: this.model?.pictureTallPerWide ?? 1,
    });
    this.place(layout.subtitles);
    return layout;
  }

  get isOpen(): boolean {
    return this.model !== null;
  }

  open(model: TvSubtitleModel): void {
    this.model = model;
    this.update();
  }

  close(): void {
    this.model = null;
    this.say(null);
  }

  /** Taken off the page: one made for a child's own half, when she gets up. */
  dispose(): void {
    this.close();
    this.subtitles.remove();
  }

  /** Each frame while open: what is being said — only once the view has `framed` the telly, so the words never ride in on the sweep. */
  update(framed = true): void {
    const model = this.model;
    if (!model) return;
    this.say(framed ? model.subtitle() : null);
  }

  /** The subtitles' words, or away. */
  private say(line: string | null): void {
    if (line === this.said) return;
    this.said = line;
    if (line !== null) this.subtitleText.textContent = line;
    this.subtitles.dataset.shown = line === null ? 'false' : 'true';
  }

  /** Across `box`, sat on its bottom edge: a line too long for it grows upwards, never down off the window. */
  private place(box: ScreenBox): void {
    const key = `${box.left.toFixed(4)},${box.right.toFixed(4)},${box.bottom.toFixed(4)}`;
    if (key === this.placedAt) return;
    this.placedAt = key;
    const style = this.subtitles.style;
    style.left = `${box.left * 100}%`;
    style.width = `${(box.right - box.left) * 100}%`;
    style.bottom = `${(1 - box.bottom) * 100}%`;
  }
}

/**
 * **The picture is never narrower than this much of the window** (Jim, 21 Dec
 * 2026: *"should not be below 60% of the device screen"*) — as long as it
 * fits the clear box, which it does at every window size the game is tried
 * at (`test/ui/tvLayout.test.ts`).
 */
const PICTURE_LEAST_OF_WIDTH = 0.6;
/** Room over the picture's least box for the telly's own frame, rem. */
const PICTURE_TOP_REM = 1.2;
/** Clear of the window's edges, rem. */
const EDGE_REM = 0.6;
/** Between the remote, the subtitles and the telly, rem. */
const GAP_REM = 0.5;
/**
 * **The remote's height on the screen**, rem — a button about 40 px high on a
 * phone either way up, each with a tap band wider than the remote itself
 * (`tvRemote.ts`): what a finger wants. Never more than
 * {@link REMOTE_MOST_OF_HEIGHT} of a short window's height.
 */
const REMOTE_TALL_REM = 11.5;
const REMOTE_MOST_OF_HEIGHT = 0.6;
/** Its width for that height, stood up facing her and tipped back a little: a shade wider than it comes out, so it is the height that fits. */
const REMOTE_WIDE_PER_TALL = 0.3;
/**
 * A strip of the subtitles this wide (rem) holds the longest line any show
 * says on one line — fifty letters, bold, at `--lgp-text-md` — so only one
 * line is kept clear for them; narrower, two. A longer line still fits: the
 * subtitles sit on the bottom and grow upwards, over her pets' feet, not the
 * picture.
 */
const SUBTITLE_ONE_LINE_REM = 32;
/** Narrower than this (rem) beside the remote and they go over it instead. */
const SUBTITLE_NARROWEST_REM = 14;
/**
 * The telly and her pets sat in front of it, framed together: about this
 * tall for their width. Only chooses between the two arrangements, so near
 * enough is enough.
 */
const CONTENT_TALL_PER_WIDE = 0.9;

/** The root UI scale, CSS pixels to the rem (the TEXT RULE's one size). */
function rootRem(): number {
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}
