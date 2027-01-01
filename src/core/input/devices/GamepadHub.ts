import { GAMEPAD_BUTTON_THRESHOLD, GAMEPAD_TRIGGER_DEADZONE } from '../../constants';
import { clamp } from '../../mathUtils';

/** Told, as it happens, that a controller was plugged in or woke up. */
export interface GamepadWatcher {
  padConnected(index: number): void;
}

const NO_PADS: readonly (Gamepad | null)[] = [];

/**
 * **Every controller on the machine, read once a frame**, by the index the
 * browser gives each. It knows nothing of players; a player's controller is a
 * `GamepadSource` over this, with an index of her own, or `'first'`.
 *
 * `navigator.getGamepads()` builds a fresh list each time it is asked, so it
 * is asked once, in {@link poll} (`InputDevices`), however many players and
 * screens read the answer.
 *
 * For a screen where players choose their controls it also says which pads
 * there are ({@link connected}) and which had a button go down this frame
 * ({@link justPressed}): a browser shows a page no controller at all until a
 * button on it is pressed, so "press a button to join" is the only honest way
 * to ask.
 */
export class GamepadHub {
  private pads: readonly (Gamepad | null)[] = NO_PADS;
  /** False where there is no Gamepad API to ask: nothing is read, and {@link firstIndex} is left alone. */
  private readable = false;
  /** The pad `'first'` means: the one last plugged in, else the first found. */
  private latched: number | null = null;
  private readonly indices: number[] = [];
  /** A bit for each pad with any button down, this frame and the one before. */
  private holding = 0;
  private wasHolding = 0;
  private readonly watchers: GamepadWatcher[] = [];

  attach(target: Window): void {
    target.addEventListener('gamepadconnected', this.onConnected as EventListener);
    target.addEventListener('gamepaddisconnected', this.onDisconnected as EventListener);
  }

  detach(target: Window): void {
    target.removeEventListener('gamepadconnected', this.onConnected as EventListener);
    target.removeEventListener('gamepaddisconnected', this.onDisconnected as EventListener);
  }

  /** Asks the browser for its controllers: once a frame. */
  poll(): void {
    this.readable = typeof navigator !== 'undefined' && !!navigator.getGamepads;
    this.pads = this.readable ? navigator.getGamepads() : NO_PADS;
    this.indices.length = 0;
    this.wasHolding = this.holding;
    this.holding = 0;
    for (const pad of this.pads) {
      if (!pad || !pad.connected) continue;
      this.indices.push(pad.index);
      if (anyButtonPressed(pad)) this.holding |= 1 << pad.index;
    }
  }

  /** The controller at this index, as of this frame; null if there is none there. */
  pad(index: number): Gamepad | null {
    const pad = this.pads[index];
    return pad && pad.connected ? pad : null;
  }

  /**
   * The one controller of a game that has not given them out: the pad already
   * latched onto, otherwise the first live one, which is then kept. A pad
   * plugged in later takes over, as it always has for one player; two players
   * are given an index each instead.
   */
  first(): Gamepad | null {
    if (!this.readable) return null;
    if (this.latched !== null) {
      const existing = this.pads[this.latched];
      if (existing && existing.connected) return existing;
      this.latched = null;
    }
    for (const pad of this.pads) {
      if (pad && pad.connected) {
        this.latched = pad.index;
        return pad;
      }
    }
    return null;
  }

  /** Which pad {@link first} means; null while there is none. */
  get firstIndex(): number | null {
    return this.latched;
  }

  /** The indices of the controllers there are this frame, lowest first. The same array each frame: copy it to keep it. */
  get connected(): readonly number[] {
    return this.indices;
  }

  /** Any button of this pad is down this frame. */
  isHolding(index: number): boolean {
    return (this.holding & (1 << index)) !== 0;
  }

  /** A button went down on this pad this frame, with none down the frame before: "press a button to join". */
  justPressed(index: number): boolean {
    return (this.holding & ~this.wasHolding & (1 << index)) !== 0;
  }

  watch(watcher: GamepadWatcher): void {
    this.watchers.push(watcher);
  }

  unwatch(watcher: GamepadWatcher): void {
    const at = this.watchers.indexOf(watcher);
    if (at >= 0) this.watchers.splice(at, 1);
  }

  private readonly onConnected = (event: GamepadEvent): void => {
    this.latched = event.gamepad.index;
    for (const watcher of this.watchers) watcher.padConnected(event.gamepad.index);
  };

  private readonly onDisconnected = (event: GamepadEvent): void => {
    if (this.latched === event.gamepad.index) this.latched = null;
  };
}

function anyButtonPressed(pad: Gamepad): boolean {
  for (let index = 0; index < pad.buttons.length; index += 1) if (isButtonPressed(pad, index)) return true;
  return false;
}

export function isButtonPressed(pad: Gamepad, index: number): boolean {
  const button = pad.buttons[index];
  if (!button) return false;
  return button.pressed || button.value > GAMEPAD_BUTTON_THRESHOLD;
}

/** How far a button is pulled, 0..1: past the dead-zone for one that says, all the way for one that only clicks. */
export function buttonPull(pad: Gamepad, index: number): number {
  const button = pad.buttons[index];
  if (!button) return 0;
  if (button.value > 0) return clamp((button.value - GAMEPAD_TRIGGER_DEADZONE) / (1 - GAMEPAD_TRIGGER_DEADZONE), 0, 1);
  return button.pressed ? 1 : 0;
}

/**
 * Radial dead-zone: kills stick drift near centre while keeping the full 0..1
 * analogue range beyond it, so a gentle push really is a gentle walk.
 *
 * Exported because a mini-game that reads the pad itself — the dodgems, which
 * needs a *direction* and so cannot go through the framework's one-button
 * input — must feel identical to walking about the park. One stick, one feel,
 * whichever side of a stall door the child is on.
 */
export function applyRadialDeadzone(x: number, y: number, deadzone: number): [number, number] {
  const length = Math.hypot(x, y);
  if (length < deadzone) return [0, 0];
  const scaled = Math.min(1, (length - deadzone) / (1 - deadzone)) / length;
  return [x * scaled, y * scaled];
}

/** How much of a stick's push is left past its dead-zone: what {@link applyRadialDeadzone} multiplies both axes by, with nothing made to hold the answer. */
export function deadzoneScale(x: number, y: number, deadzone: number): number {
  const length = Math.hypot(x, y);
  if (length < deadzone) return 0;
  return Math.min(1, (length - deadzone) / (1 - deadzone)) / length;
}
