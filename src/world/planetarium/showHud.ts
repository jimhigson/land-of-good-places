import { screens } from '../../core/input/Screens';
import { setDataFlag } from '../../ui/dataFlag';
import type { ShowCard } from './show';

/** What the buttons do. */
export interface ShowHudActions {
  next(): void;
  /** From the first part: back to whose sky it is. */
  back(): void;
  leave(): void;
}

/**
 * **The show's words and its three buttons**, along the bottom of the screen
 * while she watches: what she is looking at, one thing about it, Back and Next,
 * and the close button in the corner. One screen of buttons like any other
 * (`core/input/Screens.ts`), so a controller, the keys, a mouse and a finger all
 * work them; the way back (B, Escape) is up out of her seat.
 */
export class ShowHud {
  private readonly root = document.createElement('div');
  private readonly title = document.createElement('h2');
  private readonly whose = document.createElement('p');
  private readonly fact = document.createElement('p');
  private readonly back = button('star-show-btn', 'Back');
  private readonly next = button('star-show-btn star-show-btn--next', 'Next');
  private readonly unlisten: () => void;
  private open = false;
  private readonly words = document.createElement('div');
  private measured = '';
  /** How much of the screen's width the words take, when they stand at its side; 0 when they are along the bottom. */
  aside = 0;

  constructor(uiRoot: HTMLElement, actions: ShowHudActions) {
    this.root.className = 'star-show';
    this.root.dataset.show = 'false';
    const close = button('shop-close star-show-close', '✕');
    close.setAttribute('aria-label', 'Leave the show');
    const { words } = this;
    words.className = 'star-show-card';
    words.setAttribute('aria-live', 'polite');
    const row = document.createElement('div');
    row.className = 'star-show-row';
    row.append(this.back, this.next);
    this.whose.className = 'star-show-whose';
    words.append(this.title, this.whose, this.fact, row);
    this.root.append(words, close);
    uiRoot.append(this.root);
    this.back.addEventListener('click', actions.back);
    this.next.addEventListener('click', actions.next);
    close.addEventListener('click', actions.leave);
    this.unlisten = screens.add({
      name: 'starShow',
      root: this.root,
      isOpen: () => this.open,
      back: actions.leave,
      start: () => this.next,
      eager: true,
    });
  }

  show(on: boolean): void {
    if (on === this.open) return;
    this.open = on;
    setDataFlag(this.root, 'show', on ? 'true' : 'false');
  }

  say(card: ShowCard, last: boolean): void {
    const size = `${window.innerWidth} ${window.innerHeight}`;
    if (size !== this.measured) {
      this.measured = size;
      const right = (this.words.offsetLeft + this.words.offsetWidth) / Math.max(1, this.root.offsetWidth);
      this.aside = right < 0.6 ? right : 0;
    }
    // Only on a change: words written afresh between a mouse's down and up lose its click.
    const whose = card.whose ?? '';
    if (card.title === this.title.textContent && whose === this.whose.textContent && card.fact === this.fact.textContent) return;
    this.title.textContent = card.title;
    this.whose.textContent = whose;
    this.fact.textContent = card.fact;
    this.next.textContent = last ? 'Done' : 'Next';
  }

  dispose(): void {
    this.unlisten();
    this.root.remove();
  }
}

function button(className: string, text: string): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = className;
  element.textContent = text;
  return element;
}
