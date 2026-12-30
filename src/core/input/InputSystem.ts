import { mouseLook } from './mouseLook';
import { GAMEPAD_BUTTON_THRESHOLD, GAMEPAD_DEADZONE, GAMEPAD_TRIGGER_DEADZONE } from '../constants';
import { isTouchDevice } from '../device';
import { clamp } from '../mathUtils';
import {
  GAMEPAD_ACTION_BINDINGS,
  GAMEPAD_DPAD_BINDINGS,
  GAME_ACTIONS,
  KEYBOARD_ACTION_BINDINGS,
  KEYBOARD_MOVE_BINDINGS,
  KEYBOARD_PEEK_BINDINGS,
  MOUSE_ACTION_BINDINGS,
  type GameAction,
  type InteractFreeAction,
} from './actions';
import { HoldZoom, zoomRate } from './HoldZoom';

/** The binding tables as lists: walked every frame, so never rebuilt in one. */
const PAD_BUTTONS = Object.entries(GAMEPAD_ACTION_BINDINGS).map(([index, action]) => ({ index: Number(index), action }));
const PAD_DPAD = Object.entries(GAMEPAD_DPAD_BINDINGS).map(([index, axis]) => ({ index: Number(index), axis }));

/**
 * What the gamepad alone is doing this frame: its stick and d-pad merged (x
 * right, y forward, |v| <= 1, past the deadzone) and the actions its buttons
 * hold (`GAMEPAD_ACTION_BINDINGS`). For a mini-game with controls of its own
 * (Keeb-Kerb), which reads its keys itself but must not read the pad a second
 * time: this class is the pad's one reader.
 */
export interface GamepadFrame {
  readonly x: number;
  readonly y: number;
  readonly held: ReadonlySet<GameAction>;
}

/** A read-only snapshot of "what the player is asking for" this frame. */
export interface InputSnapshot {
  /** Movement intent on the ground plane. x = right, y = forward. |v| <= 1. */
  readonly moveX: number;
  readonly moveY: number;
  /** Magnitude of the movement vector, 0..1. Analogue on a gamepad stick. */
  readonly moveAmount: number;
  /** True while any gamepad is connected — used to swap on-screen hints. */
  readonly gamepadConnected: boolean;
  /** The most recent device the player actually used. */
  readonly lastDevice: 'keyboard' | 'gamepad';
}

/**
 * How many `update()` calls a virtual (on-screen) button press stays held for.
 *
 * It must be at least one, or a tap that lands and lifts inside a single frame
 * would never be seen. Two gives the edge a frame of slack without a stray
 * double-hop, since everything bound to a touch button is a `justPressed` query.
 */
const VIRTUAL_PRESS_FRAMES = 2;

/**
 * Sent on `window` when a controller button goes down, which the browser never
 * says itself: for what waits on a first touch (the sound, an update).
 */
export const PAD_PRESS = 'lgp-pad-press';

/** Tags that own their keystrokes outright — see {@link isTextEntryTarget}. */
const TEXT_ENTRY_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * True when a keystroke belongs to something the player is *typing into*
 * rather than to the park.
 *
 * This exists because {@link InputSystem} listens on `window` and stays
 * attached for the whole session (`Game.start`/`stop`), so **every** DOM field
 * rendered over the running game shares its keyboard. Without this guard the
 * `preventDefault` below swallows the keystroke entirely: `w a s d e f i p`,
 * `Space` and `Backspace` are all bound, so a child called Wren could not type
 * her own name into the character creator over a live game, and could not delete
 * a character either. See issue #189 — the character creator was simply the
 * first field to be shown over a live game, not the only one that will be
 * (the keychain shop dialog is next).
 *
 * Fixed here rather than at the call site on purpose: one guard covers every
 * dialog anyone mounts in future, whereas a fix in that one creator would have
 * protected only that creator.
 *
 * Duck-typed on `tagName`/`isContentEditable` rather than
 * `instanceof HTMLInputElement`: `instanceof` is bound to one realm, so it
 * answers "no" for a field inside an iframe — and a false "no" here is exactly
 * the bug this guard exists to prevent. `SELECT` is included because its
 * keyboard is arrows and `Space`; every `INPUT` is covered rather than just
 * the text-ish ones, because a checkbox is toggled with `Space` and a range
 * slider is driven with the arrow keys.
 */
export function isTextEntryTarget(target: EventTarget | null): boolean {
  const element = target as { tagName?: unknown; isContentEditable?: unknown } | null;
  if (!element) return false;
  if (element.isContentEditable === true) return true;
  return typeof element.tagName === 'string' && TEXT_ENTRY_TAGS.has(element.tagName);
}

function leavesTextBox(event: KeyboardEvent): boolean {
  if ((event.target as { tagName?: unknown }).tagName !== 'INPUT') return false;
  return event.code === 'ArrowUp' || event.code === 'ArrowDown' || event.code === 'Escape';
}

