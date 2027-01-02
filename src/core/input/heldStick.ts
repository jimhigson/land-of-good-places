import { GAMEPAD_DEADZONE } from '../constants';
import { applyRadialDeadzone } from './InputSystem';
import { isParkPress } from './parkPress';

/** Where to draw the on-screen stick: where the finger went down, and where it is. */
export interface StickTouch {
  readonly originX: number;
  readonly originY: number;
  readonly x: number;
  readonly y: number;
}

export interface StickReading {
  /** Screen-space, -1..1, never longer than 1. `x` is right, `y` is up. */
  readonly x: number;
  readonly y: number;
  /** She is asking for something: a key, a stick, or a finger that is down. */
  readonly wants: boolean;
  /** The finger has moved past the dead-zone. */
  readonly dragging: boolean;
  /** `null` when nothing is touching. */
  readonly touch: StickTouch | null;
}

export interface HeldStickOptions {
  /** Which of a controller's directions count: both sticks, for looking; or the left stick and the d-pad, for driving. */
  readonly pad: 'sticks' | 'drive';
  /** Pixels of thumb travel that count as all the way. Small — this is a phone. */
  readonly range: number;
  /** Pixels below which the touch has not yet become a drag. */
  readonly deadzone: number;
  /** A press that is somebody else's. */
  readonly ignore?: (event: PointerEvent) => boolean;
  /**
   * **Which of the machine's controls are this child's**, with two players:
   * only her keys, her controller and a press in her own part of the screen
   * move it, and a touch is told in her part's own pixels. Not given with one
   * player: all of them, as ever.
   */
  readonly hands?: PlayerHands;
}

/** One child's share of the machine's controls, for what reads them itself. */
export interface PlayerHands {
  /** The keyboard is hers. */
  readonly keyboard: boolean;
  /** Her controller: the browser's index for it, `'first'` for whichever there is, or `false` for none. */
  readonly gamepad: number | 'first' | false;
  /** Her part of the page, CSS pixels: a press outside it is not hers. */
  area(): { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
}

/** Whether a press is in her part of the page, and not on the park's own pause (`parkPress.ts`). Any press, with nobody to share with. */
export function inHands(hands: PlayerHands | undefined, event: { readonly clientX: number; readonly clientY: number; readonly target?: EventTarget | null }): boolean {
  if (!hands) return true;
  if (isParkPress(event.target)) return false;
  const { left, top, width, height } = hands.area();
  return event.clientX >= left && event.clientX < left + width && event.clientY >= top && event.clientY < top + height;
}

export interface HeldStick {
  read(): StickReading;
  dispose(): void;
}

const NOTHING: StickReading = { x: 0, y: 0, wants: false, dragging: false, touch: null };

/**
 * **One stick, from whatever she is holding**: the arrows or WASD, a
 * controller, or a finger dragged from where it went down. Looking round a ride
 * (`rideLook.ts`) and driving a dodgem both read it.
 *
 * It listens on the window: the mini-game overlay captures the pointer for its
 * own hold, but the events still bubble.
 */
export function createHeldStick(options: HeldStickOptions): HeldStick {
  const { pad, range, deadzone, ignore, hands } = options;
  const keyboard = hands?.keyboard ?? true;
  const keys = new Set<string>();
  let pointerId: number | null = null;
  let originX = 0;
  let originY = 0;
  let currentX = 0;
  let currentY = 0;

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!keyboard) return;
    keys.add(event.code);
    // The arrows scroll the page on a laptop otherwise.
    if (event.code.startsWith('Arrow')) event.preventDefault();
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    keys.delete(event.code);
  };
  const onBlur = (): void => {
    // Alt-tabbing away with a key down must not leave it turning for ever.
    keys.clear();
    pointerId = null;
  };
  const onPointerDown = (event: PointerEvent): void => {
    if (pointerId !== null || ignore?.(event) || !inHands(hands, event)) return;
    pointerId = event.pointerId;
    originX = event.clientX;
    originY = event.clientY;
    currentX = event.clientX;
    currentY = event.clientY;
  };
  const onPointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== pointerId) return;
    currentX = event.clientX;
    currentY = event.clientY;
  };
  const onPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== pointerId) return;
    pointerId = null;
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('pointermove', onPointerMove, true);
  window.addEventListener('pointerup', onPointerUp, true);
  window.addEventListener('pointercancel', onPointerUp, true);

  return {
    read(): StickReading {
      let x = 0;
      let y = 0;

      if (keys.has('ArrowLeft') || keys.has('KeyA')) x -= 1;
      if (keys.has('ArrowRight') || keys.has('KeyD')) x += 1;
      if (keys.has('ArrowUp') || keys.has('KeyW')) y += 1;
      if (keys.has('ArrowDown') || keys.has('KeyS')) y -= 1;
      let wants = x !== 0 || y !== 0;

      const pads = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
      for (const gamepad of pads) {
        if (!gamepad) continue;
        // Another child's controller is not hers.
        if (hands && (hands.gamepad === false || (typeof hands.gamepad === 'number' && gamepad.index !== hands.gamepad))) continue;
        // The park's own dead-zone. Browsers report "stick up" as -1; flipped, up is up.
        const [lx, ly] = applyRadialDeadzone(gamepad.axes[0] ?? 0, -(gamepad.axes[1] ?? 0), GAMEPAD_DEADZONE);
        let px = lx;
        let py = ly;
        if (pad === 'sticks') {
          const [rx, ry] = applyRadialDeadzone(gamepad.axes[2] ?? 0, -(gamepad.axes[3] ?? 0), GAMEPAD_DEADZONE);
          px = rx + lx;
          py = ry + ly;
        } else {
          if (gamepad.buttons[14]?.pressed) px -= 1;
          if (gamepad.buttons[15]?.pressed) px += 1;
          if (gamepad.buttons[12]?.pressed) py += 1;
          if (gamepad.buttons[13]?.pressed) py -= 1;
        }
        if (px !== 0 || py !== 0) wants = true;
        x += px;
        y += py;
      }

      let touch: StickTouch | null = null;
      let dragging = false;
      if (pointerId !== null) {
        wants = true;
        const dx = currentX - originX;
        const dy = currentY - originY;
        const distance = Math.hypot(dx, dy);
        // In her own part's pixels, where what is drawn for it is laid out.
        const area = hands?.area();
        const left = area?.left ?? 0;
        const top = area?.top ?? 0;
        touch = { originX: originX - left, originY: originY - top, x: currentX - left, y: currentY - top };
        if (distance > deadzone) {
          dragging = true;
          const strength = Math.min(1, (distance - deadzone) / (range - deadzone));
          x += (dx / distance) * strength;
          y -= (dy / distance) * strength; // screen Y is positive downwards
        }
      }

      const length = Math.hypot(x, y);
      if (length > 1) {
        x /= length;
        y /= length;
      }
      if (length === 0 && !wants) return NOTHING;
      return { x, y, wants, dragging, touch };
    },

    dispose(): void {
      keys.clear();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', onPointerUp, true);
      window.removeEventListener('pointercancel', onPointerUp, true);
    },
  };
}
