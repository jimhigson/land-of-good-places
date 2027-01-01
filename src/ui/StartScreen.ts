import './playSetup.css';
import { iconSvg } from '../core/icons';
import { screens } from '../core/input/Screens';

/**
 * **"How many players?"**: one big button for one, one for two.
 *
 * Jim, 1 January 2027: *"Selecting multi-player is a matter of pressing a one
 * player start or two player start before the character select screen."* The
 * first thing on screen for every start, new or returning; a developer's link
 * skips it (`game/setup/askPlaySetup.ts`).
 *
 * No reading needed: one child on one button, two on the other. Worked like
 * every other screen of buttons (`screens.add`): a finger or the mouse, the
 * arrows and Space or Enter, a stick and A.
 */
export interface StartScreenHandlers {
  onOne(): void;
  onTwo(): void;
}

export class StartScreen {
  private readonly root: HTMLElement;
  private closed = false;
  private readonly leaveScreens: () => void;

  constructor(container: HTMLElement, handlers: StartScreenHandlers) {
    this.root = document.createElement('div');
    this.root.className = 'shop-panel start-screen';
    this.root.dataset.open = 'true';

    const board = document.createElement('div');
    board.className = 'start-board';
    const title = document.createElement('h2');
    title.className = 'start-title';
    title.innerHTML = `<span class="emoji" aria-hidden="true">${iconSvg('rainbow')}</span><span>How many players?</span>`;

    const choices = document.createElement('div');
    choices.className = 'start-choices';
    const one = this.choice('start-one', 1, 'One player', handlers.onOne);
    choices.append(one, this.choice('start-two', 2, 'Two players', handlers.onTwo));
    board.append(title, choices);
    this.root.append(board);
    container.append(this.root);

    this.leaveScreens = screens.add({ name: 'start', root: this.root, isOpen: () => !this.closed, start: () => one });
    one.focus();
  }

  private choice(className: string, children: number, words: string, chosen: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `start-choice ${className}`;
    button.dataset.players = String(children);
    const kid = `<span class="start-kid">${iconSvg('kid')}</span>`;
    button.innerHTML = `<span class="start-picture" aria-hidden="true">${kid.repeat(children)}</span><span class="start-words">${words}</span>`;
    button.addEventListener('click', () => {
      if (this.closed) return;
      this.dispose();
      chosen();
    });
    return button;
  }

  dispose(): void {
    this.closed = true;
    this.leaveScreens();
    this.root.remove();
  }
}
