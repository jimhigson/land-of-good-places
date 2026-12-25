import { iconSvg } from '../core/icons';
import { screens } from '../core/input/Screens';
import './nameKeyboard.css';

/**
 * **Spelling a name with no keyboard**: big letters in ABC order, the order a
 * six-year-old knows, for a controller or a mouse. Its own chunk, fetched the
 * first time it is asked for (`spellWithButtons.ts`).
 */
const ROWS = ['ABCDEFG', 'HIJKLMN', 'OPQRSTU', 'VWXYZ-’'];

export function openLetters(input: HTMLInputElement, over: HTMLElement): void {
  const root = document.createElement('div');
  root.className = 'name-keyboard';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Spell your name');

  const name = document.createElement('output');
  name.className = 'name-keyboard-name';
  const show = (): void => {
    name.textContent = input.value || ' ';
  };
  const type = (letter: string): void => {
    if (input.value.length >= input.maxLength) return;
    // A capital to begin each word, small letters after it.
    const starts = input.value === '' || /[ -]$/.test(input.value);
    input.value += starts ? letter : letter.toLowerCase();
    show();
  };

  const card = document.createElement('div');
  card.className = 'name-keyboard-card';
  card.append(name);
  let first: HTMLElement | null = null;
  for (const letters of ROWS) {
    const row = document.createElement('div');
    row.className = 'name-keyboard-row';
    for (const letter of letters) {
      const each = key('', letter, letter, () => type(letter));
      first ??= each;
      row.append(each);
    }
    card.append(row);
  }
  const close = (): void => {
    remove();
    root.remove();
    input.focus();
  };
  const last = document.createElement('div');
  last.className = 'name-keyboard-row';
  last.append(
    key('name-key--wide', 'Rub out', `${iconSvg('left')} rub out`, () => {
      input.value = input.value.slice(0, -1);
      show();
    }),
    key('name-key--wide', 'Space', 'space', () => type(' ')),
    key('name-key--wide name-key--done', 'Done', `${iconSvg('ok')} Done`, close),
  );
  card.append(last);
  root.append(card);
  over.append(root);
  show();
  const remove = screens.add({ name: 'nameLetters', root, isOpen: () => root.isConnected, back: close, start: () => first });
}

function key(className: string, label: string, face: string, act: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `name-key ${className}`;
  button.setAttribute('aria-label', label);
  button.innerHTML = face;
  button.addEventListener('click', act);
  return button;
}
