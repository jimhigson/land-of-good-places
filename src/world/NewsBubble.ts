import { Vector3, type Object3D } from 'three';
import type { IsoCamera } from '../core/IsoCamera';
import { hexToCss } from '../core/palette';
import { setDataFlag } from '../ui/dataFlag';
import type { StallNews } from './StallView';

/** About a word a second, for a child just learning to read. */
const SECONDS_A_WORD = 1;
/** Clear air under it, CSS pixels: `.stall-news`'s own `bottom`. */
const UNDER = 12;
/** The tail stays this far in from its ends, CSS pixels. */
const TAIL_IN = 34;

/**
 * **What a shopkeeper tells her while she chooses**: a speech bubble along the
 * foot of the screen, over the chip, its tail towards whoever speaks. The
 * camera leaves it that much room ({@link takes}), so it is over nothing she
 * came to see, and a tap goes through it.
 */
export class NewsBubble {
  private readonly news: StallNews;
  private root: HTMLElement | null = null;
  private text: HTMLElement | null = null;
  private words: string | null = null;
  private left = 0;
  private shown = false;
  private high = 0;
  private wide = 0;
  private screenWide = 0;
  private tail = -1;
  /** The room is kept once it has been said, so that nothing moves as she chooses. */
  private keepsRoom = false;
  private readonly at = new Vector3();

  constructor(news: StallNews) {
    this.news = news;
  }

  /** The words that are up. */
  get saying(): string | null {
    return this.shown ? this.words : null;
  }

  /** How much of the foot of the picture is wanted for it, CSS pixels. */
  get takes(): number {
    return this.words !== null || this.keepsRoom ? this.high + UNDER : 0;
  }

  /** `choosing`: the picture is of the things. `given`: it is of her. */
  update(dt: number, uiRoot: HTMLElement | null, choosing: boolean, given: boolean): void {
    const words = this.news.next();
    if (words !== null) this.put(words, uiRoot);
    if (this.words === null) {
      if (given) this.keepsRoom = false;
      return;
    }
    if (uiRoot && uiRoot.clientWidth !== this.screenWide) this.measure(uiRoot);
    this.show(choosing);
    if (!choosing) return;
    this.left -= dt;
    if (this.left > 0) return;
    this.words = null;
    this.keepsRoom = true;
    this.show(false);
  }

  /** She has gone. */
  hush(): void {
    this.words = null;
    this.keepsRoom = false;
    this.show(false);
  }

  /** `over` is over the speaker's head, in `frame`. */
  pointAt(frame: Object3D | null, over: Readonly<Vector3>, camera: IsoCamera): void {
    if (!this.root) return;
    this.at.copy(over);
    frame?.localToWorld(this.at);
    const { width } = camera.viewport;
    const x = ((this.at.project(camera.camera).x + 1) / 2) * width - (width - this.wide) / 2;
    const tail = Math.round(Math.max(TAIL_IN, Math.min(this.wide - TAIL_IN, x)));
    if (tail === this.tail) return;
    this.tail = tail;
    this.root.style.setProperty('--tail', `${tail}px`);
  }

  dispose(): void {
    this.root?.remove();
  }

  private put(words: string, uiRoot: HTMLElement | null): void {
    this.words = words;
    this.left = words.trim().split(/\s+/).length * SECONDS_A_WORD;
    if (!uiRoot) return;
    if (!this.root || !this.text) {
      this.root = document.createElement('div');
      this.root.className = 'stall-news';
      this.root.dataset.show = 'false';
      this.root.style.setProperty('--rim', hexToCss(this.news.colour));
      this.text = document.createElement('p');
      const picture = document.createElement('span');
      picture.className = 'stall-news-picture';
      picture.append(this.news.picture());
      this.root.append(picture, this.text);
      uiRoot.append(this.root);
    }
    this.text.textContent = words;
    this.root.dataset.here = String(this.news.here);
    this.measure(uiRoot);
  }

  private measure(uiRoot: HTMLElement): void {
    this.screenWide = uiRoot.clientWidth;
    this.high = this.root?.offsetHeight ?? 0;
    this.wide = this.root?.offsetWidth ?? 0;
  }

  private show(shown: boolean): void {
    this.shown = shown;
    if (this.root) setDataFlag(this.root, 'show', shown ? 'true' : 'false');
  }
}
