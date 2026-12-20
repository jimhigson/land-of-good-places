/**
 * **The telly's remote** — what she presses while she sits watching the big
 * telly in her hotel suite (`world/hotel/tv/SuiteTv.ts`).
 *
 * Jim, 20 Dec 2026: *"three big picture buttons, no reading needed"*. So each
 * show is a button that **is a picture of the show** — a still of its own
 * opening moment, drawn by the show itself — and the one that is on wears a
 * thick rainbow-free cream ring (the rainbow is the HIGHLIGHT RULE's, for
 * "you can press this", and every button here already gets it on hover and
 * focus from `style.css`). One more button, the round ×, gets her up.
 *
 * Laid down the right-hand side on a screen wider than tall and across the
 * top on one taller than wide, so it never sits on her (GAME_DESIGN.md's
 * PLAYER RULE): her comfy view has her in the bottom-left corner, watching.
 * Sized in `rem`, so it grows with the screen (the TEXT RULE's root scale).
 *
 * The pictures arrive a frame or two after she sits down (each is drawn the
 * first time its show is ready); until then a button is its show's colour.
 *
 * **And the subtitles** (Jim, 20 Dec 2026): what each show's narrator, host
 * or characters are saying, big and plain under the picture — under it where
 * the window has room below (a phone held upright), else along its bottom
 * edge, as a real telly's are. Sized from the TEXT RULE's shared sizes, so
 * they grow with the screen and are never under the floor.
 */

/** A box in the window, each edge a fraction of the window's width or height (0 left/top, 1 right/bottom). */
export interface ScreenBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** One show on the remote. */
export interface TvChannel {
  readonly id: string;
  /** For screen readers only — nothing on the remote is written to be read. */
  readonly name: string;
  /** The button's colour until its picture is ready, CSS. */
  readonly colour: string;
}

/** What the remote is a remote for. */
export interface TvRemoteModel {
  readonly channels: readonly TvChannel[];
  /** The show that is on. */
  current(): string;
  pick(id: string): void;
  /** A show's picture as a `data:` URL, once it has been drawn. */
  poster(id: string): string | null;
  getUp(): void;
  /** What is being said on the telly this moment, or null. */
  subtitle(): string | null;
  /** Where the picture is in the window once the view has settled, or null before it is known. */
  picture(): ScreenBox | null;
}

