import { GAME_ACTIONS, type GameAction } from './actions';

/**
 * **What one player asks for in one frame, and nothing about how she asked.**
 *
 * Plain numbers and one boolean, so it can be copied, kept, sent and read back
 * (`JSON.stringify` and `JSON.parse` give the same frame). There is no key
 * code, button index, pixel or DOM node in it: a keyboard, a controller, a
 * thumb on the screen, a check's script and a player on another machine all
 * write the same thing.
 *
 * A {@link ControlSource} writes one of these each frame. A player's controls
 * (`InputSystem`) join the frames of her sources into what the game reads.
 */
export interface ControlFrame {
  /** Which way she pushes to walk: x right, y forward, no longer than 1. */
  moveX: number;
  moveY: number;
  /** Which way she looks about without walking: right and up are positive. */
  peekX: number;
  peekY: number;
  /** The actions held, a bit each: {@link actionBit}. */
  held: number;
  /**
   * Those of {@link held} that are held by a button with travel (a
   * controller's), so how hard is a question worth asking. A key or a thumb on
   * the screen is only ever all the way down.
   */
  pulled: number;
  /** How far the zoom buttons are pulled, 0 to 1, where they have travel. A light pull shows here before it counts as held. */
  zoomIn: number;
  zoomOut: number;
  /** Her hands are on the walking controls: a walk the game is making for her gives way. */
  hands: boolean;
}

/**
 * **One way of asking**: a device given to a player, or something standing in
 * for one.
 *
 * `read` is called once a frame with a blank frame to fill in. A press that
 * came and went since the last `read` is still held for this one frame, so
 * nothing quicker than a frame is lost; that is each source's own business.
 */
export interface ControlSource {
  read(frame: ControlFrame): void;
}

const PLACES = /* @__PURE__ */ (() => {
  const places = {} as Record<GameAction, number>;
  GAME_ACTIONS.forEach((action, at) => {
    places[action] = at;
  });
  return places;
})();

/** Every action's bit at once: what is left of a number that came from somewhere else. */
export const ALL_ACTION_BITS = /* @__PURE__ */ (() => (1 << GAME_ACTIONS.length) - 1)();

/** An action's place in `GAME_ACTIONS`, without looking for it. */
export function actionPlace(action: GameAction): number {
  return PLACES[action];
}

/** The bit an action has in {@link ControlFrame.held}: its place in `GAME_ACTIONS`. */
export function actionBit(action: GameAction): number {
  return 1 << PLACES[action];
}

export function blankFrame(): ControlFrame {
  return { moveX: 0, moveY: 0, peekX: 0, peekY: 0, held: 0, pulled: 0, zoomIn: 0, zoomOut: 0, hands: false };
}

export function clearFrame(frame: ControlFrame): void {
  frame.moveX = 0;
  frame.moveY = 0;
  frame.peekX = 0;
  frame.peekY = 0;
  frame.held = 0;
  frame.pulled = 0;
  frame.zoomIn = 0;
  frame.zoomOut = 0;
  frame.hands = false;
}

export function copyFrame(from: Readonly<ControlFrame>, to: ControlFrame): void {
  to.moveX = from.moveX;
  to.moveY = from.moveY;
  to.peekX = from.peekX;
  to.peekY = from.peekY;
  to.held = from.held;
  to.pulled = from.pulled;
  to.zoomIn = from.zoomIn;
  to.zoomOut = from.zoomOut;
  to.hands = from.hands;
}
