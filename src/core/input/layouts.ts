import {
  GAMEPAD_ACTION_BINDINGS,
  GAMEPAD_DPAD_BINDINGS,
  KEYBOARD_ACTION_BINDINGS,
  KEYBOARD_MOVE_BINDINGS,
  KEYBOARD_PEEK_BINDINGS,
  MOUSE_ACTION_BINDINGS,
  type GameAction,
} from './actions';

/**
 * **Which keys are which, as data**: a player's keyboard is a layout, so two
 * players can have different keys, or the same ones on different machines.
 * Keyed by `KeyboardEvent.code`.
 */
export interface BindingLayout {
  /** Keys that push the walking stick: x right, y forward. */
  readonly move: Readonly<Record<string, readonly [number, number]>>;
  /** Keys that look about without walking. */
  readonly peek: Readonly<Record<string, readonly [number, number]>>;
  readonly actions: Readonly<Record<string, GameAction>>;
}

/** The whole keyboard, as one player has always had it (`actions.ts`). */
export const WHOLE_KEYBOARD: BindingLayout = {
  move: KEYBOARD_MOVE_BINDINGS,
  peek: KEYBOARD_PEEK_BINDINGS,
  actions: KEYBOARD_ACTION_BINDINGS,
};

/** A controller's buttons, by index in the W3C "standard" mapping. */
export interface PadLayout {
  readonly actions: Readonly<Record<number, GameAction>>;
  /** Buttons that push the walking stick as well: the d-pad. */
  readonly dpad: Readonly<Record<number, readonly [number, number]>>;
}

export const STANDARD_PAD: PadLayout = {
  actions: GAMEPAD_ACTION_BINDINGS,
  dpad: GAMEPAD_DPAD_BINDINGS,
};

/** A mouse's buttons, by `MouseEvent.button`. */
export type MouseLayout = Readonly<Record<number, GameAction>>;

export const MOUSE_BUTTONS: MouseLayout = MOUSE_ACTION_BINDINGS;
