/**
 * **Looking around with the mouse, as in a first-person game**: click the view
 * and the pointer goes, and then she looks wherever the mouse moves. Another
 * click, or Escape, gives the pointer back, for the buttons on the screen.
 *
 * One owner of the browser's pointer lock. A view that can be looked round asks
 * {@link MouseLook.turn} every frame it is on screen; the moment nothing asks,
 * or a panel opens, the pointer comes back by itself.
 */

export interface MouseTurn {
  /** Pixels since the last frame, right and down. */
  readonly dx: number;
  readonly dy: number;
}

/** After the browser takes Escape to give the pointer back, how long a late keydown for it is still that one, ms. */
const ESCAPE_ECHO = 300;

export class MouseLook {
  private locked = false;
  /** The browser would not: she drags, as a finger does. */
  private refused = false;
  private asked = false;
  private askedBefore = false;
  private held = false;
  private freedAt = -Infinity;
  private readonly turned = { dx: 0, dy: 0 };
  private readonly next = { dx: 0, dy: 0 };

  attach(): void {
    if (typeof document === 'undefined') return;
    document.addEventListener('pointerlockchange', this.onChange);
    document.addEventListener('pointerlockerror', this.onRefused);
    document.addEventListener('mousemove', this.onMove, { passive: true });
  }

  detach(): void {
    if (typeof document === 'undefined') return;
    document.removeEventListener('pointerlockchange', this.onChange);
    document.removeEventListener('pointerlockerror', this.onRefused);
    document.removeEventListener('mousemove', this.onMove);
    this.release();
  }

  /** Is the pointer away, and the mouse turning her head? */
  get looking(): boolean {
    return this.locked;
  }

  /** Is there a view on screen a click would let her look round? */
  get offered(): boolean {
    return this.works && this.askedBefore && !this.held;
  }

  /** False where the browser has no pointer lock, or has refused it: there a mouse drags. */
  get works(): boolean {
    return !this.refused && typeof document !== 'undefined' && 'pointerLockElement' in document;
  }

  /** How far to turn this frame, or null while the mouse is not looking. Ask every frame the view is up. */
  turn(): MouseTurn | null {
    this.asked = true;
    return this.locked ? this.turned : null;
  }

  /** Once a frame, before anybody asks. `held`: a panel or a pause has the screen, and needs the pointer. */
  beginFrame(): void {
    this.askedBefore = this.asked;
    this.asked = false;
    this.turned.dx = this.next.dx;
    this.turned.dy = this.next.dy;
    this.next.dx = 0;
    this.next.dy = 0;
    if (this.locked && !this.askedBefore) this.release();
  }

  hold(held: boolean): void {
    this.held = held;
    if (held) this.release();
  }

  /** A click on `target`, and soon after it, as browsers insist: starts looking, if there is a view to look round and it was not on a button. */
  begin(target: EventTarget | null): void {
    if (this.locked || !this.offered || !(target instanceof Element)) return;
    if (target.closest('button, a, input, [role="button"]')) return;
    try {
      // A promise in the browsers that have it; the refusal comes as an event too.
      void Promise.resolve(target.requestPointerLock() as unknown).catch(this.onRefused);
    } catch {
      this.onRefused();
    }
  }

  release(): void {
    if (this.locked && document.pointerLockElement) document.exitPointerLock();
  }

  /** Is this Escape only the browser giving the pointer back? Then it must not end her ride as well. */
  tookEscape(at: number): boolean {
    const took = this.locked || at - this.freedAt < ESCAPE_ECHO;
    this.release();
    return took;
  }

  private readonly onChange = (event: Event): void => {
    const locked = document.pointerLockElement !== null;
    if (this.locked && !locked) this.freedAt = event.timeStamp;
    this.locked = locked;
    this.next.dx = 0;
    this.next.dy = 0;
  };

  private readonly onRefused = (): void => {
    // Asking again too soon after Escape is refused as well, and means nothing.
    if (performance.now() - this.freedAt > 2000) this.refused = true;
  };

  private readonly onMove = (event: MouseEvent): void => {
    if (!this.locked) return;
    this.next.dx += event.movementX;
    this.next.dy += event.movementY;
  };
}

export const mouseLook = new MouseLook();
