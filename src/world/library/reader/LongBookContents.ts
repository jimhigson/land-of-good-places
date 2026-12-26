import { iconSvg } from '../../../core/icons';
import { screens } from '../../../core/input/Screens';
import { LONG_BOOK_CHIPS } from './readerWords';
import { wordsOf, type LongBookVolume } from './longBook';
import type { LongBookmark } from './longBookmark';

/** How many of a chapter's own first words stand beside its number: he gave them no titles. */
const OPENING_WORDS = 5;

/**
 * **The long book's chapters page**: every chapter, by its number and its own
 * first words, and the way back to her ribbon. Ordinary buttons on one of the
 * game's screens (`core/input/Screens.ts`), so every device works it.
 */
export class LongBookContents {
  readonly button: HTMLButtonElement;
  readonly root: HTMLElement;
  private readonly list: HTMLElement;
  private readonly takeAway: () => void;
  private open = false;
  private start: HTMLElement | null = null;
  private readonly go: { chapter(chapter: number): void; bookmark(): void };

  constructor(go: { chapter(chapter: number): void; bookmark(): void }) {
    this.go = go;
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'book-contents-open';
    this.button.setAttribute('aria-label', LONG_BOOK_CHIPS.contents);
    this.button.innerHTML = iconSvg('books');

    this.root = document.createElement('div');
    this.root.className = 'book-contents';
    this.root.hidden = true;
    const card = document.createElement('div');
    card.className = 'book-contents-card';
    const head = document.createElement('div');
    head.className = 'book-contents-head';
    const title = document.createElement('h2');
    title.textContent = LONG_BOOK_CHIPS.contents;
    const shut = document.createElement('button');
    shut.type = 'button';
    shut.className = 'book-contents-shut';
    shut.setAttribute('aria-label', 'Back to the page');
    shut.textContent = '✕';
    shut.addEventListener('click', () => this.hide());
    head.append(title, shut);
    this.list = document.createElement('div');
    this.list.className = 'book-contents-list';
    card.append(head, this.list);
    this.root.append(card);
    this.takeAway = screens.add({
      name: 'bookContents',
      root: this.root,
      isOpen: () => this.open,
      back: () => this.hide(),
      start: () => this.start,
    });
  }

  get isOpen(): boolean {
    return this.open;
  }

  show(volume: LongBookVolume, bookmark: LongBookmark, chapterNow: number | null): void {
    const rows: HTMLElement[] = [];
    if (bookmark.back) {
      const back = this.row(iconSvg('ribbon'), LONG_BOOK_CHIPS.bookmark, '', () => this.go.bookmark());
      back.classList.add('book-contents-bookmark');
      rows.push(back);
    }
    this.start = rows[0] ?? null;
    volume.chapters.forEach((paragraphs, chapter) => {
      const number = paragraphs[0]?.text ?? '';
      const opening = wordsOf(paragraphs[1]?.text ?? '').slice(0, OPENING_WORDS).join(' ');
      const row = this.row('', number, `${opening}…`, () => this.go.chapter(chapter));
      if (bookmark.done.includes(chapter)) {
        row.dataset.done = 'true';
        row.querySelector('.book-contents-mark')!.innerHTML = iconSvg('ok');
      }
      if (chapter === chapterNow) {
        row.setAttribute('aria-current', 'true');
        this.start ??= row;
      }
      rows.push(row);
    });
    this.list.replaceChildren(...rows);
    this.open = true;
    this.root.hidden = false;
    this.list.scrollTop = 0;
  }

  hide(): void {
    this.open = false;
    this.root.hidden = true;
  }

  dispose(): void {
    this.takeAway();
    this.button.remove();
    this.root.remove();
  }

  private row(mark: string, name: string, opening: string, press: () => void): HTMLButtonElement {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'book-contents-row';
    const number = document.createElement('strong');
    number.textContent = name;
    const words = document.createElement('span');
    words.className = 'book-contents-words';
    words.textContent = opening;
    const icon = document.createElement('span');
    icon.className = 'book-contents-mark';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = mark;
    row.append(number, words, icon);
    row.addEventListener('click', () => {
      row.blur();
      this.hide();
      press();
    });
    return row;
  }
}
