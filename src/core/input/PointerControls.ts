/**
 * Raw pointer and wheel handling for the canvas: taps, pinch-to-zoom, and the
 * mouse wheel/trackpad-scroll zoom that drives the same camera call pinch does.
 *
 * The only file in the game allowed to look at `PointerEvent`. It turns the
 * mess of pointerdown/move/up bookkeeping into three clean signals — "the
 * player tapped *here*", "the player pinched by *this much*" and "the player
 * dragged the view by *this far*" — and hands them to whoever asked, which
 * keeps gameplay code free of DOM events exactly as the keyboard and gamepad
 * are. `WheelEvent` is a fourth signal in the same spirit, bolted on here
 * rather than a file of its own because it is canvas-scoped input feeding the
 * very same zoom the pinch signal feeds.
 *
 * **A tap and a look-around drag are one decision, not two** (#419). The drag
 * signal fires off the very flag that stops a drifted pointer becoming a tap,
 * so there is no threshold anywhere in the game at which a gesture could both
 * walk her and pan the view, or neither. That matters more than it sounds:
 * GAME_DESIGN.md's CONTROL RULE is absolute, and it is this single decision —
 * plus the fact that panning only ever *translates* the camera, never turns it
 * (`IsoCamera.lookByPixels`) — that keeps dragging firmly a way to look and
 * never a way to steer.
 *
 * Works with a mouse too, deliberately: click-to-walk is genuinely nicer than
 * WASD on a trackpad, and it means the whole touch path can be tested on a
 * desktop without emulation.
 *
 * **What counts as a tap lives in `tapGesture.ts`, not here** — the park map's
 * canvas and its dimmed backdrop have to answer the same question, and three
 * different answers to it is what shipped Jim's "as soon as I touch the screen
 * the map closes". **When two fingers are a pinch lives in `pinchGesture.ts`**,
 * for the same reason: a second finger on the glass is not one until it moves,
 * so a thumb resting on the edge of the picture no longer loses her the tap.
 * Two that come down together are a pair all the same, and neither looks
 * around while the other is down: a zoom or taps can come of them, never a pan.
 *
 * **Every pointer belongs to one player's view** ({@link PointerView}), the
 * one it came down in, for as long as it is down. A tap, the double-tap it may
 * complete, a look-around, a steer and a pinch are each kept by view, so two
 * children with a finger each on their own half of one screen are two taps and
 * never a zoom. With one view, the whole canvas, that is one player's pointers
 * exactly as they always were.
 */
import { cameDownTogether, pinchBegins, PINCH_REST_PX } from './pinchGesture';
import { completesTap, tapCandidate, tapDriftedTooFar, type TapCandidate } from './tapGesture';

/**
 * One player's part of the picture, in client (CSS) pixels: the numbers a
 * `PointerEvent`'s `clientX`/`clientY` are in.
 */