/**
 * Merges keyboard, Gamepad API and on-screen touch input into one logical state.
 *
 * Lifecycle: construct once, call {@link attach} to start listening, call
 * {@link update} exactly once at the top of every frame, then read from it for
 * the rest of the frame. Edge queries (`justPressed`) are only valid between one
 * `update` and the next.
 *
 * Gameplay systems should depend on this class and never on DOM events.
 *
 * Touch play joins in through two doors, both of them *after* the device scan:
 *
 * - {@link pressVirtual} — an on-screen button firing a named action, which then
 *   behaves exactly like the key it stands in for.
 * - {@link setNavigationMove} — tap-to-move steering, which pushes the movement
 *   stick on the character's behalf. It defers to the hands: the moment a real
 *   key or stick is touched ({@link manualMoveActive}) the navigation input is
 *   ignored, so walking manually always wins.
 */
export class InputSystem {
  // Raw device state ------------------------------------------------------
  private readonly heldKeys = new Set<string>();
  /**
   * **Keys that went down since the last {@link update}, whether or not they
   * are still down** — so a press that starts and ends between two frames is
   * still a press (found while investigating #699/#700; see below).
   *
   * Held state alone is sampled once a frame, so a key tapped quickly enough
   * to go down *and* up inside one frame was never seen at all: no `down`, no
   * `justPressed`, nothing. At 60 fps that takes a 16 ms tap; at the 5-10 fps a
   * hitching tablet or a software renderer gives, it is an ordinary quick
   * press. Measured in a browser: keydown and keyup dispatched in one task
   * left the keychain view open (`viewOpen=true, riding=true`) on seeds 131 and
   * 208; held for 100 ms, Escape closed it every time.
   *
   * **What this did and did not cause.** It is *not* #699: that run's keys all
   * moved her with `riding=false`, so Escape had been handled — the tap failed
   * because a fixed screen spot landed on a tree, which a tap rightly selects
   * (fixed in `check:walking`'s `findOpenGround`). It is the *likely* cause of
   * #700 (the autosave refuses while she is riding, so a dropped Escape would
   * time out exactly that wait), but #700 has not been reproduced, so that is
   * unproven. The bug is real either way: `test/input/sub-frame-tap.test.ts`.
   */
  private readonly tappedKeys = new Set<string>();
  private gamepadIndex: number | null = null;
  /** `MouseEvent.button` values currently held — see {@link MOUSE_ACTION_BINDINGS}. */
  private readonly heldMouseButtons = new Set<number>();
  /** The {@link tappedKeys} rule, for mouse buttons. */
  private readonly clickedMouseButtons = new Set<number>();
  /** Scratch for {@link update}: held plus tapped. Reused, not reallocated per frame. */
  private readonly keysThisFrame = new Set<string>();
  /** See {@link claimKeys}. */
  private claimed: ReadonlySet<string> | null = null;
  /** Held as {@link claimed} changed: they mean nothing until let go. */
  private readonly stale = new Set<string>();
  /** Until something else is used, where there is no touch screen: a prompt says "E" from the start too. */
  private keyboardInUseValue = !isTouchDevice();
  /** Keys that went down since the frame before, by `KeyboardEvent.code` — {@link keyJustPressed}. */
  private readonly keysWentDown = new Set<string>();
  private readonly buttonsThisFrame = new Set<number>();
  /**
   * While true, a right-click's context menu is swallowed rather than shown.
   *
   * Off by default: mouse buttons are tracked (harmlessly, see
   * `actions.ts`'s `MOUSE_ACTION_BINDINGS` doc comment) everywhere in the
   * park, but suppressing the browser's own context menu everywhere would be
   * a surprising thing for this game to do outside the one ride that uses a
   * right-click at all. `RailRace` toggles this on boarding and off on
   * dismount.
   */
  private mouseCaptureActive = false;

  // Virtual state (on-screen buttons, tap-to-move) -------------------------
  private readonly virtualPresses = new Map<GameAction, number>();
  /** Actions an on-screen button is *holding* down — see {@link holdVirtual}. */
  private readonly virtualHolds = new Set<GameAction>();
  /** The {@link tappedKeys} rule, for on-screen buttons: held since the last {@link update}, let go of or not. */
  private readonly virtualTaps = new Set<GameAction>();
  private manualMoveActiveValue = false;
  /** See {@link anyPress}. */
  private anyPressValue = false;
  private wasPushing = false;
  private navigationSprintValue = false;
  private navigationHopAsked = false;
  private navigationHopValue = false;
  /** See {@link holdMovement}. */
  private movementHeld = false;

  // Merged logical state --------------------------------------------------
  private readonly down = new Set<GameAction>();
  private readonly pressed = new Set<GameAction>();
  private readonly released = new Set<GameAction>();
  private readonly downPrevious = new Set<GameAction>();

  /** How far the pad's button for an action is pulled, 0..1, where it is at all — see {@link value}. */
  private readonly padPull = new Map<GameAction, number>();
  private readonly holdZoom = new HoldZoom();

  /** The gamepad's own part of this frame; null with no pad. See {@link GamepadFrame}. */
  private readonly padHeld = new Set<GameAction>();
  private padFrameValue: GamepadFrame | null = null;

