import type { GameAction } from '../actions';
import { actionBit, type ControlFrame, type ControlSource } from '../ControlFrame';

/**
 * How many frames a pressed on-screen button stays held for.
 *
 * It must be at least one, or a tap that lands and lifts inside a single frame
 * would never be seen. Two gives the edge a frame of slack without a stray
 * double-hop, since everything bound to a touch button is a `justPressed` query.
 */
const VIRTUAL_PRESS_FRAMES = 2;

/**
 * **Buttons on the screen as one player's controls**: a thumb on the hop
 * button is indistinguishable, downstream, from a thumb on the space bar. Each
 * player has her own, since the buttons are drawn for her.
 */
export class ScreenSource implements ControlSource {
  private readonly presses = new Map<GameAction, number>();
  /** Actions a button is *holding* down. */
  private readonly holds = new Set<GameAction>();
  /** The tapped-key rule, for on-screen buttons: held since the last frame, let go of or not. */
  private readonly taps = new Set<GameAction>();

  /** Held for a couple of frames, so a finger quicker than the frame is still one clean press. */
  press(action: GameAction): void {
    this.presses.set(action, VIRTUAL_PRESS_FRAMES);
  }

  /** Down for as long as a thumb is on it. Whoever holds lets go. */
  hold(action: GameAction, held: boolean): void {
    if (held) {
      this.holds.add(action);
      this.taps.add(action);
    } else this.holds.delete(action);
  }

  /** Lets go of every hold, and of a tap not yet seen: the buttons were put away. */
  clear(): void {
    this.holds.clear();
    this.taps.clear();
  }

  /** A window that loses focus mid-press never delivers the `pointerup`: she would climb forever. */
  blur(): void {
    this.holds.clear();
  }

  read(frame: ControlFrame): void {
    for (const [action, framesLeft] of this.presses) {
      frame.held |= actionBit(action);
      if (framesLeft <= 1) this.presses.delete(action);
      else this.presses.set(action, framesLeft - 1);
    }
    // Held buttons never expire on their own — the button that set one clears it.
    for (const action of this.holds) frame.held |= actionBit(action);
    // Nor is a tap that came and went between two frames lost: "jump out!" in
    // the balloon did nothing for a quick finger on a slow frame (Jim, 26 Dec 2026).
    for (const action of this.taps) frame.held |= actionBit(action);
    this.taps.clear();
  }
}