export interface PointerView {
  /** Whose view it is. Player one is 0. */
  readonly owner: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * A point in one player's view in normalised device coordinates, ready for a
 * ray through that player's camera.
 */
export interface ScreenPoint {
  /**
   * Whose pointer it is: the player whose view it came down in, and player
   * one, 0, for the mouse wherever it is. Always 0 on a screen that is not
   * shared.
   */
  readonly owner: number;
  /**
   * -1 (left) .. +1 (right) of its owner's view. Past either once a held
   * finger has been dragged out of the view it came down in, or the mouse is
   * over somebody else's.
   */
  readonly ndcX: number;
  /** -1 (bottom) .. +1 (top) of its owner's view. */
  readonly ndcY: number;
}

/** A tap in normalised device coordinates, ready for a camera ray. */
export interface TapPoint extends ScreenPoint {
  /** True if this tap landed soon enough after, and close enough to, the last
   *  one to count as a double-tap — the "run there" gesture. */
  readonly doubleTap: boolean;
  /** A click of a mouse or a trackpad, not a finger or a pen. */
  readonly mouse?: boolean;
}

export interface PointerControlsOptions {
  /** Fired when a press-and-release lands in the same spot, quickly enough. */
  onTap(point: TapPoint): void;
  /**
   * Where the **mouse** is, or `null` when it has left the canvas, with what it
   * went onto if that is on the page. Never a place for a finger or a pen: a
   * touch has no hover state, and reporting the last place a finger happened to
   * be would leave something outlined in rainbow long after it was let go of.
   * A finger coming down says `null`: she is not using the mouse.
   *
   * This is the mouse half of GAME_DESIGN.md's HIGHLIGHT RULE — "anything
   * clickable is outlined on hover" — and it is here rather than anywhere else
   * because this is the one file in the game allowed to look at a
   * `PointerEvent`.
   */
  onHover?(point: ScreenPoint | null, onto?: EventTarget | null): void;
  /**
   * Fired repeatedly while two fingers of one view spread or close. `delta` is
   * signed, in the same units as `CAMERA_ZOOM_STEP`, so it can go straight to
   * the camera of `owner`, whose view both came down in.
   *
   * Two fingers are a pinch once they have moved and the gap between them has
   * changed (`pinchGesture.ts`), not from the moment the second touches the
   * glass. The spread it took to find that out is in the first `delta`, so
   * two fingers that came down together zoom by as much as they always did,
   * whichever of them moved first. If one of those two never moves at all it
   * is a pinch once that one has been down longer than a tap lasts; until
   * then it may be a tap, and is one if it lifts.
   *
   * The one pinch that zooms by less: a finger already looking around, beside
   * one that had been resting since before it came down, when the resting one
   * then moves. What it dragged has panned the park and stays panned, and the
   * zoom starts from where the two are.
   */
  onPinch(delta: number, owner: number): void;
  /**
   * Fired repeatedly while **one** finger or a held mouse button drags across
   * the park — "drag to look around" (#419). `dxPixels`/`dyPixels` are that
   * move's own step in CSS pixels, `y` growing downward as `clientY` does, so
   * it can go straight to `IsoCamera.lookByPixels`.
   *
   * **A drag is defined as a tap that stopped being one.** It fires from the
   * moment `tapDriftedTooFar` disqualifies the pointer and not a pixel before,
   * which means it reads the same 18 px of slop tap-to-walk and both map
   * surfaces read, out of `tapGesture.ts` — not a copy of that number, and not
   * a second threshold of its own. There is therefore no gap and no overlap
   * between "this walked her" and "this looked around": a gesture is exactly
   * one of the two, decided once, by the flag the tap path itself uses.
   *
   * Never fires for a pointer that did not start on the canvas (a drag off a
   * HUD button is that button's business), and never during a pinch — two
   * fingers that move are a zoom, and neither half of one looks around again.
   *
   * Nor before one, for two fingers that came down together
   * (`pinchGesture.ts`'s `cameDownTogether`): a pinch that one finger leads
   * is a zoom and nothing else, as it always was, and not a pan and then a
   * zoom. A finger that was on the glass longer than a tap lasts before
   * this one came down is resting there and changes nothing: this one looks
   * around beside it, and one already looking when another comes to rest
   * goes on looking. `owner` is whose view the finger came down in.
   */
  onLookDrag?(dxPixels: number, dyPixels: number, owner: number): void;
  /**
   * Fired for a mouse wheel notch or a trackpad two-finger scroll — the desktop
   * equivalent of {@link onPinch}, and meant to be wired to the exact same
   * `IsoCamera.nudgeZoom` call: this is a delta, not a target, and it carries no
   * range of its own. `notches` is signed and normalised so that `1` is "one
   * ordinary wheel click", regardless of whether the browser reported the raw
   * event in pixels, lines or pages — positive zooms in, matching `onPinch`
   * (spreading two fingers is also positive). `owner` is always 0: the wheel
   * is the mouse's, and the mouse is player one's. Never fired for a notch
   * over another player's view ({@link viewAt}): it is not hers to zoom.
   */
  onWheelZoom(notches: number, owner: number): void;
  /**
   * **Steering her while a held button is down** ({@link holds}): where the
   * other finger is on the park, from the moment it comes down and at every
   * move, and `null` when it lifts or becomes half of a pinch. Letting go of
   * the button does not end it: she steers on down. Such a finger is never
   * also a tap, a look-around or, alone, a pinch.
   *
   * The button and the finger are one player's: a button held in one view
   * makes nobody steer in another. `owner` says whose, also when `point` is
   * `null`. While one finger steers, another on the same view's park is
   * neither a tap nor a look-around; the first keeps the steering.
   */
  onSteer?(point: ScreenPoint | null, owner: number): void;
  /**
   * True for a button that is held to work it — the hop button, which is also
   * hold-to-fly. A finger on one is that button's and no part of a pinch, so
   * the other hand is free to steer. Any other button still counts towards a
   * pinch if the finger on it goes on to move (#282: they float over the park,
   * just where a pinch starts).
   */
  holds?(target: EventTarget | null): boolean;
  /** Fired for every press anywhere on the page, before anything else: a finger, a pen or any mouse button. */
  onPress?(target: EventTarget | null): void;
  /**
   * **A pointer that is somebody else's gesture, not the park's.** True for an
   * event target means that pointer is never tracked here at all — no tap, no
   * look-around, and no part of a pinch.
   *
   * For the park map, which since 16 December 2026 sits *beside* the running
   * park rather than over a paused one, with a pan and a pinch of its own.
   * Everything else a finger can come down on stays as it was: a HUD button
   * still counts towards a pinch, because it sits over the park (see
   * `startedOnCanvas`). The map does not; it is the other half of the screen.
   */
  ignores?(target: EventTarget | null): boolean;
  /**
   * **Whose part of the picture a place is**, on a screen two players share.
   * `null` is nobody's: a finger that comes down there is not the park's.
   *
   * Asked once as each finger comes down, and for the mouse as it moves, so it
   * has to be cheap: an answer out of rectangles already worked out, never a
   * read of the page's layout. What it answers with is copied at once and may
   * be an object the caller writes over for the next call.
   *
   * Absent, the whole canvas is player one's, measured once and again when the
   * window changes size.
   */
  viewAt?(clientX: number, clientY: number): PointerView | null;
  /**
   * A player's view wherever the pointer is. Read only beside {@link viewAt},
   * and only for the mouse, which is player one's even over player two's half:
   * her point is then measured in her own view, and lies outside it.
   *
   * Absent, a mouse that is not over player one's own view points at nothing.
   */
  viewOf?(owner: number, clientX?: number, clientY?: number): PointerView | null;
  /**
   * **Whose a finger that comes down at a place is**, where that is not simply
   * whose view it is in ({@link viewAt}): a child who plays with a controller
   * has none of the glass, and a finger on her half is nobody's. Asked as each
   * finger comes down, never for the mouse or the wheel. Absent, {@link viewAt}.
   */
  fingerAt?(clientX: number, clientY: number): PointerView | null;
}

/**
 * A second tap within this long of the first counts as a double-tap ("run
 * there") rather than two separate walks. Generous enough for small fingers,
 * short enough that two unrelated taps in a hurry don't get mistaken for one.
 */
const DOUBLE_TAP_MAX_MILLISECONDS = 350;

/**
 * How far apart, in CSS pixels, the two taps of a double-tap may land and
 * still count as "the same spot". Looser than `tapGesture.ts`'s
 * `TAP_MAX_DRIFT_PX` because
 * it is measured between two independent touches, not one finger's wobble.
 */
const DOUBLE_TAP_MAX_DRIFT = 40;

/**
 * Pinch sensitivity. A gesture that doubles the finger separation moves the zoom
 * by about `1.0`, which is most of the camera's range — brisk, but a pinch on a
 * small screen is a small movement and anything gentler feels broken.
 */
const PINCH_GAIN = 1.0;

/** WebKit-only gesture events, swallowed so the page never zooms. */
const SAFARI_GESTURES = ['gesturestart', 'gesturechange', 'gestureend'] as const;

/**
 * `WheelEvent.deltaY` arrives in one of three units — `DOM_DELTA_PIXEL`,
 * `DOM_DELTA_LINE` or `DOM_DELTA_PAGE` — and the three differ by roughly two
 * orders of magnitude, not by some fixed device factor: an ordinary mouse
 * wheel typically reports pixel-mode deltas around 100 per notch (Chrome,
 * Safari) or line-mode deltas around 3 per notch (Firefox on Windows); a
 * trackpad's two-finger scroll always reports pixel mode, in a stream of much
 * smaller deltas per event. A handler that reads `deltaY` raw feels right on
 * whichever browser it was written against and flies or crawls on the others.
 * Converting every mode to an estimated CSS-pixel distance first, then to a
 * device-independent "notch count", is what keeps one wheel click the same
 * size everywhere. `WHEEL_LINE_PIXELS` and `WHEEL_PAGE_PIXELS` are not
 * measured against a specific mouse — they only need to put line- and
 * page-mode events in the right ballpark relative to a pixel-mode notch.
 *
 * `WheelEvent.DOM_DELTA_LINE`/`DOM_DELTA_PAGE` are deliberately not read off
 * the `WheelEvent` constructor: this file's wheel handling has to stay
 * callable from a synthetic `Event` in tests, the same reasoning
 * `isTextEntryTarget` gives for duck-typing over `instanceof`.
 */
const WHEEL_NOTCH_PIXELS = 100;
const WHEEL_LINE_PIXELS = WHEEL_NOTCH_PIXELS / 3;
const WHEEL_PAGE_PIXELS = WHEEL_NOTCH_PIXELS * 8;
const DOM_DELTA_LINE = 1;
const DOM_DELTA_PAGE = 2;

/**
 * Exported for `ui/ParkMap.ts` (#359), which has its own wheel-to-zoom on the
 * map overlay. It first hand-copied `WHEEL_NOTCH_PIXELS` and divided by it
 * directly, which left this normalisation behind: measured live, five
 * Firefox line-mode notches moved the map's zoom to 1.03 where five
 * pixel-mode notches reached 2.80. A copied number that leaves its owner's
 * logic behind is this repo's most common bug, so the function is shared
 * rather than the constant.
 *
 * Normalises a wheel/trackpad event to a signed "notch count" — see
 * {@link WHEEL_NOTCH_PIXELS}. Positive means "zoom in": wheel-up (and a
 * trackpad two-finger scroll up) is a *negative* `deltaY` by platform
 * convention, on both a plain wheel and macOS's "natural" scrolling — the OS
 * already folds that preference into the sign it hands the browser, so there
 * is deliberately no separate case for it here. Guessing at "natural" from
 * inside the page would be guessing at something the platform already solved.
 */
export function wheelNotches(event: WheelEvent): number {
  const pixels =
    event.deltaMode === DOM_DELTA_LINE
      ? event.deltaY * WHEEL_LINE_PIXELS
      : event.deltaMode === DOM_DELTA_PAGE
        ? event.deltaY * WHEEL_PAGE_PIXELS
        : event.deltaY; // DOM_DELTA_PIXEL, and the sane fallback for anything else
  return -pixels / WHEEL_NOTCH_PIXELS;
}

/**
 * A pointer on the glass. It is also the view it came down in
 * ({@link PointerView}), copied: it is that player's for as long as it is
 * down, wherever it is dragged and whatever the screen is divided into next.
 */
interface ActivePointer extends TapCandidate, PointerView {
  x: number;
  y: number;
  /** A mouse: player one's, and never half of a pinch. */
  readonly mouse: boolean;
  /**
   * True only if this pointer's very first event actually hit our own
   * canvas — see "Why window, not the canvas" above `attach`. A finger that
   * came down over a HUD button, an action chip, or any other tap target
   * still counts towards a pinch, once it and another finger of its view
   * have moved; it just can never itself become a tap, a walk, or a hover,
   * and it is disqualified from the moment it is created rather than only
   * once it drifts, so a press-and-release on that button can never *also*
   * read as a tap on whatever is in the park behind it.
   */
  readonly startedOnCanvas: boolean;
  /**
   * Where it was when the newest finger of its view came down, itself
   * included: what `pinchGesture.ts` measures "has it moved" and "has the gap
   * changed" from. Not where it first touched, so a thumb that has crept over
   * a minute is at rest again for the next finger to land.
   */
  restX: number;
  restY: number;
  /**
   * Which landing it was part of. Fingers that came down together
   * (`pinchGesture.ts`'s `cameDownTogether`) have one number between them:
   * none of them looks around while another is down, and one that stays put
   * past a tap's time is what the other's pinch is anchored on. A number and
   * not a partner, so that three fingers down at once are as much together
   * as two.
   */
  readonly landing: number;
  /** Set once it can no longer be a tap: the drift budget is spent, it steers, or it is half of a pinch. */
  disqualified: boolean;
  /**
   * Set once this pointer has drifted past `tapGesture.ts`'s slop with no
   * other finger of its view on the move and none that came down with it
   * ({@link landing}): it is a look-around drag from here until it lifts, or
   * until a second finger makes a pinch of it.
   *
   * Separate from {@link disqualified} because that flag has several causes and
   * only one of them is a drag — a pointer that started on a HUD button, or one
   * that was drafted into a pinch, is disqualified too, and neither should pan
   * the park.
   */
  looking: boolean;
  /**
   * Set for good the moment it becomes half of a pinch, so lifting one finger
   * of a pinch cannot leave the other one panning the park. `ParkMap`'s
   * `hadTwo` guards its own tap against exactly this.
   */
  pinched: boolean;
  /** It is steering her ({@link PointerControlsOptions.onSteer}), until it lifts or a pinch takes it. */
  steering: boolean;
}

/**
 * What one player's pointers are in the middle of. One of these for each view,
 * so that nothing one child does with her fingers can finish, start or spoil a
 * gesture of the other's.
 */
interface OwnerGestures {
  /** How many tracked pointers came down in this view and are still down. */
  touching: number;
  /** How many fingers are on held buttons in this view ({@link PointerControlsOptions.holds}). */
  holding: number;
  /** The one finger that steers her, if one does. The first to start keeps it. */
  steering: ActivePointer | null;
  /** The two halves of the pinch that is going on, or `null` for both. */
  pinchFirst: ActivePointer | null;
  pinchSecond: ActivePointer | null;
  /** How far apart those two were at the last report; 0 with no pinch, or one whose fingers are on one spot. */
  pinchGap: number;
  // Double-tap bookkeeping: remembers only the *previous accepted tap*, never
  // a tap that was itself a double — so three quick taps read as "double,
  // then single", not a runaway chain of doubles. Hers alone: a tap of the
  // other player's, however close and however soon, is not her second tap.
  lastTapTime: number;
  lastTapX: number;
  lastTapY: number;
}

function noGestures(): OwnerGestures {
  return {
    touching: 0,
    holding: 0,
    steering: null,
    pinchFirst: null,
    pinchSecond: null,
    pinchGap: 0,
    lastTapTime: -Infinity,
    lastTapX: 0,
    lastTapY: 0,
  };
}

/** How far a finger is from where it was at rest ({@link ActivePointer.restX}). */
function moved(pointer: ActivePointer): number {
  return Math.hypot(pointer.x - pointer.restX, pointer.y - pointer.restY);
}

/** How far apart two fingers are. */
function gapBetween(first: ActivePointer, second: ActivePointer): number {
  return Math.hypot(first.x - second.x, first.y - second.y);
}

export class PointerControls {
  private readonly pointers = new Map<number, ActivePointer>();
  /** The fingers on held buttons ({@link PointerControlsOptions.holds}), and whose view each is in. */
  private readonly holding = new Map<number, number>();
  /** By owner. Made the first time a pointer comes down in that player's view. */
  private readonly owners: OwnerGestures[] = [];
  /** How many landings there have been: the last {@link ActivePointer.landing} given out. */
  private landings = 0;
  private attached = false;

