import type { ContentsRow } from './longBook';
import { LONG_BOOK_CHIPS } from './readerWords';

/** A line of the contents on show, and where it is on the screen, CSS pixels in the reader's own box. */
export interface LineOnShow {
  readonly row: ContentsRow;
  /** The number of the page it goes to. */
  readonly number: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * **What you press on the contents page.** Each line has a button lying over
 * it that draws nothing of its own: the line a press would take is marked on
 * the page, in ink (`pageFaces.ts`'s `paintRow`), whether it was reached by a
 * mouse, a key or a stick.
 */
export class ContentsLines {
  buttons: readonly HTMLButtonElement[] = [];
  private shown = '';
  private readonly root: HTMLElement;
  private readonly before: Node;
  private readonly choose: (chapter: ContentsRow['chapter'] | null) => void;
  private readonly press: (chapter: ContentsRow['chapter']) => void;

  /** The buttons go into `root`, under `before`. */
  constructor(root: HTMLElement, before: Node, choose: (chapter: ContentsRow['chapter'] | null) => void, press: (chapter: ContentsRow['chapter']) => void) {
    this.root = root;
    this.before = before;
    this.choose = choose;
    this.press = press;
  }

  show(lines: readonly LineOnShow[]): void {
    const shown = lines.map((line) => `${line.row.chapter}:${line.number}`).join();
    if (shown !== this.shown) {
      this.shown = shown;
      for (const each of this.buttons) each.remove();
      this.buttons = lines.map((line) => this.button(line));
    }
    lines.forEach((line, index) => {
      const { style } = this.buttons[index]!;
      style.left = `${line.left}px`;
      style.top = `${line.top}px`;
      style.width = `${line.width}px`;
      style.height = `${line.height}px`;
    });
  }

  private button({ row, number }: LineOnShow): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'book-line';
    button.dataset.noRing = '';
    button.dataset.chapter = String(row.chapter);
    button.setAttribute('aria-label', `${row.chapter === 'bookmark' ? LONG_BOOK_CHIPS.bookmark : row.text}, page ${number}`);
    const on = (): void => this.choose(row.chapter);
    // A mouse going off a line leaves the one the keys are on.
    const off = (): void => {
      const at = this.buttons.find((each) => each !== button && each === document.activeElement)?.dataset.chapter;
      this.choose(at === undefined ? null : at === 'bookmark' ? at : Number(at));
    };
    button.addEventListener('focus', on);
    button.addEventListener('blur', off);
    // Moved over, not come up under a mouse that is lying still.
    button.addEventListener('pointermove', on);
    button.addEventListener('pointerleave', off);
    button.addEventListener('click', () => this.press(row.chapter));
    this.root.insertBefore(button, this.before);
    return button;
  }
}
