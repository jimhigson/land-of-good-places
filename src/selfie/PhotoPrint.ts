import { iconSvg } from '../core/icons';
import type { InputSystem } from '../core/input/InputSystem';
import { savePhoto } from './savePhoto';

/**
 * **The selfie, printed: Save it or skip it.** A photo with a white edge over
 * the dimmed park, and two buttons. A tap or a click presses one; the arrows,
 * the stick or the d-pad go between them, and Enter, Space, E, A or Y press the
 * lit one; Escape and the pad's B skip.
 */
export class PhotoPrint {
  private readonly root: HTMLElement;
  private readonly picture: HTMLImageElement;
  private readonly buttons: readonly HTMLButtonElement[];
  private readonly file: File;
  private readonly url: string;
  private readonly done: () => void;
  private at = 0;
  private pushed = true;
  private over = false;

  constructor(container: HTMLElement, file: File, done: () => void) {
    this.file = file;
    this.done = done;
    this.url = URL.createObjectURL(file);
    this.root = document.createElement('div');
    this.root.className = 'selfie-print';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Your selfie');

    const print = document.createElement('div');
    print.className = 'selfie-photo';
    this.picture = document.createElement('img');
    this.picture.src = this.url;
    this.picture.alt = 'Your selfie';
    print.append(this.picture);

    const row = document.createElement('div');
    row.className = 'selfie-buttons';
    const button = (icon: 'ok' | 'none', words: string, press: () => void): HTMLButtonElement => {
      const made = document.createElement('button');
      made.type = 'button';
      made.className = 'selfie-button';
      made.innerHTML = `<span class="emoji" aria-hidden="true">${iconSvg(icon)}</span><span>${words}</span>`;
      made.addEventListener('click', press);
      row.append(made);
      return made;
    };
    this.buttons = [button('ok', 'Save', () => this.save()), button('none', 'Skip', () => this.close())];
    this.root.append(print, row);
    container.append(this.root);
    this.light();
  }

  /** The keys and the pad, once a frame. */
  control(input: InputSystem): void {
    if (this.over) return;
    if (input.justPressed('cancel') || input.justPressed('menu')) {
      this.close();
      return;
    }
    const push = Math.abs(input.moveX) > 0.5;
    if (push && !this.pushed) {
      this.at = input.moveX > 0 ? 1 : 0;
      this.light();
    }
    this.pushed = push;
    if (input.justPressed('jump')) this.pressChosen();
  }

  /** The use button (through `InteractRouter`'s claim), and A and Space. */
  pressChosen(): void {
    if (!this.over) this.buttons[this.at]?.click();
  }

  dispose(): void {
    this.over = true;
    this.root.remove();
    URL.revokeObjectURL(this.url);
  }

  private save(): void {
    if (this.over) return;
    void savePhoto(this.file).then((saved) => {
      if (saved) this.close();
    });
  }

  private close(): void {
    if (this.over) return;
    this.dispose();
    this.done();
  }

  private light(): void {
    this.buttons.forEach((button, index) => {
      button.dataset.padFocus = index === this.at ? 'true' : 'false';
    });
  }
}
