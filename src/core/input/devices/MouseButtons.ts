import { mouseLook } from '../mouseLook';

/** Told, as it happens, what the mouse or a finger did. */
export interface MouseWatcher {
  /** A pointer of this `pointerType` went down, anywhere. */
  pointerDown(pointerType: string): void;
  /** A real move of a mouse. */
  mouseMoved(): void;
  /** A real mouse button went down: not the echo of a touch. */
  mouseDown(): void;
}

/**
 * **The mouse's buttons, and where a pointer last went down**, read once. It
 * knows nothing of players or of what a button is for; whoever has the mouse
 * reads it through a `MouseSource`, and only they hear the press.
 *
 * It is also where the mouse's look-around (`mouseLook`) is stepped and
 * started: a click nobody used, on a view that can be looked round, takes the
 * pointer away. {@link poll} is called once a frame (`InputDevices`).
 */
export class MouseButtons {
  /** `MouseEvent.button` values currently held. */
  private readonly held = new Set<number>();
  /** Buttons that went down since the last {@link poll}, still down or not: the keyboard's tapped-key rule. */
  private readonly clicked = new Set<number>();
  private readonly thisFrame = new Set<number>();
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
  private captureActive = false;
  /**
   * The `pointerType` of the last `pointerdown` — see {@link isTouchCompatMouse}.
   * `null` until one is seen.
   */
  private lastPointerType: string | null = null;
  /** A `pointerdown` since the last {@link poll}, and whether this frame has it. */
  private wentDown = false;
  private pressed = false;
  private pressedWhileLooking = false;
  /** What a click landed on, until somebody uses it or it starts her looking round. */
  private lookFrom: EventTarget | null = null;
  private clickEnded = false;
  private readonly at = { x: 0, y: 0 };
  private readonly watchers: MouseWatcher[] = [];

  attach(target: Window): void {
    target.addEventListener('blur', this.onBlur);
    target.addEventListener('mousedown', this.onMouseDown);
    target.addEventListener('mouseup', this.onMouseUp);
    target.addEventListener('contextmenu', this.onContextMenu);
    // Capture, so a handler that stops propagation cannot hide a pointer from
    // the compat-mouse guard; passive, because this only reads `pointerType`.
    target.addEventListener('pointerdown', this.onPointerDown, { capture: true, passive: true });
    target.addEventListener('pointermove', this.onPointerMove, { capture: true, passive: true });
  }

  detach(target: Window): void {
    target.removeEventListener('blur', this.onBlur);
    target.removeEventListener('mousedown', this.onMouseDown);
    target.removeEventListener('mouseup', this.onMouseUp);
    target.removeEventListener('contextmenu', this.onContextMenu);
    target.removeEventListener('pointerdown', this.onPointerDown, { capture: true });
    target.removeEventListener('pointermove', this.onPointerMove, { capture: true });
  }

  /** Fixes this frame's buttons and press, and gives the look-around its frame. */
  poll(): void {
    mouseLook.beginFrame();
    // She clicked while looking round, and it was nobody's: she wants the
    // pointer.
    if (this.pressed && this.pressedWhileLooking) mouseLook.release();
    // A whole click that everybody has had a frame to use, and nobody did.
    if (this.lookFrom && this.clickEnded && !this.wentDown) {
      mouseLook.begin(this.lookFrom);
      this.lookFrom = null;
    }
    this.pressed = this.wentDown;
    this.wentDown = false;

    this.thisFrame.clear();
    for (const button of this.held) this.thisFrame.add(button);
    for (const button of this.clicked) this.thisFrame.add(button);
    this.clicked.clear();
  }

  /** The buttons down this frame, by `MouseEvent.button`; a click shorter than a frame is down for this one. */
  get buttons(): ReadonlySet<number> {
    return this.thisFrame;
  }

  /**
   * Where a finger or the mouse went down since the last frame, in client
   * pixels; null if nowhere. With the pointer away, it is the middle of what
   * she sees.
   */
  get press(): { readonly x: number; readonly y: number } | null {
    return this.pressed ? this.at : null;
  }

  /** {@link press} pressed something. While the mouse is looking, one that did not gives the pointer back; while it is not, one that did not starts it. */
  takePress(): void {
    this.pressed = false;
    this.lookFrom = null;
  }

  /**
   * Whether a right-click should open the browser's context menu: see
   * {@link captureActive}. Letting go of it lets go of the buttons too.
   */
  setCaptureActive(active: boolean): void {
    this.captureActive = active;
    if (!active) {
      this.held.clear();
      this.clicked.clear();
    }
  }

  watch(watcher: MouseWatcher): void {
    this.watchers.push(watcher);
  }

  unwatch(watcher: MouseWatcher): void {
    const at = this.watchers.indexOf(watcher);
    if (at >= 0) this.watchers.splice(at, 1);
  }

  /**
   * **A finger is not a mouse.** After a touch (or pen) tap, the browser fires
   * compatibility `mousedown`/`mouseup` for it, both in one task, unless the
   * `pointerdown` was `preventDefault`ed. Before {@link clicked} those were
   * invisible here, because they started and ended inside one frame; now they
   * would count, and every tap-to-move on a tablet would press button 0 —
   * today a one-frame `boost` nobody outside the rail race reads, tomorrow a
   * phantom press of whatever a mouse button is bound to.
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
    for (const watcher of this.watchers) watcher.pointerDown(event.pointerType);
    this.wentDown = true;
    // With the pointer away, a click is on the middle of what she sees.
    this.pressedWhileLooking = mouseLook.looking;
    this.at.x = mouseLook.looking ? window.innerWidth / 2 : event.clientX;
    this.at.y = mouseLook.looking ? window.innerHeight / 2 : event.clientY;
    this.lookFrom = event.pointerType === 'mouse' && event.button === 0 && !mouseLook.looking ? event.target : null;
    this.clickEnded = false;
  };

  /** A real move of a mouse; browsers also send one with no movement when the page changes under a still pointer. */
  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && Math.abs(event.movementX) + Math.abs(event.movementY) > 1) {
      for (const watcher of this.watchers) watcher.mouseMoved();
    }
  };

  private readonly onMouseDown = (event: MouseEvent): void => {
    // An echo of a touch is not input at all: it presses nothing and, just as
    // deliberately, tells nobody — a finger is not evidence that she has
    // picked up the keyboard-and-mouse.
    if (this.isTouchCompatMouse()) return;
    this.held.add(event.button);
    this.clicked.add(event.button);
    for (const watcher of this.watchers) watcher.mouseDown();
  };

  private readonly onMouseUp = (event: MouseEvent): void => {
    this.held.delete(event.button);
    if (event.button === 0) this.clickEnded = true;
  };

  private readonly onContextMenu = (event: Event): void => {
    if (this.captureActive) event.preventDefault();
  };

  /** A window switch mid-click never delivers the `mouseup`, which would otherwise leave duck stuck on. */
  private readonly onBlur = (): void => {
    this.clicked.clear();
    this.held.clear();
  };
}
