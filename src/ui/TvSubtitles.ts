/**
 * **The hotel telly's subtitles** — what each show's narrator, host or
 * characters are saying while she sits watching the big telly in her suite
 * (`world/hotel/tv/SuiteTv.ts`). Jim, 20 Dec 2026: big and plain, sized from
 * the TEXT RULE's shared sizes, so they grow with the screen and are never
 * under the floor.
 *
 * Under everything — the telly, her pets in their row and the remote in her
 * hand — wherever the window has room below (a phone held upright: the
 * coordinator's review, 20 Dec, words on the picture with empty screen
 * beneath it are in the wrong place). Only where there is no room under it —
 * a window wider than tall, which the telly and its audience already fill top
 * to bottom — do they go along the picture's bottom edge, on it, as a real
 * telly's do. Always as wide as the picture, so they read as the telly's.
 *
 * The channels are changed on the remote itself, a real one in her hand in
 * the world (`art/models/tvRemote.ts`); nothing here is pressed.
 */

/** A box in the window, each edge a fraction of the window's width or height (0 left/top, 1 right/bottom). */
export interface ScreenBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** What the subtitles are the subtitles of. */
export interface TvSubtitleModel {
  /** What is being said on the telly this moment, or null. */
  subtitle(): string | null;
  /** Where the picture is in the window once the view has settled, or null before it is known. */
  picture(): ScreenBox | null;
  /** And all that is framed with it — the telly, her pets, the remote — or null. */
  content(): ScreenBox | null;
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
   * **The part of the window the telly and its audience may fill** — all of
   * it, unless the window is so much taller than wide (a phone held upright)
   * that there is room to spare under them: then the subtitles' band comes
   * off the bottom, so the picture and its words sit in the middle together
   * rather than the words hanging below a picture already in the middle. The
   * telly, her pets and the remote together are about as tall as they are
   * wide, so "room to spare" is height beyond the width.
   */
  clearBox(): ScreenBox {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const room = SUBTITLE_BAND_REM * rootRem();
    const spare = height - width * CONTENT_HEIGHT_PER_WIDTH;
    return { left: 0, top: 0, right: 1, bottom: spare >= room * 2 ? 1 - room / height : 1 };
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

  /** Each frame while open: what is being said — only once the view has `framed` the telly, so the words never ride in on the sweep. */
  update(framed = true): void {
    const model = this.model;
    if (!model) return;
    const picture = framed ? model.picture() : null;
    if (picture) this.place(picture, model.content() ?? picture);
    this.say(picture ? model.subtitle() : null);
  }

  /** The subtitles' words, or away. */
  private say(line: string | null): void {
    if (line === this.said) return;
    this.said = line;
    if (line !== null) this.subtitleText.textContent = line;
    this.subtitles.dataset.shown = line === null ? 'false' : 'true';
  }

  /** Under all of it where there is room, else on the picture's bottom edge — see the header. */
  private place(picture: ScreenBox, content: ScreenBox): void {
    const height = Math.max(1, this.container.clientHeight);
    const below = (1 - content.bottom) * height;
    const under = below >= SUBTITLE_BAND_REM * rootRem();
    const key = `${picture.left.toFixed(4)},${picture.right.toFixed(4)},${picture.bottom.toFixed(4)},${content.bottom.toFixed(4)},${under}`;
    if (key === this.placedAt) return;
    this.placedAt = key;
    const style = this.subtitles.style;
    style.left = `${picture.left * 100}%`;
    style.width = `${(picture.right - picture.left) * 100}%`;
    if (under) {
      style.top = `calc(${content.bottom * 100}% + ${SUBTITLE_UNDER_GAP_REM}rem)`;
      style.bottom = '';
    } else {
      style.top = '';
      style.bottom = `${(1 - picture.bottom) * 100}%`;
    }
    this.subtitles.dataset.place = under ? 'under' : 'on';
  }
}

/** Room for the subtitles themselves, in rem: three big lines and their padding. */
const SUBTITLE_ROOM_REM = 8.5;
/** How far under the remote they start when they go under it, in rem. */
const SUBTITLE_UNDER_GAP_REM = 1.4;
/** All the room under it all they need to go there rather than on the picture. */
const SUBTITLE_BAND_REM = SUBTITLE_ROOM_REM + SUBTITLE_UNDER_GAP_REM;
/** The telly, her pets and the remote, framed together: about this tall for their width. */
const CONTENT_HEIGHT_PER_WIDTH = 1;

/** The root UI scale, CSS pixels to the rem (the TEXT RULE's one size). */
function rootRem(): number {
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}
