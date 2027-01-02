import { GAMEPAD_DEADZONE } from '../../constants';
import { GAME_ACTIONS, type GameAction } from '../actions';
import { actionBit, actionPlace, type ControlFrame, type ControlSource } from '../ControlFrame';
import { buttonPull, deadzoneScale, isButtonPressed, type GamepadHub } from '../devices/GamepadHub';
import type { PadLayout } from '../layouts';
import type { GamepadFrame } from '../PlayerControls';

/**
 * **A controller as one player's controls.** Which controller is said once:
 * an index for a player who was given one, or `'first'` for the one player of
 * a game that has not given them out (`GamepadHub.first`).
 *
 * Beside the frame it writes, it keeps what only a controller has and only
 * this machine wants: the pad alone ({@link alone}, for a mini-game with
 * controls of its own) and how far each button is pulled ({@link pullOf}).
 */
export class GamepadSource implements ControlSource {
  readonly hub: GamepadHub;
  private seat: number | 'first';
  /** The layout as lists: walked every frame, so never rebuilt in one. */
  private readonly buttons: readonly { readonly index: number; readonly action: GameAction; readonly bit: number; readonly at: number }[];
  private readonly dpad: readonly { readonly index: number; readonly axis: readonly [number, number] }[];
  /** How far each action's button is pulled this frame, by the action's place in `GAME_ACTIONS`. */
  private readonly pulls: number[] = GAME_ACTIONS.map(() => 0);
  private readonly held = new Set<GameAction>();
  /** One object for every frame: nothing is made while she plays. */
  private readonly own: { x: number; y: number; readonly held: ReadonlySet<GameAction> } = { x: 0, y: 0, held: this.held };
  private present = false;

  constructor(hub: GamepadHub, which: number | 'first', layout: PadLayout) {
    this.hub = hub;
    this.seat = which;
    this.buttons = Object.entries(layout.actions).map(([index, action]) => ({
      index: Number(index),
      action,
      bit: actionBit(action),
      at: actionPlace(action),
    }));
    this.dpad = Object.entries(layout.dpad).map(([index, axis]) => ({ index: Number(index), axis }));
  }

  /** Which controller is hers: the browser's index for it, or `'first'`. */
  get which(): number | 'first' {
    return this.seat;
  }

  /**
   * Hers is the controller at `index` from now on: the browser gave it another
   * number when it came back, or the children have changed pads
   * (`game/session/padWatch.ts`). An index with nothing at it is no controller.
   */
  rebind(index: number): void {
    this.seat = index;
  }

  /** Is her controller there? For `'first'`, from the moment one is plugged in; for an index, as of this frame. */
  get connected(): boolean {
    return this.which === 'first' ? this.hub.firstIndex !== null : this.hub.pad(this.which) !== null;
  }

  /** Does a controller plugged in at `index` become hers? */
  takes(index: number): boolean {
    return this.which === 'first' || this.which === index;
  }

  /** The controller alone, this frame; null while it is not there. The same object every frame. */
  get alone(): GamepadFrame | null {
    return this.present ? this.own : null;
  }

  /** How far the button for an action is pulled, 0..1; 0 for an action with no button. */
  pullOf(action: GameAction): number {
    return this.pulls[actionPlace(action)] ?? 0;
  }

  read(frame: ControlFrame): void {
    const pad = this.which === 'first' ? this.hub.first() : this.hub.pad(this.which);
    this.held.clear();
    this.pulls.fill(0);
    this.present = pad !== null;
    if (!pad) return;

    let padX = pad.axes[0] ?? 0;
    // Browsers report "stick up" as -1 on the Y axis; flip it to "forward".
    let padY = -(pad.axes[1] ?? 0);
    const left = deadzoneScale(padX, padY, GAMEPAD_DEADZONE);
    if (left === 0) {
      padX = 0;
      padY = 0;
    } else {
      padX *= left;
      padY *= left;
    }

    const rightX = pad.axes[2] ?? 0;
    const rightY = -(pad.axes[3] ?? 0);
    const right = deadzoneScale(rightX, rightY, GAMEPAD_DEADZONE);
    if (right !== 0) {
      frame.peekX = rightX * right;
      frame.peekY = rightY * right;
    }

    for (const { index, action, bit, at } of this.buttons) {
      const pull = buttonPull(pad, index);
      if (pull > 0) this.pulls[at] = pull;
      if (isButtonPressed(pad, index)) {
        frame.held |= bit;
        this.held.add(action);
      }
    }
    for (const { index, axis } of this.dpad) {
      if (isButtonPressed(pad, index)) {
        padX += axis[0];
        padY += axis[1];
      }
    }
    const length = Math.hypot(padX, padY);
    if (length > 1) {
      padX /= length;
      padY /= length;
    }

    frame.moveX = padX;
    frame.moveY = padY;
    frame.hands = Math.hypot(padX, padY) > 0;
    // Everything a controller holds has travel, or says it has: a button that only clicks is pulled all the way.
    frame.pulled = frame.held;
    frame.zoomIn = this.pullOf('zoomIn');
    frame.zoomOut = this.pullOf('zoomOut');
    this.own.x = padX;
    this.own.y = padY;
  }
}