  private peekXValue = 0;
  private peekYValue = 0;
  private moveXValue = 0;
  private moveYValue = 0;
  private moveAmountValue = 0;
  private padWasHeld = false;
  private target: Window | null = null;
  private lastDeviceUsed: 'keyboard' | 'gamepad' = 'keyboard';

  private mouseInUseValue = false;
  /** A `pointerdown` since the last {@link update}, and whether this frame has it. */
  private pointerWentDown = false;
  private pointerPressed = false;
  private pressedWhileLooking = false;
  /** What a click landed on, until somebody uses it or it starts her looking round. */
  private lookFrom: EventTarget | null = null;
  private clickEnded = false;
  private readonly pointerAt = { x: 0, y: 0 };

  private attached = false;
  /**
   * The `pointerType` of the last `pointerdown` — see {@link isTouchCompatMouse}.
   * `null` until one is seen.
   */
  private lastPointerType: string | null = null;

  // ---------------------------------------------------------------- setup

  attach(target: Window = window): void {
    if (this.attached) return;
    this.attached = true;
    this.target = target;
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('blur', this.onBlur);
    target.addEventListener('gamepadconnected', this.onGamepadConnected as EventListener);
    target.addEventListener('gamepaddisconnected', this.onGamepadDisconnected as EventListener);
    target.addEventListener('mousedown', this.onMouseDown);
    target.addEventListener('mouseup', this.onMouseUp);
    target.addEventListener('contextmenu', this.onContextMenu);
    // Capture, so a handler that stops propagation cannot hide a pointer from
    // the compat-mouse guard; passive, because this only reads `pointerType`.
    target.addEventListener('pointerdown', this.onPointerDown, { capture: true, passive: true });
    target.addEventListener('pointermove', this.onPointerMove, { capture: true, passive: true });
    mouseLook.attach();
  }

  detach(target: Window = window): void {
    if (!this.attached) return;
    this.attached = false;
    target.removeEventListener('keydown', this.onKeyDown);
    target.removeEventListener('keyup', this.onKeyUp);
    target.removeEventListener('blur', this.onBlur);
    target.removeEventListener('gamepadconnected', this.onGamepadConnected as EventListener);
    target.removeEventListener('gamepaddisconnected', this.onGamepadDisconnected as EventListener);
    target.removeEventListener('mousedown', this.onMouseDown);
    target.removeEventListener('mouseup', this.onMouseUp);
    target.removeEventListener('contextmenu', this.onContextMenu);
    target.removeEventListener('pointerdown', this.onPointerDown, { capture: true });
    target.removeEventListener('pointermove', this.onPointerMove, { capture: true });
    mouseLook.detach();
  }

  /**
   * Whether a right-click should open the browser's context menu.
   *
   * `RailRace` calls this `true` the moment she boards (right mouse button is
   * the desktop duck control) and `false` again the moment she gets off. See
   * {@link mouseCaptureActive}'s own doc comment for why this is scoped
   * rather than a permanent, park-wide suppression.
   */
  setMouseCaptureActive(active: boolean): void {
    this.mouseCaptureActive = active;
    if (!active) {
      this.heldMouseButtons.clear();
      this.clickedMouseButtons.clear();
    }
  }

  // ----------------------------------------------------------- public API

  /**
   * Where a finger or the mouse went down since the last frame, in client
   * pixels; null if nowhere. For what is pressed by pointing at it on a ride.
   */
  get pointerPress(): { readonly x: number; readonly y: number } | null {
    return this.pointerPressed ? this.pointerAt : null;
  }

  /** {@link pointerPress} pressed something. While the mouse is looking, one that did not gives the pointer back; while it is not, one that did not starts it. */
  takePointerPress(): void {
    this.pointerPressed = false;
    this.lookFrom = null;
  }

  /** Which way to look about without walking: the right stick, or J, L, U and K. Right and up are positive. */
  get peekX(): number {
    return this.silenced ? 0 : this.peekXValue;
  }

  get peekY(): number {
    return this.silenced ? 0 : this.peekYValue;
  }

  /** Movement intent, x = strafe right, y = forward. Camera-relative mapping
   *  happens in the consumer (see PlayerController). */
  get moveX(): number {
    return this.moveXValue;
  }

  get moveY(): number {
    return this.moveYValue;
  }

  get moveAmount(): number {
    return this.moveAmountValue;
  }

  get gamepadConnected(): boolean {
    return this.gamepadIndex !== null;
  }

  /** The gamepad alone, this frame; null while none is connected. */
  get gamepadFrame(): GamepadFrame | null {
    return this.padFrameValue;
  }

  get lastDevice(): 'keyboard' | 'gamepad' {
    return this.lastDeviceUsed;
  }

  /**
   * True while a mouse is the last thing she used: the on-screen buttons a
   * mouse has no other way to press show then, and go again at the first key,
   * controller press or touch (`ui/ScreenControls.ts`).
   */
  get mouseInUse(): boolean {
    return this.mouseInUseValue;
  }

