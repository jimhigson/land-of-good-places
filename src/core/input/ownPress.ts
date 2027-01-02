import { inHands, type PlayerHands } from './heldStick';
import { mouseLook } from './mouseLook';

/** Where somebody pressed, client pixels. */
export interface Press {
  readonly x: number;
  readonly y: number;
}

/**
 * **One child's presses on a ride she points at, with two players**: a finger
 * in her own part of the page, and the mouse for the child whose it is. The
 * mouse's own record (`InputSystem.pointerPress`) is player one's and has
 * every press anywhere on the page, so it cannot tell two children's fingers
 * apart, and a child who plays by touch alone has none.
 *
 * It listens for as long as she rides: {@link dispose} it when she gets off.
 */
export class OwnPress {
  private readonly fingers: PlayerHands | null;
  private readonly mouse: boolean;
  private at: Press | null = null;
  /** The press was the mouse's while it looks round for her: on the middle of what she sees, wherever the pointer was left. */
  private middle = false;

  /** `fingers`: her part of the page, or null where the glass is not hers. */
  constructor(fingers: PlayerHands | null, mouse: boolean) {
    this.fingers = fingers;
    this.mouse = mouse;
    window.addEventListener('pointerdown', this.onPointerDown, { capture: true, passive: true });
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    const byMouse = event.pointerType === 'mouse';
    if (byMouse ? !this.mouse : !this.fingers || !inHands(this.fingers, event)) return;
    this.middle = byMouse && mouseLook.looking;
    this.at = { x: event.clientX, y: event.clientY };
  };

  /** Her press since this was last asked, or null; `middle` is the middle of her picture. Asked once a frame. */
  take(middle: () => Press): Press | null {
    const { at } = this;
    this.at = null;
    return at && this.middle ? middle() : at;
  }

  dispose(): void {
    window.removeEventListener('pointerdown', this.onPointerDown, { capture: true });
  }
}
