import { iconSvg } from '../core/icons';
import { screens } from '../core/input/Screens';
import { PHOTO_ASPECT } from './photoShape';
import { savePhoto } from './savePhoto';

/**
 * **The selfie, printed: Save it or skip it.** A photo with a white edge over
 * the dimmed park, and two buttons, worked as every screen of buttons is
 * (`core/input/Screens.ts`). Going back is Skip.
 */
export class PhotoPrint {
  private readonly root: HTMLElement;
  private readonly picture: HTMLImageElement;
  private readonly file: File;
  private readonly url: string;
  private readonly done: () => void;
  private readonly leaveScreens: () => void;
  private over = false;

  constructor(container: HTMLElement, file: File, done: () => void) {
    this.file = file;
    this.done = done;
    this.url = URL.createObjectURL(file);
    this.root = document.createElement('div');
    this.root.className = 'selfie-print';
    this.root.style.setProperty('--photo-shape', String(PHOTO_ASPECT));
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
    const save = button('ok', 'Save', () => this.save());
    button('none', 'Skip', () => this.close());
    this.root.append(print, row);
    container.append(this.root);
    this.leaveScreens = screens.add({ name: 'selfie', root: this.root, isOpen: () => !this.over, back: () => this.close(), start: () => save });
    // One press keeps it, on a keyboard as on a pad.
    save.focus({ preventScroll: true });
  }

  dispose(): void {
    this.over = true;
    this.leaveScreens();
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
}
