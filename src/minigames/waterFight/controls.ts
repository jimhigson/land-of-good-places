import { createHeldKeys } from '../../core/input/heldKeys';
import { createHeldPointer, type HeldPointer } from '../../core/input/heldPointer';

/**
 * The water fight's own reading of the keyboard and the screen.
 *
 * The mini-game framework hands every game a **one-button** input
 * (`MiniGameInput`), because one button is the only scheme that works
 * identically on a keyboard, a gamepad and a six-year-old's thumb. The rail
 * racer needs nothing more. A water fight does: you have to *walk*, and you have
 * to say *who* you are squirting.
 *
 * So this file adds exactly two channels the framework does not carry, and
 * nothing else:
 *
 * - **A walk axis** from WASD and the arrow keys.
 * - **Where the finger is**, in client pixels, plus press and release edges.
 *
 * Both come from the layer's own (`core/input/heldKeys.ts`, `heldPointer.ts`).
 *
 * `Space` is deliberately *not* read here: it arrives as `MiniGameInput.hold`
 * along with the gamepad's A button and the on-screen pad, and reading it twice
 * would fire two squirts. See the note on precedence in `WaterFight.update`.
 */

const LEFT_KEYS = new Set(['KeyA', 'ArrowLeft']);
const RIGHT_KEYS = new Set(['KeyD', 'ArrowRight']);
const UP_KEYS = new Set(['KeyW', 'ArrowUp']);
const DOWN_KEYS = new Set(['KeyS', 'ArrowDown']);

export interface WaterFightControls {
  /** -1..1, positive is right on the screen. */
  readonly moveX: number;
  /** -1..1, positive is up the screen. */
  readonly moveY: number;
  readonly pointer: HeldPointer;
  dispose(): void;
}

export function createControls(): WaterFightControls {
  const keys = createHeldKeys();
  const pointer = createHeldPointer('game');
  const axis = (negative: ReadonlySet<string>, positive: ReadonlySet<string>): number =>
    (keys.any(positive) ? 1 : 0) - (keys.any(negative) ? 1 : 0);
  return {
    get moveX(): number {
      return axis(LEFT_KEYS, RIGHT_KEYS);
    },
    get moveY(): number {
      return axis(DOWN_KEYS, UP_KEYS);
    },
    pointer,
    dispose(): void {
      keys.dispose();
      pointer.dispose();
    },
  };
}