  /**
   * The whole canvas as player one's view: what every pointer is measured in
   * when nobody says otherwise ({@link PointerControlsOptions.viewAt}).
   *
   * Measured when first needed and kept. Asking the page where the canvas is
   * makes it lay itself out there and then, and this used to ask on every move
   * of the mouse. The canvas fills the window, so it is measured again on the
   * two signals the renderer itself resizes on: the window's `resize` and the
   * canvas's own change of size.
   */
  private readonly wholeCanvas = { owner: 0, left: 0, top: 0, width: 0, height: 0 };
  private canvasMeasured = false;
  private sizeWatch: ResizeObserver | null = null;

  private readonly canvas: HTMLCanvasElement;
  private readonly options: PointerControlsOptions;

  constructor(
    canvas: HTMLCanvasElement,
    options: PointerControlsOptions,
  ) {
    this.canvas = canvas;
    this.options = options;
  }

  /**
   * Why `window`, capture phase, not the canvas (issue #282).
   *
   * `#ui-root` sits on top of the canvas the whole game long, and its
   * interactive children — the menu pill, an action chip floating "over the
   * item itself", the hop/fly button, a minigame hotspot — are real DOM
   * elements with `pointer-events: auto`. A finger that comes down on one of
   * them hit-tests to *that* element, never to the canvas, so a
   * canvas-scoped `pointerdown` listener simply never fires for it — no
   * `stopPropagation` involved, the event never reaches the canvas at all.
   * Pinch needs exactly two fingers tracked to compute a distance; losing
   * either one to whatever happened to be underneath it silently breaks the
   * gesture, which is exactly what was reported: pinch "sometimes" doesn't
   * work, precisely when a finger starts over a button or a chip.
   *
   * Listening on `window` in the capture phase instead — the same pattern
   * `core/input/heldStick.ts`, `minigames/dodgems/steering.ts` and
   * `minigames/waterFight/controls.ts` already use for their own input —
   * means this file sees every pointer down anywhere on the page, before the
   * element underneath it and before anything of its own could call
   * `stopPropagation`. It changes nothing about what that element does:
   * this file never calls `preventDefault` or `stopPropagation` on a pointer
   * that didn't start on the canvas, so the button still presses normally.
   * `startedOnCanvas` on {@link ActivePointer} is what keeps a tap, a walk
   * and a hover exactly as canvas-only as they always were — only pinch
   * recognition widens to the whole page.
   */
  attach(): void {
    if (this.attached) return;
    this.attached = true;
    window.addEventListener('pointerdown', this.onPointerDown, true);
    window.addEventListener('pointermove', this.onPointerMove, true);
    window.addEventListener('pointerup', this.onPointerUp, true);
    window.addEventListener('pointercancel', this.onPointerCancel, true);
    this.canvasMeasured = false;
    window.addEventListener('resize', this.remeasure);
    if (typeof ResizeObserver !== 'undefined') {
      this.sizeWatch = new ResizeObserver(this.remeasure);
      this.sizeWatch.observe(this.canvas);
    }
    this.canvas.addEventListener('pointerleave', this.onPointerLeave);
    this.canvas.addEventListener('dblclick', preventDefault);
    this.canvas.addEventListener('contextmenu', preventDefault);
    // `{ passive: false }` is what makes `preventDefault()` inside `onWheel`
    // actually stop the page/browser from scrolling or zooming — spelled out
    // rather than relied on as a default, since that default is exactly the
    // kind of thing a future browser change could quietly flip. Kept on the
    // canvas, unlike the pointer listeners above: a wheel notch is only ever
    // the desktop zoom gesture when it happens directly over the park, and
    // this is what keeps the shop, the Cute-o-dex and character creation
    // scrolling normally without this file needing to know they exist (see
    // issue #189).
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    // Safari on iOS still fires its own pinch and double-tap zoom gestures on
    // top of pointer events; without these the whole page scales instead of
    // the camera. Also moved to `window`/capture for the same reason as the
    // pointer listeners above: the gesture that needs swallowing can start
    // over a HUD button exactly as easily as it can start over the park.
    // They are not in the DOM typings, hence the EventTarget view.
    for (const type of SAFARI_GESTURES) {
      (window as EventTarget).addEventListener(type, preventDefault, true);
    }
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener('pointerdown', this.onPointerDown, true);
    window.removeEventListener('pointermove', this.onPointerMove, true);
    window.removeEventListener('pointerup', this.onPointerUp, true);
    window.removeEventListener('pointercancel', this.onPointerCancel, true);
    window.removeEventListener('resize', this.remeasure);
    this.sizeWatch?.disconnect();
    this.sizeWatch = null;
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.canvas.removeEventListener('dblclick', preventDefault);
    this.canvas.removeEventListener('contextmenu', preventDefault);
    this.canvas.removeEventListener('wheel', this.onWheel);
    for (const type of SAFARI_GESTURES) {
      (window as EventTarget).removeEventListener(type, preventDefault, true);
    }
    this.pointers.clear();
    this.holding.clear();
    this.owners.length = 0;
  }

