import { GAMEPAD_BUTTON_THRESHOLD } from '../../constants';
import { clamp } from '../../mathUtils';
import type { GameAction } from '../actions';
import { actionBit, blankFrame, clearFrame, copyFrame, type ControlFrame, type ControlSource } from '../ControlFrame';

/**
 * **Controls a check or a test writes by hand**, in the game's own words: push
 * this way, hold that, tap the other. No events, no browser, no device.
 *
 * What is set stays until it is changed, as a held key does; a {@link tap} is
 * down for the next frame only.
 */
export class ScriptedSource implements ControlSource {
  private readonly next = blankFrame();
  private taps = 0;

  /** Pushes the walking stick: x right, y forward. Longer than 1 is 1. */
  move(x: number, y: number): this {
    const length = Math.hypot(x, y);
    this.next.moveX = length > 1 ? x / length : x;
    this.next.moveY = length > 1 ? y / length : y;
    this.next.hands = length > 0;
    return this;
  }

  /** Looks about without walking. */
  peek(x: number, y: number): this {
    this.next.peekX = x;
    this.next.peekY = y;
    return this;
  }

  hold(action: GameAction, held = true): this {
    if (held) this.next.held |= actionBit(action);
    else this.next.held &= ~actionBit(action);
    return this;
  }

  /** Down for the next frame, and up again. */
  tap(action: GameAction): this {
    this.taps |= actionBit(action);
    return this;
  }

  /** Pulls a zoom trigger this far, 0..1: held once it is past where a real one counts as pressed. */
  pull(action: 'zoomIn' | 'zoomOut', amount: number): this {
    const pull = clamp(amount, 0, 1);
    this.next[action] = pull;
    const bit = actionBit(action);
    if (pull > GAMEPAD_BUTTON_THRESHOLD) {
      this.next.held |= bit;
      this.next.pulled |= bit;
    } else {
      this.next.held &= ~bit;
      this.next.pulled &= ~bit;
    }
    return this;
  }

  /** Lets go of everything. */
  rest(): this {
    clearFrame(this.next);
    this.taps = 0;
    return this;
  }

  read(frame: ControlFrame): void {
    copyFrame(this.next, frame);
    frame.held |= this.taps;
    this.taps = 0;
  }
}
