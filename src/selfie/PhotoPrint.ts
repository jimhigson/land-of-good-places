import { iconSvg } from '../core/icons';
import { screens, type Screens } from '../core/input/Screens';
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

  /** `worked`: the screens its two buttons are worked by. The game's own unless it is a second child's photo, in her half, worked by her own controls. */
  constructor(container: HTMLElement, file: File, done: () => void, worked: Screens = screens) {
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
    // One press keeps it, on a keyboard as on a pad. The page has one focus, and it is the game's own screens':
    // a second child's Save is lit by her own screens instead, the moment they come to it (`InputScreen.lit`).
    const own = worked === screens;
    this.leaveScreens = worked.add({ name: 'selfie', root: this.root, isOpen: () => !this.over, back: () => this.close(), start: () => save, ...(own ? {} : { lit: true as const }) });
    if (own) save.focus({ preventScroll: true });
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