  /**
   * The canvas has moved or changed size: measure it again before the next
   * pointer is placed. Called by the window and the canvas themselves; public
   * for a change to the page that neither of those announces.
   */
  readonly remeasure = (): void => {
    this.canvasMeasured = false;
  };

  // ------------------------------------------------------------- handlers

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.options.onPress?.(event.target);
    const mouse = event.pointerType === 'mouse';
    if (!mouse) this.options.onHover?.(null);
    if (this.options.ignores?.(event.target)) return;
    const startedOnCanvas = event.target === this.canvas;
    // A mouse can never pinch — the only thing a mouse pointer could ever
    // become here is a tap — so one that didn't land on the canvas (or used
    // a right/middle button) isn't worth tracking at all, exactly as when
    // this listener lived on the canvas alone.
    if (mouse && (event.button !== 0 || !startedOnCanvas)) return;
    // Whose it is, decided here and never again: see `ActivePointer`.
    const view = mouse ? this.mouseView(event.clientX, event.clientY) : this.viewUnder(event.clientX, event.clientY);
    if (!view) return;
    const owner = view.owner;
    const own = this.gesturesOf(owner);
    if (this.options.holds?.(event.target)) {
      if (!this.holding.has(event.pointerId)) own.holding += 1;
      this.holding.set(event.pointerId, owner);
      // A finger already on the park, and not yet looking round it, steers from now.
      if (own.steering === null) {
        const finger = this.fingerToSteer(owner);
        if (finger) this.steerWith(finger, own);
      }
      return;
    }
    // Pointer capture is a canvas-only trick for keeping a tap's `pointerup`
    // coming to *us* even if the finger drifts — see `capture`'s doc comment.
    // Taking it for a pointer that started on a button would steal that
    // button's own `pointerup`/`pointerleave`, which is exactly the kind of
    // interference this file must not cause.
    if (startedOnCanvas) capture(this.canvas, event.pointerId, true);

