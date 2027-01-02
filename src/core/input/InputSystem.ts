import { isTouchDevice } from '../device';
import { clamp } from '../mathUtils';
import { type GameAction, type InteractFreeAction } from './actions';
import { actionBit, blankFrame, clearFrame, type ControlFrame, type ControlSource } from './ControlFrame';
import type { GamepadWatcher } from './devices/GamepadHub';
import { InputDevices } from './devices/InputDevices';
import type { KeyboardWatcher } from './devices/KeyboardDevice';
import type { MouseButtons, MouseWatcher } from './devices/MouseButtons';
import { HoldZoom, zoomRate } from './HoldZoom';
import { MOUSE_BUTTONS, STANDARD_PAD, WHOLE_KEYBOARD, type BindingLayout } from './layouts';
import type { ControlGate, GamepadFrame, MouseCapture, NavigationAssist, PlayerControls, VirtualButtons } from './PlayerControls';
import { GamepadSource } from './sources/GamepadSource';
import { KeyboardSource } from './sources/KeyboardSource';
import { MouseSource } from './sources/MouseSource';
import { ScreenSource } from './sources/ScreenSource';

export { applyRadialDeadzone } from './devices/GamepadHub';
export { isTextEntryTarget } from './devices/KeyboardDevice';
export type { GamepadFrame } from './PlayerControls';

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
 * Sent on `window` when a controller button goes down, which the browser never
 * says itself: for what waits on a first touch (the sound, an update).
 */
export const PAD_PRESS = 'lgp-pad-press';

/**
 * **Which of the machine's controls are this player's.** Leave it all out and
 * she has everything, on hardware of her own: one player, as ever.
 */
export interface InputSystemOptions {
  /** The hardware to read, shared with the other players' controls. A set of her own when absent. */
  readonly devices?: InputDevices;
  /** `false`: the keyboard is not hers. A layout: those keys are. Absent or `true`: the whole keyboard. */
  readonly keyboard?: boolean | BindingLayout;
  /** `false`: the mouse is not hers, its buttons and where it presses. */
  readonly mouse?: boolean;
  /**
   * Which controller is hers: the browser's index for it, `'first'` for
   * whichever one there is (the last plugged in, as one player has always
   * had), or `false` for none. Absent is `'first'`.
   */
  readonly gamepad?: number | 'first' | 'any' | false;
  /** More ways of asking, after the hardware: a player on another machine (`RemoteSource`), a check's script (`ScriptedSource`). */
  readonly sources?: readonly ControlSource[];
}

const INTERACT_BITS = /* @__PURE__ */ (() => actionBit('interact') | actionBit('interactSecond') | actionBit('interactThird'))();
const INTERACT = /* @__PURE__ */ (() => actionBit('interact'))();
const INTERACT_SECOND = /* @__PURE__ */ (() => actionBit('interactSecond'))();
const INTERACT_THIRD = /* @__PURE__ */ (() => actionBit('interactThird'))();
const SPRINT = /* @__PURE__ */ (() => actionBit('sprint'))();
const ZOOM_IN = /* @__PURE__ */ (() => actionBit('zoomIn'))();
const ZOOM_OUT = /* @__PURE__ */ (() => actionBit('zoomOut'))();