  /**
   * True when a real key or stick is asking for movement this frame.
   *
   * Tap-to-move watches this and gives way immediately: pressing W while the
   * character is walking to a tapped spot cancels the walk rather than fighting
   * it.
   */
  get manualMoveActive(): boolean {
    return this.manualMoveActiveValue;
  }

  /**
   * Fires an action from something that is not a key or a button — an on-screen
   * touch control, or a tap that arrived at what it was walking towards.
   *
   * The press is held for a couple of frames so that `justPressed` sees a clean
   * edge even if the finger was quicker than the frame.
   *
   * **Not `interact`** — that is the same exclusion {@link justPressed} makes,
   * and it closes the last back door onto issue #122. A synthesised interact
   * edge is *unaddressed*: it says "somebody use something", which is precisely
   * the bug. An action chip runs its zone's own `run()` closure now
   * (`world/interact.ts`), so it reaches one named thing and nothing else.
   */
  pressVirtual(action: InteractFreeAction): void {
    this.virtualPresses.set(action, VIRTUAL_PRESS_FRAMES);
  }

  /**
   * Holds an action down from an on-screen button, for as long as a thumb is on
   * it — {@link pressVirtual}'s twin for a control that is *held* rather than
   * tapped.
   *
   * `jump` needs this: the on-screen hop button doubles as the jet pack's fly
   * button (see `ui/ScreenControls.ts` and `Player.ts`'s "THE JET PACK"
   * comment), and `Player` tells a tap from a hold by reading `isDown` over
   * several frames — the same way a real key or gamepad button already
   * reports "held" for as long as it is physically down. `pressVirtual`'s
   * two-frame pulse could only ever produce an edge, never a state, so it
   * cannot stand in for a key here.
   *
   * The caller owns both ends. `ui/ScreenControls.ts` clears it on `pointerup`,
   * `pointercancel` *and* `pointerleave`, which is the same triple that already
   * clears the pressed styling — so a thumb sliding off the button stops the
   * climb exactly as it stops the glow.
   */
  holdVirtual(action: InteractFreeAction, held: boolean): void {
    if (held) {
      this.virtualHolds.add(action);
      this.virtualTaps.add(action);
    } else this.virtualHolds.delete(action);
  }

  /** Lets go of every on-screen hold. Called when the buttons are hidden. */
  clearVirtualHolds(): void {
    this.virtualHolds.clear();
    this.virtualTaps.clear();
  }

  /**
   * Pushes the movement stick on the character's behalf, in the same
   * camera-relative axes as {@link moveX} / {@link moveY}.
   *
   * Call it *after* {@link update} and before anything reads the movement, once
   * per frame — the navigator passes `(0, 0)` when it has nowhere to be. Real
   * input always wins: if {@link manualMoveActive} this call does nothing.
   */
  setNavigationMove(x: number, y: number): void {
    if (this.manualMoveActiveValue) return;
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    this.moveXValue = x;
    this.moveYValue = y;
    this.moveAmountValue = clamp(Math.hypot(x, y), 0, 1);
  }

  /**
   * Holds the `sprint` action on the tap-navigator's behalf, for a double-tap
   * "run there". Mirrors {@link setNavigationMove}: call it every frame with
   * the desired state, `false` once nothing needs it. It only ever adds to
   * `sprint`, never masks it, so a real Shift held at the same time still
   * works exactly as it always did.
   */
  setNavigationSprint(active: boolean): void {
    this.navigationSprintValue = active;
  }

  /**
   * One hop on the tap-navigator's behalf, on the next frame. Not a press of
   * `jump`: the open map walks her and takes that button to pick a place, so it
   * would hear her hop as a tap and she would never leave the ground.
   */
  hopForNavigation(): void {
    this.navigationHopAsked = true;
  }

  /** True for the frame of a {@link hopForNavigation}. */
  get navigationHop(): boolean {
    return this.navigationHopValue;
  }

  /**
   * **While `held`, the keys and the stick move nothing** — the game is
   * walking her somewhere and her hands must not fight it (the Skyride's walk
   * down its exit stairs, `TapNavigator.walkFor`). Tap-to-move's own push
   * ({@link setNavigationMove}) still moves her, and {@link manualMoveActive}
   * stays false, so nothing cancels the walk. Whoever holds lets go.
   */
  holdMovement(held: boolean): void {
    this.movementHeld = held;
  }

  /**
   * **A menu over the running park has had this frame's controls**, so nothing
   * after it hears them: she does not walk, hop or fly with the presses that
   * moved about the menu (`ui/PetMenu.ts`). For this frame only — call it every
   * frame the menu is up, once it has read what it wants. The interact edge is
   * left for `InteractRouter`, which gives it to the menu's own claim.
   */
  silence(): void {
    this.silenced = true;
    // Nor is a stick on that menu her hands on a walk the game is making for her.
    this.manualMoveActiveValue = false;
    this.moveXValue = 0;
    this.moveYValue = 0;
    this.moveAmountValue = 0;
    for (const action of this.pressed) {
      if (action !== 'interact' && action !== 'interactSecond' && action !== 'interactThird') this.pressed.delete(action);
    }
  }

  private silenced = false;
  /** Counts {@link update}s. */
  private frame = 0;

