import { GAMEPAD_DEADZONE } from '../../constants';
import { GAME_ACTIONS, type GameAction } from '../actions';
import { actionBit, actionPlace, type ControlFrame, type ControlSource } from '../ControlFrame';
import { buttonPull, deadzoneScale, isButtonPressed, type GamepadHub } from '../devices/GamepadHub';
import type { PadLayout } from '../layouts';
import type { GamepadFrame } from '../PlayerControls';

/**
 * **A controller as one player's controls.** Which controller is said once:
 * an index for a player who was given one, `'first'` for the one player of
 * a game that has not given them out (`GamepadHub.first`), or `'any'` for the
 * screens before anybody has one: every controller there is works them, not
 * only the one that woke last (`screenLoop.ts`).
 *
 * Beside the frame it writes, it keeps what only a controller has and only
 * this machine wants: the pad alone ({@link alone}, for a mini-game with
 * controls of its own) and how far each button is pulled ({@link pullOf}).
 */
export class GamepadSource implements ControlSource {
  readonly hub: GamepadHub;
  private seat: number | 'first' | 'any';
  /** The layout as lists: walked every frame, so never rebuilt in one. */
  private readonly buttons: readonly { readonly index: number; readonly action: GameAction; readonly bit: number; readonly at: number }[];
  private readonly dpad: readonly { readonly index: number; readonly axis: readonly [number, number] }[];
  /** How far each action's button is pulled this frame, by the action's place in `GAME_ACTIONS`. */
  private readonly pulls: number[] = GAME_ACTIONS.map(() => 0);
  private readonly held = new Set<GameAction>();
  /** One object for every frame: nothing is made while she plays. */
  private readonly own: { x: number; y: number; readonly held: ReadonlySet<GameAction> } = { x: 0, y: 0, held: this.held };
  private present = false;

  constructor(hub: GamepadHub, which: number | 'first' | 'any', layout: PadLayout) {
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

  /** Which controller is hers: the browser's index for it, `'first'`, or `'any'` for every one there is at once. */
  get which(): number | 'first' | 'any' {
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
    if (this.which === 'any') return this.hub.connected.length > 0;
    return this.which === 'first' ? this.hub.firstIndex !== null : this.hub.pad(this.which) !== null;
  }

  /** Does a controller plugged in at `index` become hers? */
  takes(index: number): boolean {
    return this.which === 'first' || this.which === 'any' || this.which === index;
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
    this.held.clear();
    this.pulls.fill(0);
    this.own.x = this.own.y = 0;
    if (this.which === 'any') {
      // Every controller there is, as one: any button of any of them, and the stick that is pushed furthest.
      this.present = false;
      for (const index of this.hub.connected) {
        const pad = this.hub.pad(index);
        if (!pad) continue;
        this.present = true;
        this.readPad(pad, frame);
      }
    } else {
      const pad = this.which === 'first' ? this.hub.first() : this.hub.pad(this.which);
      this.present = pad !== null;
      if (pad) this.readPad(pad, frame);
    }
    if (!this.present) return;
    frame.hands = Math.hypot(frame.moveX, frame.moveY) > 0;
    // Everything a controller holds has travel, or says it has: a button that only clicks is pulled all the way.
    frame.pulled = frame.held;
    frame.zoomIn = this.pullOf('zoomIn');
    frame.zoomOut = this.pullOf('zoomOut');
  }

  /** One controller into the frame, over whatever another has already put there (`'any'`): buttons add up, and the stick pushed furthest is the one heard. */
  private readPad(pad: Gamepad, frame: ControlFrame): void {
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
    if (right !== 0 && Math.hypot(rightX * right, rightY * right) >= Math.hypot(frame.peekX, frame.peekY)) {
      frame.peekX = rightX * right;
      frame.peekY = rightY * right;
    }

    for (const { index, action, bit, at } of this.buttons) {
      const pull = buttonPull(pad, index);
      if (pull > (this.pulls[at] ?? 0)) this.pulls[at] = pull;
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
    if (Math.hypot(padX, padY) < Math.hypot(this.own.x, this.own.y)) return;
    frame.moveX = this.own.x = padX;
    frame.moveY = this.own.y = padY;
  }
}