/**
 * **One player's controls**: her sources joined into one logical state.
 *
 * A source is one way of asking (`ControlSource`): her keyboard, her
 * controller, the mouse's buttons, the buttons on her screen, and whatever
 * else she is given. Each writes a plain `ControlFrame` a frame; this joins
 * them, keeps the edges between one frame and the next, and is what the game
 * reads (`PlayerControls`). The hardware itself is read by `InputDevices`,
 * which two players share.
 *
 * `new InputSystem()` is one player with everything: the whole keyboard, the
 * mouse, the first controller and the screen. A second player is
 * `new InputSystem({ devices, keyboard: false, mouse: false, gamepad: 1 })` on
 * the first one's {@link devices}.
 *
 * Lifecycle: construct once, call {@link attach} to start listening, call
 * {@link update} exactly once at the top of every frame, then read from it for
 * the rest of the frame. Edge queries (`justPressed`) are only valid between one
 * `update` and the next.
 *
 * Gameplay systems should depend on `PlayerControls` and never on DOM events.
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
export class InputSystem implements PlayerControls, ControlGate, NavigationAssist, VirtualButtons, MouseCapture {
  /** The hardware she reads. Hand it to another player's controls to share it. */
  readonly devices: InputDevices;

  // Her sources, and the frame each writes ---------------------------------
  private keys: KeyboardSource | null;
  private readonly pad: GamepadSource | null;
  /** The mouse, if it is hers: its buttons are a source, and its press is asked of it directly. */
  private readonly pointer: MouseButtons | null;
  private readonly screen = new ScreenSource();
  /** In the order they are joined: a later one pushing as hard takes the walking from an earlier. */
  private sources: readonly ControlSource[];
  private frames: readonly ControlFrame[];
  private keysFrame: ControlFrame | null;
  private readonly padFrame: ControlFrame | null;

  // The walk the game is making for her -------------------------------------
  private manualMoveActiveValue = false;
  /** See {@link anyPress}. */
  private anyPressValue = false;
  private wasPushing = false;
  private navigationSprintValue = false;
  private navigationHopAsked = false;
  private navigationHopValue = false;
  /** See {@link holdMovement}. */
  private movementHeld = false;

  // Joined logical state, a bit an action ------------------------------------
  private down = 0;
  private pressed = 0;
  private released = 0;
  /** Held by a button with travel — see {@link value}. */
  private pulled = 0;
  private zoomInPull = 0;
  private zoomOutPull = 0;
  private readonly holdZoom = new HoldZoom();

  private peekXValue = 0;
  private peekYValue = 0;
  private moveXValue = 0;
  private moveYValue = 0;
  private moveAmountValue = 0;
  private padWasHeld = false;
  private target: Window | null = null;
  private attached = false;

  // Which of her own devices she is using -------------------------------------
  private lastDeviceUsed: 'keyboard' | 'gamepad';
  /** Until something else is used, where there is no touch screen: a prompt says "E" from the start too. */
  private keyboardInUseValue: boolean;
  private mouseInUseValue = false;

  private silenced = false;
  /** {@link swallow} was called this frame: {@link keyJustPressed} hears nothing more. */
  private keysSwallowed = false;
  /** Counts {@link update}s. */
  private frame = 0;

  constructor(options: InputSystemOptions = {}) {
    this.devices = options.devices ?? new InputDevices();
    const keyboard = options.keyboard ?? true;
    const gamepad = options.gamepad ?? 'first';
    this.keys = keyboard === false ? null : new KeyboardSource(this.devices.keyboard, keyboard === true ? WHOLE_KEYBOARD : keyboard);
    this.pad = gamepad === false ? null : new GamepadSource(this.devices.gamepads, gamepad, STANDARD_PAD);
    this.pointer = (options.mouse ?? true) ? this.devices.mouse : null;

    const sources: ControlSource[] = [];
    if (this.keys) sources.push(this.keys);
    if (this.pad) sources.push(this.pad);
    if (this.pointer) sources.push(new MouseSource(this.pointer, MOUSE_BUTTONS));
    sources.push(this.screen);
    if (options.sources) sources.push(...options.sources);
    this.sources = sources;
    this.frames = sources.map(() => blankFrame());
    this.keysFrame = this.keys ? this.frames[sources.indexOf(this.keys)]! : null;
    this.padFrame = this.pad ? this.frames[sources.indexOf(this.pad)]! : null;

    this.keyboardInUseValue = this.keys !== null && !isTouchDevice();
    // A player with only a controller is shown its buttons from the start.
    this.lastDeviceUsed = this.pad && !this.keys && !this.pointer ? 'gamepad' : 'keyboard';
  }

  // ---------------------------------------------------------------- setup

  attach(target: Window = window): void {
    if (this.attached) return;
    this.attached = true;
    this.target = target;
    this.keys?.device.bind(this.keys.layout);
    this.keys?.device.watch(this.use);
    this.pad?.hub.watch(this.use);
    this.pointer?.watch(this.use);
    target.addEventListener('blur', this.onBlur);
    this.devices.attach(target);
  }

  /**
   * **The whole keyboard is hers from now on, or no longer.** Two players
   * only: a child whose controller has gone for good is given the keyboard
   * from the pause card, and the child who had it beside a mouse or a
   * controller of her own gives it up (`game/session/otherDevice.ts`).
   * Nothing, where it already is as asked.
   */
  setKeyboard(hers: boolean): void {
    if (hers === (this.keys !== null)) return;
    if (this.keys) {
      if (this.attached) {
        this.keys.device.unbind(this.keys.layout);
        this.keys.device.unwatch(this.use);
      }
      const at = this.sources.indexOf(this.keys);
      this.sources = this.sources.filter((_, i) => i !== at);
      this.frames = this.frames.filter((_, i) => i !== at);
      this.keys = this.keysFrame = null;
      this.keyboardInUseValue = false;
      if (this.pad) this.lastDeviceUsed = 'gamepad';
      return;
    }
    this.keys = new KeyboardSource(this.devices.keyboard, WHOLE_KEYBOARD);
    this.keysFrame = blankFrame();
    this.sources = [this.keys, ...this.sources];
    this.frames = [this.keysFrame, ...this.frames];
    if (this.attached) {
      this.keys.device.bind(this.keys.layout);
      this.keys.device.watch(this.use);
    }
    this.keyboardInUseValue = true;
    this.lastDeviceUsed = 'keyboard';
  }

  /** Stops listening, on the window {@link attach} was given. */
  detach(target: Window | null = this.target): void {
    if (!this.attached) return;
    this.attached = false;
    this.keys?.device.unbind(this.keys.layout);
    this.keys?.device.unwatch(this.use);
    this.pad?.hub.unwatch(this.use);
    this.pointer?.unwatch(this.use);
    (this.target ?? target)?.removeEventListener('blur', this.onBlur);
    this.devices.detach();
  }

  /**
   * Whether a right-click should open the browser's context menu.
   *
   * `RailRace` calls this `true` the moment she boards (right mouse button is
   * the desktop duck control) and `false` again the moment she gets off. See
   * `MouseButtons.captureActive` for why this is scoped rather than a
   * permanent, park-wide suppression. Nothing, for a player without the mouse.
   */
  setMouseCaptureActive(active: boolean): void {
    this.pointer?.setCaptureActive(active);
  }

  // ----------------------------------------------------------- public API

  /**
   * Where a finger or the mouse went down since the last frame, in client
   * pixels; null if nowhere. For what is pressed by pointing at it on a ride.
   */
  get pointerPress(): { readonly x: number; readonly y: number } | null {
    return this.pointer ? this.pointer.press : null;
  }

  /** {@link pointerPress} pressed something. While the mouse is looking, one that did not gives the pointer back; while it is not, one that did not starts it. */
  takePointerPress(): void {
    this.pointer?.takePress();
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
    return this.pad !== null && this.pad.connected;
  }

  /** Which controller is hers: the browser's index for it, `'first'` for whichever there is, or null for none. */
  get padSeat(): number | 'first' | null {
    if (!this.pad) return null;
    // Every controller at once is nobody's seat to watch: the machine's own, as `'first'` is.
    return this.pad.which === 'any' ? 'first' : this.pad.which;
  }

  /** Hers is the controller at `index` from now on (`GamepadSource.rebind`). Nothing, for a player with none. */
  givePad(index: number): void {
    this.pad?.rebind(index);
  }

  /** The gamepad alone, this frame; null while none is connected. */
  get gamepadFrame(): GamepadFrame | null {
    return this.pad ? this.pad.alone : null;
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
    this.screen.press(action);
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
    this.screen.hold(action, held);
  }

  /** Lets go of every on-screen hold. Called when the buttons are hidden. */
  clearVirtualHolds(): void {
    this.screen.clear();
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
    this.pressed &= INTERACT_BITS;
  }

  /** True for every frame the action is held. */
  isDown(action: GameAction): boolean {
    const bit = actionBit(action);
    // First, and even when silenced: it is the game's own run, not her hands'.
    if (bit === SPRINT && this.navigationSprintValue) return true;
    if (this.silenced) return false;
    return (this.down & bit) !== 0;
  }

  /**
   * **How hard the action is pressed, 0..1.** A trigger keeps its travel, past a
   * small dead-zone; a key, a digital button or an on-screen button is 1. A
   * light pull has a value before it counts as {@link isDown}.
   */
  value(action: GameAction): number {
    if (this.silenced) return 0;
    const bit = actionBit(action);
    if (this.heldOffPad(bit)) return 1;
    if (bit === ZOOM_IN) return this.zoomInPull;
    if (bit === ZOOM_OUT) return this.zoomOutPull;
    // Her own controller says how far each of its buttons is pulled. A frame
    // from anywhere else carries that for the zoom alone, and for the rest
    // only that a button with travel holds it: all the way.
    const own = this.pad ? this.pad.pullOf(action) : 0;
    if (own > 0 || (this.padFrame !== null && (this.padFrame.held & bit) !== 0)) return own;
    return (this.down & bit) !== 0 ? 1 : 0;
  }

  /** Held by something with no travel: a key, a mouse button, an on-screen button. */
  private heldOffPad(bit: number): boolean {
    return (this.down & bit & ~this.pulled) !== 0;
  }

  /**
   * **How far to zoom this frame**, from `zoomIn` and `zoomOut` on any device:
   * a natural-log amount, so whoever has the controls multiplies its zoom by
   * `Math.exp` of it. The one owner of the speed ({@link HoldZoom}), so the
   * park and the map zoom alike. `dt` is real seconds. Ask once a frame.
   */
  zoomStep(dt: number): number {
    const rate = this.silenced
      ? 0
      : zoomRate(this.zoomInPull, this.heldOffPad(ZOOM_IN)) - zoomRate(this.zoomOutPull, this.heldOffPad(ZOOM_OUT));
    return this.holdZoom.step(rate, this.frame, dt);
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
    return (this.pressed & actionBit(action)) !== 0;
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

  /** This frame's press of `action` was for something: nobody further on hears it. The other presses stand. */
  takePress(action: InteractFreeAction): void {
    this.pressed &= ~actionBit(action);
  }

  /**
   * **This frame's presses and pushes mean nothing further**: nobody
   * downstream sees them, `InteractRouter` included. For a moment that has her and reads
   * {@link anyPress} itself; called straight after {@link update}.
   */
  swallow(): void {
    this.silence();
    this.pressed = 0;
    this.keysSwallowed = true;
    this.manualMoveActiveValue = false;
  }

  /**
   * Which of the other chips was pressed for: 1 the second (F, pad X), 2 the
   * third (R), 0 neither. Taken once — {@link takeInteractPress}'s twin, and
   * excluded from {@link justPressed} for the same reason: which chip it means
   * is only known to `world/Selection.ts`.
   */
  takeOtherChipPress(): 0 | 1 | 2 {
    const second = (this.pressed & INTERACT_SECOND) !== 0;
    const third = (this.pressed & INTERACT_THIRD) !== 0;
    this.pressed &= ~(INTERACT_SECOND | INTERACT_THIRD);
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
    if ((this.pressed & INTERACT) === 0) return false;
    this.pressed &= ~INTERACT;
    return true;
  }

  /**
   * **A key by its own name, on the frame it went down** — for the few places
   * a key means something only there and is no game action anywhere else: the
   * hotel telly's channel keys, 1, 2 and 3 (`SuiteTv`). `code` is a
   * `KeyboardEvent.code` (`'Digit1'`). Unbound keys still arrive here, since
   * every key down is recorded; they simply do nothing in the park. Never
   * true for a player who does not have the keyboard.
   */
  keyJustPressed(code: string): boolean {
    return this.keys !== null && !this.keysSwallowed && this.keys.device.wentDown.has(code);
  }

  /**
   * **These keys mean something else for now**: they walk nobody, move no
   * choice and are no action, and only {@link keyJustPressed} hears them. Asked
   * every frame ({@link Screens.claimKeys}); null gives them back. One that is
   * held as that changes, either way, does nothing until it is let go. Nothing,
   * for a player who does not have the keyboard: they are not hers to claim.
   */
  claimKeys(codes: ReadonlySet<string> | null): void {
    this.keys?.device.claim(codes);
  }

  /** Her last press was of a key: not a finger, a mouse or a pad. */
  get keyboardInUse(): boolean {
    return this.keyboardInUseValue && this.lastDeviceUsed === 'keyboard';
  }

  /** True only on the frame the action came back up. */
  justReleased(action: InteractFreeAction): boolean {
    return (this.released & actionBit(action)) !== 0;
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
   * Recomputes the joined state. Call once per frame, before anything reads it.
   */
  update(): void {
    this.devices.beginFrame(this);
    this.silenced = false;
    this.keysSwallowed = false;
    this.navigationHopValue = this.navigationHopAsked;
    this.navigationHopAsked = false;
    this.frame += 1;
    const downPrevious = this.down;

    // --- her sources, and what they add up to ---------------------------
    // Whichever is being pushed hardest walks her, so a resting stick never
    // fights the keyboard and vice versa; a later source pushing as hard as
    // an earlier one takes it. A walk the game is making for her
    // (`holdMovement`) counts every push as nothing, her hands still on.
    let down = 0;
    let pulled = 0;
    let zoomIn = 0;
    let zoomOut = 0;
    let peekX = 0;
    let peekY = 0;
    let moveX = 0;
    let moveY = 0;
    let reach = 0;
    let pushing = false;
    let mover: ControlFrame | null = null;
    for (let i = 0; i < this.sources.length; i += 1) {
      const frame = this.frames[i]!;
      clearFrame(frame);
      this.sources[i]!.read(frame);
      down |= frame.held;
      pulled |= frame.pulled;
      if (frame.zoomIn > zoomIn) zoomIn = frame.zoomIn;
      if (frame.zoomOut > zoomOut) zoomOut = frame.zoomOut;
      peekX += frame.peekX;
      peekY += frame.peekY;
      if (!frame.hands) continue;
      pushing = true;
      const length = this.movementHeld ? 0 : Math.hypot(frame.moveX, frame.moveY);
      if (length < reach) continue;
      reach = length;
      mover = frame;
      moveX = this.movementHeld ? 0 : frame.moveX;
      moveY = this.movementHeld ? 0 : frame.moveY;
    }
    this.down = down;
    this.pulled = pulled;
    this.zoomInPull = zoomIn;
    this.zoomOutPull = zoomOut;
    this.peekXValue = peekX;
    this.peekYValue = peekY;
    this.moveXValue = moveX;
    this.moveYValue = moveY;

    const pushed = pushing && !this.wasPushing;
    this.wasPushing = pushing;

    // --- which of her devices she is using --------------------------------
    const pad = this.padFrame;
    if (pad && (pad.peekX !== 0 || pad.peekY !== 0)) {
      this.lastDeviceUsed = 'gamepad';
      this.mouseInUseValue = false;
    }
    if (mover !== null && mover === pad) {
      this.lastDeviceUsed = 'gamepad';
      this.mouseInUseValue = this.keyboardInUseValue = false;
    } else if (mover !== null && mover === this.keysFrame) this.lastDeviceUsed = 'keyboard';
    // A pad button held is a pad in use too, not only its stick: the on-screen
    // key hints (`ui/useKey.ts`) show Y rather than E from the first press.
    const padHeld = pad !== null && pad.held !== 0;
    if (padHeld) {
      this.lastDeviceUsed = 'gamepad';
      this.mouseInUseValue = this.keyboardInUseValue = false;
      if (!this.padWasHeld) this.target?.dispatchEvent(new Event(PAD_PRESS));
    }
    this.padWasHeld = padHeld;
    this.moveAmountValue = clamp(Math.hypot(this.moveXValue, this.moveYValue), 0, 1);
    // Recorded before tap-to-move gets a look in, so it means "hands on the
    // controls", not "the character is moving".
    this.manualMoveActiveValue = !this.movementHeld && pushing;

    // --- edges ----------------------------------------------------------
    this.pressed = down & ~downPrevious;
    this.released = downPrevious & ~down;
    this.anyPressValue = pushed || this.pressed !== 0 || (this.keys !== null && this.keys.device.wentDown.size > 0);
  }

  // ------------------------------------------------------------- internal

  /** What her own devices say as it happens: only the ones that are hers are listened to. */
  private readonly use: KeyboardWatcher & MouseWatcher & GamepadWatcher = {
    keyDown: (): void => {
      this.keyboardInUseValue = true;
      this.lastDeviceUsed = 'keyboard';
      this.mouseInUseValue = false;
    },
    pointerDown: (pointerType: string): void => {
      this.keyboardInUseValue = false;
      this.mouseInUseValue = pointerType === 'mouse';
    },
    mouseMoved: (): void => {
      this.mouseInUseValue = true;
    },
    // A real mouse is reported as `'keyboard'`: the device union has no mouse,
    // and keyboard-and-mouse is one desk, so the prompts it drives are right.
    mouseDown: (): void => {
      this.lastDeviceUsed = 'keyboard';
    },
    padConnected: (index: number): void => {
      if (this.pad?.takes(index)) this.lastDeviceUsed = 'gamepad';
    },
  };

  /** An on-screen hold would otherwise leave her climbing forever: a window that loses focus mid-press never delivers the `pointerup`. */
  private readonly onBlur = (): void => {
    this.screen.blur();
  };
}
