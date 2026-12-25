/** How far a finger may slide and still count as a tap rather than a drag, px. */
const DRAG_SLOP = 12;

export interface HeldPointer {
  readonly down: boolean;
  /** True only on the frame it went down, and on the frame it came up. */
  readonly pressed: boolean;
  readonly released: boolean;
  /** Client pixels. */
  readonly x: number;
  readonly y: number;
  /** It has slid far enough to be a drag, not a tap. */
  readonly dragged: boolean;
  /** Clears the one-frame edges. Call at the end of the game's update. */
  endFrame(): void;
  dispose(): void;
}

/**
 * **Where the finger or the mouse is**, for a game that is pointed at.
 *
 * `game`: every press, whatever it is on; a mini-game's overlay takes the
 * pointer for its own hold, so this sees it first. `mouse`: the mouse alone, and
 * only where no button has taken the press.
 */
export function createHeldPointer(of: 'game' | 'mouse'): HeldPointer {
  const mouseOnly = of === 'mouse';
  const state = { down: false, pressed: false, released: false, x: 0, y: 0, dragged: false };
  let startX = 0;
  let startY = 0;
  const letGo = (): void => {
    if (state.down) state.released = true;
    state.down = false;
  };
  const onPointer = (event: PointerEvent): void => {
    const mouse = event.pointerType === 'mouse';
    if (mouseOnly && !mouse) return;
    if (event.type === 'pointerup' || event.type === 'pointercancel') {
      letGo();
      return;
    }
    if (event.type === 'pointerdown') {
      if (mouse && event.button !== 0) return;
      state.down = true;
      state.pressed = true;
      state.dragged = false;
      startX = event.clientX;
      startY = event.clientY;
    } else if (state.down && Math.hypot(event.clientX - startX, event.clientY - startY) > DRAG_SLOP) {
      state.dragged = true;
    }
    state.x = event.clientX;
    state.y = event.clientY;
  };
  const types = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const;
  for (const type of types) window.addEventListener(type, onPointer, !mouseOnly);
  window.addEventListener('blur', letGo);
  return Object.assign(state, {
    endFrame(): void {
      state.pressed = false;
      state.released = false;
    },
    dispose(): void {
      for (const type of types) window.removeEventListener(type, onPointer, !mouseOnly);
      window.removeEventListener('blur', letGo);
    },
  });
}
