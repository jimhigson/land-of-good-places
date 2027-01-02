import type { GameAction, InteractFreeAction } from './actions';

/**
 * What a controller alone is doing this frame: its stick and d-pad merged (x
 * right, y forward, |v| <= 1, past the deadzone) and the actions its buttons
 * hold. For a mini-game with controls of its own (Keeb-Kerb), which reads its
 * keys itself but must not read the pad a second time: a player's controls are
 * her pad's one reader.
 */
export interface GamepadFrame {
  readonly x: number;
  readonly y: number;
  readonly held: ReadonlySet<GameAction>;
}

/**
 * **What one player is asking for this frame**: everything the game reads of
 * her controls, and nothing of how they are made.
 *
 * Every system that is handed controls (`FrameContext.input`, a
 * `ControlOwner`) is handed this. There is one for each player, so "she
 * pressed jump" always has a she. `InputSystem` is the one that is built; a
 * check can pass anything of this shape.
 *
 * Reading is not the same as changing nothing: the `take…` members use a press
 * up, so that it is one thing's press and no other's. The calls that steer the
 * controls from outside are not here but in the narrow interfaces below, each
 * with one kind of caller.
 */
export interface PlayerControls {
  /** Movement intent, x = strafe right, y = forward, camera-relative. |v| <= 1. */
  readonly moveX: number;
  readonly moveY: number;
  /** Magnitude of the movement vector, 0..1. Analogue on a gamepad stick. */
  readonly moveAmount: number;
  /** True when her own hands are asking for movement this frame, not a walk the game is making for her. */
  readonly manualMoveActive: boolean;
  /** Which way to look about without walking. Right and up are positive. */
  readonly peekX: number;
  readonly peekY: number;
  /** True for the frame of a hop the tap-navigator asked for. */
  readonly navigationHop: boolean;

  /** True for every frame the action is held. */
  isDown(action: GameAction): boolean;
  /** True only on the frame the action went down. Not `interact`: see {@link takeInteractPress}. */
  justPressed(action: InteractFreeAction): boolean;
  /** How far to zoom this frame, a natural-log amount. `dt` is real seconds. Ask once a frame. */
  zoomStep(dt: number): number;

  /** The use button's press, taken once: `world/InteractRouter.ts` is the one caller. */
  takeInteractPress(): boolean;
  /** Which of the other chips was pressed for: 1 the second, 2 the third, 0 neither. Taken once. */
  takeOtherChipPress(): 0 | 1 | 2;

  /** Anything at all was pressed this frame, bound to something or not. */
  readonly anyPress: boolean;
  /** Where a finger or the mouse went down since the last frame, in client pixels; null if nowhere, or if the pointer is not hers. */
  readonly pointerPress: { readonly x: number; readonly y: number } | null;
  /** {@link pointerPress} pressed something: nobody further on sees it. */
  takePointerPress(): void;
  /** A key by its own name (`KeyboardEvent.code`), on the frame it went down. Only ever true for the keyboard's player. */
  keyJustPressed(code: string): boolean;

  /** Her controller alone, this frame; null while she has none. */
  readonly gamepadFrame: GamepadFrame | null;
  /** True while she has a controller connected. */
  readonly gamepadConnected: boolean;
  /** Which of her own devices she last used. A mouse counts as the keyboard's desk. */
  readonly lastDevice: 'keyboard' | 'gamepad';
  /** A mouse is the last thing she used: she needs the buttons on the screen. */
  readonly mouseInUse: boolean;
  /** Her last press was of a key: not a finger, a mouse or a pad. */
  readonly keyboardInUse: boolean;
}

/**
 * **Saying who hears her controls this frame**: for `Controls`, `Screens` and
 * the top of the game's frame, and nothing that only plays.
 */
export interface ControlGate {
  /** A menu has had this frame's controls: nothing after it hears them, but for the use button. */
  silence(): void;
  /** This frame's presses and pushes mean nothing further, to anybody. */
  swallow(): void;
  /** `anyPress` and `pointerPress` were for something: nobody further on sees them. */
  takeAnyPress(): void;
  /** These keys mean something else for now; null gives them back. Asked every frame, before the update. */
  claimKeys(codes: ReadonlySet<string> | null): void;
}

/**
 * **Walking her on her behalf**: `TapNavigator`'s own channel into her
 * controls, so a tap on the ground and a key move her the same way.
 */
export interface NavigationAssist {
  /** Pushes the movement stick for her, after the update. Her own hands win. */
  setNavigationMove(x: number, y: number): void;
  /** Holds `sprint` for a double-tap "run there". Every frame, `false` once nothing needs it. */
  setNavigationSprint(active: boolean): void;
  /** One hop, on the next frame, that is not a press of `jump`. */
  hopForNavigation(): void;
  /** While held, her keys and stick move nothing: the game is walking her. */
  holdMovement(held: boolean): void;
}

/** **Buttons on the screen**, pressing for her: `ui/ScreenControls.ts` and the selfie's shutter. */
export interface VirtualButtons {
  /** One press of an action, seen as a clean edge however quick the finger. */
  pressVirtual(action: InteractFreeAction): void;
  /** Holds an action down for as long as a thumb is on its button. */
  holdVirtual(action: InteractFreeAction, held: boolean): void;
  /** Lets go of every hold. Called when the buttons are hidden. */
  clearVirtualHolds(): void;
}

/** **A ride that uses the mouse's right button** takes the browser's menu off it while she rides (`RailRace`). */
export interface MouseCapture {
  setMouseCaptureActive(active: boolean): void;
}