    // A pointer we never saw lift (its `pointerup` went to another window) is
    // gone: let it go properly, so it cannot be counted twice.
    const lost = this.pointers.get(event.pointerId);
    if (lost) this.release(event.pointerId, lost);

    // Every finger already down in this view is at rest where it is now: what
    // it and the new one go on to do is measured from here (`pinchGesture.ts`).
    // And a finger on the park that comes down beside one that could still be
    // a tap has come down with it: they share a landing.
    this.landings += 1;
    let landing = this.landings;
    if (own.touching > 0) {
      const onPark = startedOnCanvas && !mouse;
      for (const other of this.pointers.values()) {
        if (other.owner !== owner) continue;
        other.restX = other.x;
        other.restY = other.y;
        // `disqualified` is everything else that stops it being a tap: it is
        // on a button, it steers, it has already dragged or pinched.
        if (onPark && !other.mouse && !other.disqualified && cameDownTogether(other, other.x, other.y, event.timeStamp)) {
          landing = other.landing;
        }
      }
    }

    const pointer: ActivePointer = {
      x: event.clientX,
      y: event.clientY,
      // `event.timeStamp`, not `performance.now()` — see `TapCandidate`.
      ...tapCandidate(event.clientX, event.clientY, event.timeStamp),
      owner,
      left: view.left,
      top: view.top,
      width: view.width,
      height: view.height,
      mouse,
      startedOnCanvas,
      restX: event.clientX,
      restY: event.clientY,
      landing,
      // A pointer that didn't start on the canvas can never itself be a tap
      // — see `ActivePointer.startedOnCanvas` — but it still fully counts
      // towards recognising and measuring a pinch, if it goes on to move.
      disqualified: !startedOnCanvas,
      looking: false,
      pinched: false,
      steering: false,
    };
    this.pointers.set(event.pointerId, pointer);
    own.touching += 1;

