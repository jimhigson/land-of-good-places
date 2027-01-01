import { workedBy, type Screens } from '../core/input/Screens';
import { chunkPart } from '../world/lazyChunks';

const LETTERS = chunkPart<typeof import('./NameKeyboard')>('the letters', 'src/ui/NameKeyboard.ts', () => import('./NameKeyboard'));

/** The button beside `input` that opens the big letters; a controller's A on `input` itself opens them too. */
export function spellWithButtons(input: HTMLInputElement, over: HTMLElement, on?: Screens, focusBack = true): HTMLButtonElement {
  const open = (): void => {
    LETTERS.load().then(
      ({ openLetters }) => {
        if (input.isConnected && !over.querySelector('.name-keyboard')) openLetters(input, over, on, focusBack);
      },
      // No connection: the name she has stays, and she can ask again.
      (error: unknown) => console.warn('The letters would not load', error),
    );
  };
  workedBy(input, { press: open });
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'name-letters';
  button.setAttribute('aria-label', 'Spell your name with buttons');
  button.textContent = 'ABC';
  button.addEventListener('click', open);
  return button;
}