  /** True for every frame the action is held. */
  isDown(action: GameAction): boolean {
    // First, and even when silenced: it is the game's own run, not her hands'.
    if (action === 'sprint' && this.navigationSprintValue) return true;
    if (this.silenced) return false;
    return this.down.has(action);
  }

  /**
   * **How hard the action is pressed, 0..1.** A trigger keeps its travel, past a
   * small dead-zone; a key, a digital button or an on-screen button is 1. A
   * light pull has a value before it counts as {@link isDown}.
   */
  value(action: GameAction): number {
    if (this.silenced) return 0;
    return this.heldOffPad(action) ? 1 : (this.padPull.get(action) ?? 0);
  }

  /** Held by something with no travel: a key, a mouse button, an on-screen button. */
  private heldOffPad(action: GameAction): boolean {
    return this.down.has(action) && !this.padHeld.has(action);
  }

  /**
   * **How far to zoom this frame**, from `zoomIn` and `zoomOut` on any device:
   * a natural-log amount, so whoever has the controls multiplies its zoom by
   * `Math.exp` of it. The one owner of the speed ({@link HoldZoom}), so the
   * park and the map zoom alike. `dt` is real seconds. Ask once a frame.
   */
  zoomStep(dt: number): number {
    const rate = this.silenced ? 0 : this.rateOf('zoomIn') - this.rateOf('zoomOut');
    return this.holdZoom.step(rate, this.frame, dt);
  }

  private rateOf(action: 'zoomIn' | 'zoomOut'): number {
    return zoomRate(this.padPull.get(action) ?? 0, this.heldOffPad(action));
  }

  /**
   * True only on the frame the action went down.
   *
   * **`interact` is deliberately not askable here** — see
   * {@link takeInteractPress}. The exclusion is the whole of issue #122's fix:
   * it is what makes "a handler acts on something other than the chip a child
   * is looking at" a compile error rather than a thing to remember.
   */
  justPressed(action: InteractFreeAction): boolean {
    return this.pressed.has(action);
  }

  /**
   * **Anything at all was pressed this frame**: a key going down, bound or
   * not, a button on the pad or the screen, or the stick or d-pad pushed from
   * rest. For "any press skips it". A finger or the mouse is {@link pointerPress}.
   */
  get anyPress(): boolean {
    return this.anyPressValue;
  }

  /** {@link anyPress} and {@link pointerPress} were for something: nobody further on sees them. */
  takeAnyPress(): void {
    this.anyPressValue = false;
    this.takePointerPress();
  }

  /**
   * **This frame's presses and pushes mean nothing further**: nobody
   * downstream sees them, `InteractRouter` included. For a moment that has her and reads
   * {@link anyPress} itself; called straight after {@link update}.
   */
  swallow(): void {
    this.silence();
    this.pressed.clear();
    this.keysWentDown.clear();
    this.manualMoveActiveValue = false;
  }

  /**
   * Which of the other chips was pressed for: 1 the second (F, pad X), 2 the
   * third (R), 0 neither. Taken once — {@link takeInteractPress}'s twin, and
   * excluded from {@link justPressed} for the same reason: which chip it means
   * is only known to `world/Selection.ts`.
   */
  takeOtherChipPress(): 0 | 1 | 2 {
    const second = this.pressed.delete('interactSecond');
    const third = this.pressed.delete('interactThird');
    return second ? 1 : third ? 2 : 0;
  }

  /**
   * The interact edge, taken once.
   *
   * Every other action may be read by anyone, any number of times, because
   * every other action means the same thing wherever you are standing: `jump`
   * hops, `menu` opens the menu. `interact` does not — it means *"use the thing
   * I am looking at"*, and only `world/Selection.ts` knows what that is.
   *
   * So this is the one door, and `world/InteractRouter.ts` is the one caller.
   * Reading it **consumes** it: a second caller in the same frame gets `false`.
   * That is belt and braces on top of {@link justPressed}'s type excluding
   * `interact` — the type stops the code being written, this stops it working
   * if it ever is.
   *
   * The bug that earned all this (family QA, 28 July 2026): the chip over the
   * platform said "Get on", and E picked a flower. Twelve systems each read
   * this edge and each decided for itself, from its own radius, whether the
   * press was meant for it.
   */
  takeInteractPress(): boolean {
    if (!this.pressed.has('interact')) return false;
    this.pressed.delete('interact');
    return true;
  }

  /**
   * **A key by its own name, on the frame it went down** — for the few places
   * a key means something only there and is no game action anywhere else: the
   * hotel telly's channel keys, 1, 2 and 3 (`SuiteTv`). `code` is a
   * `KeyboardEvent.code` (`'Digit1'`). Unbound keys still arrive here, since
   * every key down is recorded; they simply do nothing in the park.
   */
  keyJustPressed(code: string): boolean {
    return this.keysWentDown.has(code);
  }