    // Nothing more for a second finger to do on contact. It used to make a
    // pinch of itself and the first there and then, and neither could be a tap
    // from that moment: a thumb resting on the edge of the picture lost her
    // every tap she made. Now each is its own tap until it does something else.
    //
    // While a button of this view is held, though, a finger on its park steers
    // her: the first one to, and it keeps the steering until it lifts.
    if (startedOnCanvas && !mouse && own.holding > 0 && own.steering === null) this.steerWith(pointer, own);
  };

  /**
   * The finger already on a view's park that a button, now held, makes steer:
   * the only one there that is neither looking around nor half of a pinch.
   * With two to choose from it is nobody; the next to come down steers.
   */
  private fingerToSteer(owner: number): ActivePointer | null {
    let found: ActivePointer | null = null;
    for (const pointer of this.pointers.values()) {
      if (pointer.owner !== owner || !pointer.startedOnCanvas || pointer.looking || pointer.pinched) continue;
      if (found) return null;
      found = pointer;
    }
    return found;
  }

  private steerWith(pointer: ActivePointer, own: OwnerGestures): void {
    pointer.steering = true;
    pointer.disqualified = true;
    own.steering = pointer;
    const point = this.pointIn(this.viewFor(pointer), pointer.owner, pointer.x, pointer.y);
    if (point) this.options.onSteer?.(point, pointer.owner);
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    // Hover is reported whether or not a button is down, and whether or not this
    // pointer is one we are tracking for a tap — the highlight follows the mouse
    // even while it is being dragged across the park. Restricted to the canvas
    // itself (unlike the tracking below, which now sees the whole page): a mouse
    // gliding over a HUD panel must not raycast into the park underneath it.
    if (event.pointerType === 'mouse') {
      if (event.target === this.canvas) this.reportHover(event);
      else this.reportHoverGone(event.target);
    }

    const pointer = this.pointers.get(event.pointerId);
    if (!pointer) return;
    const own = this.owners[pointer.owner]!;
    const stepX = event.clientX - pointer.x;
    const stepY = event.clientY - pointer.y;
    pointer.x = event.clientX;
    pointer.y = event.clientY;

    if (pointer.steering) {
      this.steerWith(pointer, own);
    } else if (tapDriftedTooFar(pointer, event.clientX, event.clientY)) {
      // The shared definition, not a local one — see `tapGesture.ts`.
      pointer.disqualified = true;
      // ...and the same instant, and off the same answer, this becomes a
      // look-around drag (#419). One question, asked once: a gesture cannot be
      // both, and cannot be neither.
      if (!pointer.looking && this.mayLook(pointer, own)) pointer.looking = true;
    }

    // Two fingers of one view that have both moved, and the gap between them
    // changed: from here they are a zoom (`pinchGesture.ts`). Asked before the
    // look-around is reported, so the move that makes a pinch does not also pan.
    if (own.pinchFirst === null && own.touching > 1 && !pointer.mouse) this.lookForPinch(pointer, own, event.timeStamp);

    // Per-step, and reported after the flag is set, so the very move that
    // crossed the slop line already pans. The 18 px spent *reaching* that line
    // are deliberately not replayed: they are the cost of the game having
    // waited to find out whether this was a tap, and pouring them in at once
    // would start every look-around with a lurch. `ParkMap` swallows the same
    // 18 px for the same reason, which is a second sense in which this is the
    // map's gesture and not a new one.
    if (pointer.looking) this.options.onLookDrag?.(stepX, stepY, pointer.owner);

    if (pointer === own.pinchFirst || pointer === own.pinchSecond) {
      const gap = gapBetween(own.pinchFirst!, own.pinchSecond!);
      if (gap > 0 && gap !== own.pinchGap) {
        // Ratio rather than difference: spreading two fingers by a centimetre
        // means far more when they started a centimetre apart.
        if (own.pinchGap > 0) this.options.onPinch((gap / own.pinchGap - 1) * PINCH_GAIN, pointer.owner);
        own.pinchGap = gap;
      }
    }
  };

