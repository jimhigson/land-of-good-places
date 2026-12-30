import { betweenBands, PHOTO_ASPECT } from './photoShape';

/**
 * **The shutter**: a white disc in a thin white ring with SELFIE over it, as a phone's own camera has them (Jim,
 * 30 Dec 2026: *"a circular white shutter button appears either below or to the right, on the black border if there,
 * like the iPhone photo app"*). In the middle of the black under the picture or at its right, and over that edge of the
 * picture where there is not black enough to hold it (`.selfie-shutter` in `style.css`).
 */
export class Shutter {
  private readonly root = document.createElement('div');
  private shownFor = '';

  constructor(container: HTMLElement, press: () => void) {
    this.root.className = 'selfie-shutter';
    this.root.hidden = true;
    const mode = document.createElement('span');
    mode.className = 'selfie-mode';
    mode.textContent = 'SELFIE';
    const button = document.createElement('button');
    button.type = 'button';
    // The keys work it already, whatever has the browser's focus (`Selfie.control`).
    button.tabIndex = -1;
    button.className = 'selfie-shoot';
    button.setAttribute('aria-label', 'Take the photo');
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      // Not a tap on the park behind it as well.
      event.stopPropagation();
      button.dataset.pressed = 'true';
      press();
    });
    const release = (): void => void delete button.dataset.pressed;
    for (const up of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(up, release);
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    this.root.append(mode, button);
    container.append(this.root);
  }

  /** Every frame; the page is written to only when it changes. */
  show(shown: boolean, aspect: number): void {
    const now = shown ? aspect.toFixed(3) : '';
    if (now === this.shownFor) return;
    this.shownFor = now;
    this.root.hidden = !shown;
    if (!shown) return;
    const { wide, tall } = betweenBands(aspect);
    this.root.dataset.at = aspect < PHOTO_ASPECT ? 'foot' : 'side';
    this.root.style.setProperty('--band', `${((1 - Math.min(wide, tall)) * 50).toFixed(2)}%`);
  }

  dispose(): void {
    this.root.remove();
  }
}