  /**
   * **These keys mean something else for now**: they walk nobody, move no
   * choice and are no action, and only {@link keyJustPressed} hears them. Asked
   * every frame ({@link Screens.claimKeys}); null gives them back. One that is
   * held as that changes, either way, does nothing until it is let go.
   */
  claimKeys(codes: ReadonlySet<string> | null): void {
    if (codes === this.claimed) return;
    for (const code of this.heldKeys) if (codes?.has(code) !== this.claimed?.has(code)) this.stale.add(code);
    this.claimed = codes;
  }

  /** Her last press was of a key: not a finger, a mouse or a pad. */
  get keyboardInUse(): boolean {
    return this.keyboardInUseValue && this.lastDeviceUsed === 'keyboard';
  }

  /** True only on the frame the action came back up. */
  justReleased(action: InteractFreeAction): boolean {
    return this.released.has(action);
  }

  snapshot(): InputSnapshot {
    return {
      moveX: this.moveXValue,
      moveY: this.moveYValue,
      moveAmount: this.moveAmountValue,
      gamepadConnected: this.gamepadConnected,
      lastDevice: this.lastDeviceUsed,
    };
  }

  /**
   * Recomputes the merged state. Call once per frame, before anything reads it.
   */
  update(): void {
    this.silenced = false;
    this.navigationHopValue = this.navigationHopAsked;
    this.navigationHopAsked = false;
    this.frame += 1;
    this.padPull.clear();
    this.downPrevious.clear();
    for (const action of this.down) this.downPrevious.add(action);
    this.down.clear();

    let moveX = 0;
    let moveY = 0;
    this.peekXValue = 0;
    this.peekYValue = 0;

    // --- keyboard -------------------------------------------------------
    // Held keys, plus any tapped since the last frame and already released —
    // see {@link tappedKeys}. A tap counts as down for exactly this one frame.
    this.keysThisFrame.clear();
    this.keysWentDown.clear();
    for (const code of this.heldKeys) this.keysThisFrame.add(code);
    for (const code of this.tappedKeys) {
      this.keysThisFrame.add(code);
      this.keysWentDown.add(code);
    }
    this.tappedKeys.clear();
    mouseLook.beginFrame();
    // She clicked while looking round, and it was nobody's: she wants the
    // pointer.
    if (this.pointerPressed && this.pressedWhileLooking) mouseLook.release();
    // A whole click that everybody has had a frame to use, and nobody did.
    if (this.lookFrom && this.clickEnded && !this.pointerWentDown) {
      mouseLook.begin(this.lookFrom);
      this.lookFrom = null;
    }
    this.pointerPressed = this.pointerWentDown;
    this.pointerWentDown = false;
    for (const code of this.stale) if (!this.heldKeys.has(code)) this.stale.delete(code);
    for (const code of this.keysThisFrame) {
      if (this.claimed?.has(code) || this.stale.has(code)) continue;
      const axis = KEYBOARD_MOVE_BINDINGS[code];
      if (axis) {
        moveX += axis[0];
        moveY += axis[1];
      }
      const peek = KEYBOARD_PEEK_BINDINGS[code];
      if (peek) {
        this.peekXValue += peek[0];
        this.peekYValue += peek[1];
      }
      const action = KEYBOARD_ACTION_BINDINGS[code];
      if (action) this.down.add(action);
    }

    // Normalise so diagonal keyboard walking isn't 1.41x faster.
    const keyboardLength = Math.hypot(moveX, moveY);
    if (keyboardLength > 1) {
      moveX /= keyboardLength;
      moveY /= keyboardLength;
    }
    const keyboardActive = keyboardLength > 0;

    // --- gamepad --------------------------------------------------------
    const pad = this.readGamepad();
    let padX = 0;
    let padY = 0;
    this.padHeld.clear();
    if (pad) {
      const rawX = pad.axes[0] ?? 0;
      // Browsers report "stick up" as -1 on the Y axis; flip it to "forward".
      const rawY = -(pad.axes[1] ?? 0);
      [padX, padY] = applyRadialDeadzone(rawX, rawY, GAMEPAD_DEADZONE);

      const [rightX, rightY] = applyRadialDeadzone(pad.axes[2] ?? 0, -(pad.axes[3] ?? 0), GAMEPAD_DEADZONE);
      this.peekXValue += rightX;
      this.peekYValue += rightY;
      if (rightX !== 0 || rightY !== 0) {
        this.lastDeviceUsed = 'gamepad';
        this.mouseInUseValue = false;
      }

      for (const { index, action } of PAD_BUTTONS) {
        const pull = buttonPull(pad, index);
        if (pull > 0) this.padPull.set(action, pull);
        if (isButtonPressed(pad, index)) {
          this.down.add(action);
          this.padHeld.add(action);
        }
      }
      for (const { index, axis } of PAD_DPAD) {
        if (isButtonPressed(pad, index)) {
          padX += axis[0];
          padY += axis[1];
        }
      }
      const padLength = Math.hypot(padX, padY);
      if (padLength > 1) {
        padX /= padLength;
        padY /= padLength;
      }
    }
    const padActive = Math.hypot(padX, padY) > 0;
    this.padFrameValue = pad ? { x: padX, y: padY, held: this.padHeld } : null;

    // --- mouse buttons ----------------------------------------------------
    // Same shape as the gamepad loop above: a held button's bound action goes
    // into `this.down` for the frame. Tracked whether or not `mouseCaptureActive`
    // is on — see that flag's own doc comment for why only the context-menu
    // suppression, not the tracking itself, is scoped to the ride.
    this.buttonsThisFrame.clear();
    for (const button of this.heldMouseButtons) this.buttonsThisFrame.add(button);
    for (const button of this.clickedMouseButtons) this.buttonsThisFrame.add(button);
    this.clickedMouseButtons.clear();
    for (const button of this.buttonsThisFrame) {
      const action = MOUSE_ACTION_BINDINGS[button];
      if (action) this.down.add(action);
    }

    // --- on-screen buttons ----------------------------------------------
    // Merged in with the devices so that a thumb on the hop button is
    // indistinguishable, downstream, from a thumb on the space bar.
    for (const [action, framesLeft] of this.virtualPresses) {
      this.down.add(action);
      if (framesLeft <= 1) this.virtualPresses.delete(action);
      else this.virtualPresses.set(action, framesLeft - 1);
    }
    // Held buttons never expire on their own — the button that set one clears
    // it. See `holdVirtual`.
    for (const action of this.virtualHolds) this.down.add(action);
    // Nor is a tap that came and went between two frames lost: "jump out!" in
    // the balloon did nothing for a quick finger on a slow frame (Jim, 26 Dec 2026).
    for (const action of this.virtualTaps) this.down.add(action);
    this.virtualTaps.clear();

    const pushing = Math.hypot(moveX, moveY) > 0 || Math.hypot(padX, padY) > 0;
    const pushed = pushing && !this.wasPushing;
    this.wasPushing = pushing;

    // A walk the game is making for her: her hands move nothing (`holdMovement`).
    if (this.movementHeld) {
      moveX = 0;
      moveY = 0;
      padX = 0;
      padY = 0;
    }

    // --- merge ----------------------------------------------------------
    // Whichever device is being pushed hardest wins, so a resting stick never
    // fights the keyboard and vice versa.
    if (padActive && Math.hypot(padX, padY) >= Math.hypot(moveX, moveY)) {
      this.moveXValue = padX;
      this.moveYValue = padY;
      this.lastDeviceUsed = 'gamepad';
      this.mouseInUseValue = this.keyboardInUseValue = false;
    } else {
      this.moveXValue = moveX;
      this.moveYValue = moveY;
      if (keyboardActive) this.lastDeviceUsed = 'keyboard';
    }
    // A pad button held is a pad in use too, not only its stick: the on-screen
    // key hints (`ui/useKey.ts`) show Y rather than E from the first press.
    if (this.padHeld.size > 0) {
      this.lastDeviceUsed = 'gamepad';
      this.mouseInUseValue = this.keyboardInUseValue = false;
      if (!this.padWasHeld) this.target?.dispatchEvent(new Event(PAD_PRESS));
    }
    this.padWasHeld = this.padHeld.size > 0;
    this.moveAmountValue = clamp(Math.hypot(this.moveXValue, this.moveYValue), 0, 1);
    // Recorded before tap-to-move gets a look in, so it means "hands on the
    // controls", not "the character is moving".
    this.manualMoveActiveValue = !this.movementHeld && (keyboardActive || padActive);

    // --- edges ----------------------------------------------------------
    this.pressed.clear();
    this.released.clear();
    for (const action of GAME_ACTIONS) {
      const isDown = this.down.has(action);
      const wasDown = this.downPrevious.has(action);
      if (isDown && !wasDown) this.pressed.add(action);
      else if (!isDown && wasDown) this.released.add(action);
    }
    this.anyPressValue = pushed || this.pressed.size > 0 || this.keysWentDown.size > 0;
  }