  /**
   * May a pointer that has stopped being a tap look around? Only on the park,
   * never after a pinch, not while another finger of its view steers her, and
   * not while another is on the move or came down with it: that pair is a
   * pinch about to happen, or two fingers dragged side by side, and neither
   * pans. A finger that was already resting there when this one came down,
   * and has not moved since, does not count.
   *
   * Asked again at every move until the answer is yes, so a finger held back
   * by the one it came down with looks around from the move after that one
   * lifts.
   */
  private mayLook(pointer: ActivePointer, own: OwnerGestures): boolean {
    if (!pointer.startedOnCanvas || pointer.pinched || own.steering !== null) return false;
    if (own.touching === 1) return true;
    for (const other of this.pointers.values()) {
      if (other === pointer || other.owner !== pointer.owner) continue;
      if (other.landing === pointer.landing || moved(other) > PINCH_REST_PX) return false;
    }
    return true;
  }

  /** Has `pointer`, by this move at `now`, become half of a pinch with another finger of its view? */
  private lookForPinch(pointer: ActivePointer, own: OwnerGestures, now: number): void {
    const far = moved(pointer);
    // The half of a pinch that is moving has left its rest: see `pinchBegins`.
    if (far <= PINCH_REST_PX) return;
    for (const other of this.pointers.values()) {
      if (other === pointer || other.owner !== pointer.owner || other.mouse) continue;
      const gapThen = Math.hypot(pointer.restX - other.restX, pointer.restY - other.restY);
      // The one it came down with, still there when a tap would have lifted:
      // the thumb this pinch is anchored on, which need not have moved.
      const anchored = other.landing === pointer.landing && !completesTap(other, other.x, other.y, now);
      if (!pinchBegins(far, moved(other), gapThen, gapBetween(pointer, other), anchored)) continue;
      this.beginPinch(own, pointer, other, gapThen);
      return;
    }
  }

  /**
   * These two are a pinch from here: neither is a tap any more — nor a
   * look-around drag, for as long as either of them is on the glass.
   *
   * **The zoom is measured from where the two came to rest** (`gapThen`), not
   * from here, so the spread it took to find out they were pinching is not
   * lost: a small hand's whole pinch is not much more than that. Unlike a
   * look-around's first 18 px this can be given back in one go, because the
   * camera eases towards its zoom and does not jump.
   *
   * Not when one of them was looking around, though. The gap it opened has
   * already been spent panning the park, and zooming by it as well would be
   * a lurch: that pinch starts from where the fingers are now. Only a finger
   * beside one that was resting before it came down can have been looking
   * ({@link mayLook}); two that came down together always zoom from rest.
   */
  private beginPinch(own: OwnerGestures, first: ActivePointer, second: ActivePointer, gapThen: number): void {
    const panned = first.looking || second.looking;
    this.draft(own, first);
    this.draft(own, second);
    own.pinchFirst = first;
    own.pinchSecond = second;
    own.pinchGap = panned ? gapBetween(first, second) : gapThen;
  }

  private draft(own: OwnerGestures, pointer: ActivePointer): void {
    if (pointer.steering) {
      pointer.steering = false;
      own.steering = null;
      this.options.onSteer?.(null, pointer.owner);
    }
    pointer.disqualified = true;
    pointer.looking = false;
    pointer.pinched = true;
  }

  /** A pointer has left the glass, by lifting or by being taken away: what it was part of ends. */
  private release(pointerId: number, pointer: ActivePointer): OwnerGestures {
    const own = this.owners[pointer.owner]!;
    this.pointers.delete(pointerId);
    own.touching -= 1;
    if (pointer.steering) {
      pointer.steering = false;
      own.steering = null;
      this.options.onSteer?.(null, pointer.owner);
    }
    if (pointer === own.pinchFirst || pointer === own.pinchSecond) {
      own.pinchFirst = null;
      own.pinchSecond = null;
      own.pinchGap = 0;
    }
    return own;
  }

  /** A finger has come off a held button, if it was on one. */
  private letGo(pointerId: number): void {
    const owner = this.holding.get(pointerId);
    if (owner === undefined) return;
    this.holding.delete(pointerId);
    this.owners[owner]!.holding -= 1;
  }

  private readonly onPointerUp = (event: PointerEvent): void => {
    this.letGo(event.pointerId);
    const pointer = this.pointers.get(event.pointerId);
    if (!pointer) return;
    const own = this.release(event.pointerId, pointer);
    if (pointer.startedOnCanvas) capture(this.canvas, event.pointerId, false);
    // While another finger of hers steers, this one was never a tap.
    if (pointer.disqualified || own.steering !== null) return;
    const now = event.timeStamp;
    // Down and up in the same place, soon enough: `tapGesture.ts`'s one
    // definition of a definite tap, shared with the park map.
    if (!completesTap(pointer, event.clientX, event.clientY, now)) return;

    const at = this.pointIn(this.viewFor(pointer), pointer.owner, event.clientX, event.clientY);
    if (!at) return;

    const doubleTap =
      now - own.lastTapTime <= DOUBLE_TAP_MAX_MILLISECONDS &&
      Math.hypot(event.clientX - own.lastTapX, event.clientY - own.lastTapY) <= DOUBLE_TAP_MAX_DRIFT;

    // A tap that completed a double doesn't itself start a new pair — lifting
    // off and tapping again starts fresh, rather than every third tap chaining
    // into another "double".
    own.lastTapTime = doubleTap ? -Infinity : now;
    own.lastTapX = event.clientX;
    own.lastTapY = event.clientY;

    this.options.onTap({
      owner: at.owner,
      ndcX: at.ndcX,
      ndcY: at.ndcY,
      doubleTap,
      mouse: pointer.mouse,
    });
  };