export class TvRemote {
  private readonly root: HTMLElement;
  private readonly shows: HTMLElement;
  private model: TvRemoteModel | null = null;
  private readonly buttons = new Map<string, HTMLButtonElement>();
  /** Pictures already put on their buttons. */
  private readonly pictured = new Set<string>();
  private readonly container: HTMLElement;
  private readonly subtitles: HTMLElement;
  private readonly subtitleText: HTMLElement;
  /** What the subtitles say now, so the DOM is touched only when it changes. */
  private said: string | null = null;
  private placedAt = '';

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'tv-remote';
    this.root.dataset.shown = 'false';
    this.shows = document.createElement('div');
    this.shows.className = 'tv-remote-shows';
    const off = document.createElement('button');
    off.type = 'button';
    off.className = 'tv-remote-off';
    off.setAttribute('aria-label', 'Get up');
    off.textContent = '✕';
    off.addEventListener('click', () => this.model?.getUp());
    this.root.append(off, this.shows);
    this.container = container;
    this.subtitles = document.createElement('div');
    this.subtitles.className = 'tv-subtitles';
    this.subtitles.dataset.shown = 'false';
    this.subtitles.setAttribute('aria-live', 'polite');
    this.subtitleText = document.createElement('span');
    this.subtitleText.className = 'tv-subtitles-text';
    this.subtitles.appendChild(this.subtitleText);
    container.append(this.subtitles, this.root);
  }

  /**
   * **The part of the window the remote leaves the picture** — the biggest
   * box beside, above or below its buttons that a 16:9 picture fits largest
   * in. Read from the laid-out remote (its offset box, which ignores the
   * slide it comes in on), so wherever the stylesheet puts it, the picture
   * keeps clear of it.
   */
  clearBox(): ScreenBox {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    // The margin it keeps from the window's edge, kept between it and the picture too.
    const gap = Math.max(0, this.root.offsetTop);
    const left = Math.max(0, this.root.offsetLeft - gap) / width;
    const right = Math.min(width, this.root.offsetLeft + this.root.offsetWidth + gap) / width;
    const top = Math.max(0, this.root.offsetTop - gap) / height;
    const bottom = Math.min(height, this.root.offsetTop + this.root.offsetHeight + gap) / height;
    const candidates: ScreenBox[] = [
      { left: 0, top: 0, right: left, bottom: 1 },
      { left: right, top: 0, right: 1, bottom: 1 },
      { left: 0, top: 0, right: 1, bottom: top },
      { left: 0, top: bottom, right: 1, bottom: 1 },
    ];
    let best: ScreenBox = { left: 0, top: 0, right: 1, bottom: 1 };
    let bestScale = -1;
    for (const box of candidates) {
      const scale = Math.min(((box.right - box.left) * width) / 16, ((box.bottom - box.top) * height) / 9);
      if (scale > bestScale) {
        bestScale = scale;
        best = box;
      }
    }
    // Room to spare under a picture as wide as the box (a phone held
    // upright): the subtitles' band comes off the bottom, so the picture and
    // its words sit in the middle together rather than the words hanging
    // below a picture already in the middle.
    const room = SUBTITLE_BAND_REM * rootRem();
    const spare = (best.bottom - best.top) * height - (((best.right - best.left) * width) / 16) * 9;
    if (spare >= room * 2) best = { ...best, bottom: best.bottom - room / height };
    return best;
  }

  get isOpen(): boolean {
    return this.model !== null;
  }

  open(model: TvRemoteModel): void {
    this.model = model;
    this.buttons.clear();
    this.pictured.clear();
    this.shows.replaceChildren(
      ...model.channels.map((channel) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tv-remote-show';
        button.setAttribute('aria-label', channel.name);
        button.style.backgroundColor = channel.colour;
        button.addEventListener('click', () => {
          this.model?.pick(channel.id);
          this.update();
        });
        this.buttons.set(channel.id, button);
        return button;
      }),
    );
    this.root.dataset.shown = 'true';
    this.update();
  }

  close(): void {
    this.model = null;
    this.root.dataset.shown = 'false';
    this.say(null);
  }

  /**
   * Each frame while open: which show is on, any picture that has arrived,
   * and what is being said — only once the view has `framed` the telly, so
   * the words never ride in on the sweep.
   */
  update(framed = true): void {
    const model = this.model;
    if (!model) return;
    const picture = framed ? model.picture() : null;
    if (picture) this.place(picture);
    this.say(picture ? model.subtitle() : null);
    const current = model.current();
    for (const [id, button] of this.buttons) {
      button.dataset.on = id === current ? 'true' : 'false';
      if (this.pictured.has(id)) continue;
      const picture = model.poster(id);
      if (!picture) continue;
      button.style.backgroundImage = `url("${picture}")`;
      this.pictured.add(id);
    }
  }

  /** The subtitles' words, or away. */
  private say(line: string | null): void {
    if (line === this.said) return;
    this.said = line;
    if (line !== null) this.subtitleText.textContent = line;
    this.subtitles.dataset.shown = line === null ? 'false' : 'true';
  }

  /**
   * **Under the telly wherever there is room, the picture left clear** — a
   * phone held upright has plenty below it (coordinator's review, 20 Dec
   * 2026: words on the picture with empty screen beneath it are in the wrong
   * place). Only when there is no room under it — a window wider than tall,
   * where the picture already fills the height — do they go along the
   * picture's bottom edge, on it, as a real telly's do. Always as wide as the
   * picture, so they read as the telly's.
   */
  private place(picture: ScreenBox): void {
    const height = Math.max(1, this.container.clientHeight);
    const below = (1 - picture.bottom) * height;
    const under = below >= SUBTITLE_BAND_REM * rootRem();
    const key = `${picture.left.toFixed(4)},${picture.right.toFixed(4)},${picture.top.toFixed(4)},${picture.bottom.toFixed(4)},${under}`;
    if (key === this.placedAt) return;
    this.placedAt = key;
    const style = this.subtitles.style;
    style.left = `${picture.left * 100}%`;
    style.width = `${(picture.right - picture.left) * 100}%`;
    if (under) {
      // Clear of the bezel under the glass too: nothing of the telly under the words.
      style.top = `calc(${picture.bottom * 100}% + ${SUBTITLE_UNDER_GAP_REM}rem)`;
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
/** How far under the glass they start when they go under it, in rem: past the telly's bezel. */
const SUBTITLE_UNDER_GAP_REM = 1.4;
/** All the room under the picture they need to go there rather than on it. */
const SUBTITLE_BAND_REM = SUBTITLE_ROOM_REM + SUBTITLE_UNDER_GAP_REM;

/** The root UI scale, CSS pixels to the rem (the TEXT RULE's one size). */
function rootRem(): number {
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}
