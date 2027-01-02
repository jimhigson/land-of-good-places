import type { IconName } from '../core/icons';
import { screens, type Screens } from '../core/input/Screens';
import { thingIcon, type IconThing } from './thingIcon';

/**
 * **"Which one?"**: a few big pictures, each a button with its name under it,
 * on the shops' own card. One press chooses; the cross, Escape, B or a press
 * beside the card backs out. Worked by any device through `core/input/Screens.ts`.
 */
export interface PictureChoiceOptions<T extends string> {
  /** What is being chosen, for a screen reader. */
  readonly label: string;
  /** The question, on the card over the pictures. Absent: only {@link label}. */
  readonly question?: string;
  /** What is behind the card is part of it: the card keeps to one side, and nothing is dimmed. */
  readonly aside?: boolean;
  readonly choices: readonly { readonly id: T; readonly name: string; readonly thing: IconThing; readonly fallback: IconName }[];
  /** The one that is lit to start with: her last. */
  readonly start?: T | null;
  onPick(id: T): void;
  onBack(): void;
}

/**
 * Shows the choice over `over`. The answer takes it away with no answer given. `buttons`: whose controls move about
 * it, the page's (player one's) unless it is a card made for another child in her own half (`ActorScreen.buttons`).
 */
export function askWhich<T extends string>(over: HTMLElement, options: PictureChoiceOptions<T>, buttons: Screens = screens): () => void {
  const root = document.createElement('div');
  root.className = 'shop-panel picture-choice';
  root.dataset.open = 'true';
  if (options.aside) root.dataset.aside = 'true';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', options.label);

  const card = document.createElement('div');
  card.className = 'shop-card picture-choice-card';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'shop-close picture-choice-close';
  close.setAttribute('aria-label', 'Never mind');
  close.textContent = '✕';

  const grid = document.createElement('div');
  grid.className = 'picture-choice-grid';
  let first: HTMLElement | null = null;
  const shut = (): void => {
    leave();
    root.remove();
  };
  const back = (): void => {
    shut();
    options.onBack();
  };
  for (const choice of options.choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'picture-choice-one';
    button.dataset.choice = choice.id;
    if (choice.id === options.start) {
      button.dataset.selected = 'true';
      first = button;
    }
    const name = document.createElement('span');
    name.className = 'picture-choice-name';
    name.textContent = choice.name;
    button.append(thingIcon(choice.thing, choice.fallback, 'big'), name);
    button.addEventListener('click', () => {
      shut();
      options.onPick(choice.id);
    });
    grid.append(button);
  }
  if (options.question) {
    const question = document.createElement('p');
    question.className = 'picture-choice-question';
    question.textContent = options.question;
    card.append(question);
  }
  card.append(grid, close);
  root.append(card);
  close.addEventListener('click', back);
  // The whole press ends here, so none of it is left to walk her anywhere.
  root.addEventListener('click', (event) => {
    if (event.target === root) back();
  });
  const leave = buttons.add({
    name: 'pictureChoice',
    root,
    isOpen: () => root.isConnected,
    back,
    start: () => first ?? grid.querySelector('button'),
  });
  over.append(root);
  return shut;
}