  private readonly onPointerCancel = (event: PointerEvent): void => {
    this.letGo(event.pointerId);
    const pointer = this.pointers.get(event.pointerId);
    if (pointer) this.release(event.pointerId, pointer);
  };

  /**
   * The desktop equivalent of {@link onPointerMove}'s pinch branch — a wheel
   * notch or trackpad scroll, converted to a notch count and handed straight
   * to {@link PointerControlsOptions.onWheelZoom}. `preventDefault` always
   * fires (the page must never scroll or zoom under a wheel that landed on the
   * canvas); it is the caller's own business, not this file's, whether a ride
   * in progress means the notch should actually move the camera.
   */
  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    // Over another child's half of a shared screen the wheel zooms nothing: the
    // mouse is player one's, and that picture is not hers to zoom.
    const under = this.options.viewAt?.(event.clientX, event.clientY);
    if (under && under.owner !== 0) return;
    this.options.onWheelZoom(wheelNotches(event), 0);
  };

  /** The mouse has gone: over the HUD, out of the window, or off the screen. */
  private readonly onPointerLeave = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') return;
    this.reportHoverGone(event.relatedTarget);
  };

  /** Told once for each thing it goes onto, not for every move over it. */
  private reportHoverGone(onto: EventTarget | null): void {
    if (this.hoverOnto === onto) return;
    this.hoverOnto = onto;
    this.options.onHover?.(null, onto);
  }
  private hoverOnto: EventTarget | null | undefined = undefined;

  private reportHover(event: PointerEvent): void {
    const hover = this.options.onHover;
    if (!hover) return;
    const at = this.pointIn(this.mouseView(event.clientX, event.clientY), 0, event.clientX, event.clientY);
    if (!at) {
      // On a shared screen, over somebody else's view: she points at nothing.
      if (this.options.viewAt) this.reportHoverGone(null);
      return;
    }
    this.hoverOnto = undefined;
    hover(at);
  }

  // ---------------------------------------------------------------- views

  private gesturesOf(owner: number): OwnerGestures {
    let own = this.owners[owner];
    if (!own) {
      own = noGestures();
      this.owners[owner] = own;
    }
    return own;
  }

  /** The view a finger is coming down in; `null` for nobody's, or while the canvas has no size. */
  private viewUnder(clientX: number, clientY: number): PointerView | null {
    const viewAt = this.options.fingerAt ?? this.options.viewAt;
    return viewAt ? viewAt(clientX, clientY) : this.canvasView();
  }

  /**
   * The view the mouse is measured in. The mouse is player one's wherever it
   * is, so on a shared screen that is her view and not the one underneath.
   */
  private mouseView(clientX: number, clientY: number): PointerView | null {
    const { viewAt, viewOf } = this.options;
    if (!viewAt) return this.canvasView();
    // Where the pointer is goes with it: a picture may be laid over more of the screen than is hers (an angled split).
    if (viewOf) return viewOf(0, clientX, clientY);
    const under = viewAt(clientX, clientY);
    return under !== null && under.owner === 0 ? under : null;
  }

  /**
   * The view a pointer that is down is measured in: the one it came down in,
   * as it was then. With no views given that is the whole canvas as it is now,
   * which is what it always was.
   */
  private viewFor(pointer: ActivePointer): PointerView | null {
    return this.options.viewAt ? pointer : this.canvasView();
  }

  /** The whole canvas as player one's view; `null` while it has no size. */
  private canvasView(): PointerView | null {
    const view = this.wholeCanvas;
    if (!this.canvasMeasured) {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      view.left = rect.left;
      view.top = rect.top;
      view.width = rect.width;
      view.height = rect.height;
      this.canvasMeasured = true;
    }
    return view;
  }

  /** A place on the page as one in a view, for its owner's camera; `null` with no view to put it in. */
  private pointIn(view: PointerView | null, owner: number, clientX: number, clientY: number): ScreenPoint | null {
    if (!view || view.width <= 0 || view.height <= 0) return null;
    return {
      owner,
      ndcX: ((clientX - view.left) / view.width) * 2 - 1,
      ndcY: -((clientY - view.top) / view.height) * 2 + 1,
    };
  }
}

function preventDefault(event: Event): void {
  event.preventDefault();
}

/**
 * Takes or releases pointer capture, tolerating failure.
 *
 * Capture keeps the finger's `pointerup` coming to the canvas even if it drifts
 * over the HUD before lifting, which is the difference between a tap near the
 * clock pill working and silently doing nothing.
 *
 * Exported for `ui/ParkMap.ts` (#359), which called `setPointerCapture` raw
 * and inherited exactly the throw this documents — and worse, called it
 * *first*, so when it threw the rest of the handler never ran and a pan or
 * pinch silently failed to start.
 *
 * The try/catch is not defensive padding: `setPointerCapture` throws
 * `NotFoundError` whenever the id is not an *active* pointer, and a tap quick
 * enough to have already been released — or one synthesised by a test — is
 * exactly that. Losing the capture is harmless; losing the tap is not.
 */
export function capture(canvas: HTMLCanvasElement, pointerId: number, take: boolean): void {
  try {
    if (take) canvas.setPointerCapture(pointerId);
    else canvas.releasePointerCapture(pointerId);
  } catch {
    // Nothing to do: the pointer has already gone.
  }
}