  // ------------------------------------------------------------- internal

  private readGamepad(): Gamepad | null {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    // Prefer the pad we already latched onto, otherwise adopt the first live one.
    if (this.gamepadIndex !== null) {
      const existing = pads[this.gamepadIndex];
      if (existing && existing.connected) return existing;
      this.gamepadIndex = null;
    }
    for (const pad of pads) {
      if (pad && pad.connected) {
        this.gamepadIndex = pad.index;
        return pad;
      }
    }
    return null;
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) return;
    if (event.code === 'Escape' && mouseLook.tookEscape(event.timeStamp)) return;
    // She is typing, not playing — see {@link isTextEntryTarget}. Bail before
    // both the `preventDefault` (which would eat the character) and the
    // `heldKeys.add` (which would walk her off while she types).
    // Up, down and Escape spell nothing in a one-line box: they leave it.
    if (isTextEntryTarget(event.target) && !leavesTextBox(event)) return;
    // The browser's own shortcuts are the browser's: Cmd+M is not the map.
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (KEYBOARD_MOVE_BINDINGS[event.code] || KEYBOARD_ACTION_BINDINGS[event.code]) {
      // Stop the page scrolling / F3 opening browser search while playing.
      event.preventDefault();
    }
    // Down again before a frame saw it come up.
    if (!this.heldKeys.has(event.code)) this.stale.delete(event.code);
    this.keyboardInUseValue = true;
    this.heldKeys.add(event.code);
    this.tappedKeys.add(event.code);
    this.lastDeviceUsed = 'keyboard';
    this.mouseInUseValue = false;
  };

  /**
   * Deliberately **not** guarded by {@link isTextEntryTarget}, unlike
   * {@link onKeyDown}: this only ever *releases* a key, which is always safe.
   * Guarding it would strand a key that was held while walking and then
   * released after a text field took focus — she would keep running forever.
   */
  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.heldKeys.delete(event.code);
  };

  /** Losing focus mid-stride would otherwise leave the player walking forever. */
  private readonly onBlur = (): void => {
    this.heldKeys.clear();
    // A tap still pending when focus went is dropped with the rest: nothing
    // pressed before a window switch should fire after it.
    this.tappedKeys.clear();
    this.clickedMouseButtons.clear();
    // And an on-screen hold would otherwise leave her climbing forever: a
    // window that loses focus mid-press never delivers the `pointerup`.
    this.virtualHolds.clear();
    // Same failure mode as a held key: a window switch mid-click never
    // delivers the `mouseup`, which would otherwise leave duck stuck on.
    this.heldMouseButtons.clear();
  };

  /**
   * **A finger is not a mouse.** After a touch (or pen) tap, the browser fires
   * compatibility `mousedown`/`mouseup` for it, both in one task, unless the
   * `pointerdown` was `preventDefault`ed. Before {@link clickedMouseButtons}
   * those were invisible here, because they started and ended inside one frame;
   * now they would count, and every tap-to-move on a tablet would press
   * button 0 — today a one-frame `boost` nobody outside the rail race reads,
   * tomorrow a phantom press of whatever a mouse button is bound to.
   *
   * So a `mousedown` counts only if the `pointerdown` that preceded it said
   * `pointerType === 'mouse'`. Every browser that fires compat mouse events
   * fires `pointerdown` first, carrying what really made the press. **No time
   * window**: an earlier version ignored mouse presses within a second of any
   * touch, and on a touchscreen laptop that swallowed a real right-button hold
   * — the whole duck, not one click. Asking the event what it is has no such
   * edge.
   *
   * `null` (no `pointerdown` ever seen — a runtime without Pointer Events) is
   * taken as a mouse, which is exactly how this behaved before the guard.
   */
  private isTouchCompatMouse(): boolean {
    return this.lastPointerType !== null && this.lastPointerType !== 'mouse';
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.lastPointerType = event.pointerType;
    this.keyboardInUseValue = false;
    this.mouseInUseValue = event.pointerType === 'mouse';
    this.pointerWentDown = true;
    // With the pointer away, a click is on the middle of what she sees.
    this.pressedWhileLooking = mouseLook.looking;
    this.pointerAt.x = mouseLook.looking ? window.innerWidth / 2 : event.clientX;
    this.pointerAt.y = mouseLook.looking ? window.innerHeight / 2 : event.clientY;
    this.lookFrom = event.pointerType === 'mouse' && event.button === 0 && !mouseLook.looking ? event.target : null;
    this.clickEnded = false;
  };

  /** A real move of a mouse; browsers also send one with no movement when the page changes under a still pointer. */
  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && Math.abs(event.movementX) + Math.abs(event.movementY) > 1) {
      this.mouseInUseValue = true;
    }
  };

  private readonly onMouseDown = (event: MouseEvent): void => {
    // An echo of a touch is not input at all: it presses nothing and, just as
    // deliberately, leaves `lastDeviceUsed` alone — a finger is not evidence
    // that she has picked up the keyboard-and-mouse.
    if (this.isTouchCompatMouse()) return;
    this.heldMouseButtons.add(event.button);
    this.clickedMouseButtons.add(event.button);
    // A real mouse is reported as `'keyboard'`: the device union has no mouse,
    // and keyboard-and-mouse is one desk, so the prompts it drives are right.
    this.lastDeviceUsed = 'keyboard';
  };

  private readonly onMouseUp = (event: MouseEvent): void => {
    this.heldMouseButtons.delete(event.button);
    if (event.button === 0) this.clickEnded = true;
  };

  private readonly onContextMenu = (event: Event): void => {
    if (this.mouseCaptureActive) event.preventDefault();
  };

  private readonly onGamepadConnected = (event: GamepadEvent): void => {
    this.gamepadIndex = event.gamepad.index;
    this.lastDeviceUsed = 'gamepad';
  };

  private readonly onGamepadDisconnected = (event: GamepadEvent): void => {
    if (this.gamepadIndex === event.gamepad.index) this.gamepadIndex = null;
  };
}

function isButtonPressed(pad: Gamepad, index: number): boolean {
  const button = pad.buttons[index];
  if (!button) return false;
  return button.pressed || button.value > GAMEPAD_BUTTON_THRESHOLD;
}

/** How far a button is pulled, 0..1: past the dead-zone for one that says, all the way for one that only clicks. */
function buttonPull(pad: Gamepad, index: number): number {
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
