import { setDataFlag } from '../../ui/dataFlag';

/**
 * **The claw machine's few bits of screen (#825)** while she plays:
 *
 * - **A touch layer over the picture.** Press anywhere and the claw glides to
 *   the spot under her finger; drag, and it follows. It is how a phone
 *   steers — walking is a tap on the park, there is no thumbstick — and it
 *   works with a mouse too. Laid over the canvas, so while she plays a tap
 *   never walks her and a drag never pans the view; laid *under* the rest of
 *   the HUD (the first child of the overlay), so the Drop chip and the menu
 *   stay on top of it.
 * - **The ✕**, top right — `.shop-close`, the same close button the keyring
 *   rack's close-up and the shops use, so it is one she has met.
 * - **One line of words** at the top: what to do, "So close!", "You won …!".
 *
 * Drop itself is the machine's own chip (`ClawMachine.zone`), at the bottom
 * middle where a ride's chip lives, so E, Enter, a tap and a click all press
 * the same one button.
 */
export class ClawHud {
  private readonly touch: HTMLDivElement;
  private readonly wrap: HTMLDivElement;
  private readonly words: HTMLDivElement;
  private readonly close: HTMLButtonElement;
  private pointing: (ndcX: number, ndcY: number) => void = () => undefined;
  private closing: () => void = () => undefined;
  private pressed: number | null = null;
  private shown = false;
  private said = '';
  /** Where it was first put: the page's root, player one's. */
  private readonly home: HTMLElement;

  constructor(uiRoot: HTMLElement) {
    this.touch = document.createElement('div');
    this.touch.className = 'claw-touch';
    this.touch.dataset.show = 'false';
    this.touch.addEventListener('pointerdown', (event) => {
      if (!this.shown) return;
      this.pressed = event.pointerId;
      this.touch.setPointerCapture?.(event.pointerId);
      this.point(event);
      event.preventDefault();
    });
    this.touch.addEventListener('pointermove', (event) => {
      if (this.pressed !== event.pointerId) return;
      this.point(event);
    });
    const lift = (event: PointerEvent): void => {
      if (this.pressed === event.pointerId) this.pressed = null;
    };
    this.touch.addEventListener('pointerup', lift);
    this.touch.addEventListener('pointercancel', lift);
    // A drag on the picture must not scroll or zoom the page underneath.
    this.touch.addEventListener('wheel', (event) => event.preventDefault(), { passive: false });
    this.home = uiRoot;
    uiRoot.prepend(this.touch);

    this.wrap = document.createElement('div');
    this.wrap.className = 'claw-hud';
    this.wrap.dataset.show = 'false';
    this.words = document.createElement('div');
    this.words.className = 'claw-say';
    this.words.setAttribute('role', 'status');
    this.words.setAttribute('aria-live', 'polite');
    this.words.dataset.empty = 'true';
    const closeWrap = document.createElement('div');
    closeWrap.className = 'claw-close';
    this.close = document.createElement('button');
    this.close.type = 'button';
    this.close.className = 'shop-close';
    this.close.setAttribute('aria-label', 'Stop playing the claw machine');
    this.close.textContent = '✕';
    this.close.addEventListener('click', () => {
      this.close.blur();
      this.closing();
    });
    closeWrap.append(this.close);
    this.wrap.append(this.words, closeWrap);
    uiRoot.append(this.wrap);
  }

  /** Where her finger (or the mouse) points the claw: normalised device coordinates. */
  /** Into `pane`, the half of the child who is playing, or back to the page's root with null. */
  moveTo(pane: HTMLElement | null): void {
    const to = pane ?? this.home;
    if (this.touch.parentElement === to) return;
    to.prepend(this.touch);
    to.append(this.wrap);
  }

  onPoint(handler: (ndcX: number, ndcY: number) => void): void {
    this.pointing = handler;
  }

  /** The ✕. */
  onClose(handler: () => void): void {
    this.closing = handler;
  }

  /** On while she plays, off otherwise. Written only when it changes. */
  show(on: boolean): void {
    if (on === this.shown) return;
    this.shown = on;
    if (!on) this.pressed = null;
    setDataFlag(this.touch, 'show', on ? 'true' : 'false');
    setDataFlag(this.wrap, 'show', on ? 'true' : 'false');
  }

  /** The one line of words. */
  say(text: string): void {
    if (text === this.said) return;
    this.said = text;
    this.words.textContent = text;
    setDataFlag(this.words, 'empty', text === '' ? 'true' : 'false');
  }

  /** What it says now — for the checks. */
  get saying(): string {
    return this.said;
  }

  dispose(): void {
    this.touch.remove();
    this.wrap.remove();
  }

  private point(event: PointerEvent): void {
    const rect = this.touch.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointing(((event.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((event.clientY - rect.top) / rect.height) * 2);
  }
}
