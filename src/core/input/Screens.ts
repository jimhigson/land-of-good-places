import type { ControlOwner } from './Controls';
import type { ControlGate, PlayerControls } from './PlayerControls';

/**
 * **Everything made of buttons, driven by a stick, a d-pad or the arrows.**
 *
 * A screen (a shop, the character creator, a floor list) says once that it
 * exists: {@link Screens.add}. While it is open and on top, a direction moves
 * the outline to the nearest thing that way, the use button or A or Space
 * presses it, and B or Escape goes back. A finger and the mouse press the same
 * buttons as they always did, so nothing on it is left out for any device.
 *
 * Nothing here knows what a button does. A thing that is more than a button (a
 * colour wheel, a button to hold, a name to spell) says how it is worked with
 * {@link workedBy}.
 */
export interface InputScreen {
  readonly name: string;
  readonly root: HTMLElement;
  isOpen(): boolean;
  /** B or Escape. Absent: there is no way back from here, only on. */
  back?(): void;
  /** Where the outline starts; the first thing on the screen otherwise. */
  start?(): HTMLElement | null;
  /** A screen that is moved about in its own way. `dy` is down. */
  move?(dx: number, dy: number): void;
  /** ...and used in its own way. */
  press?(): void;
  /** F or the pad's X, where it has a second chip. */
  second?(): void;
  /** Keys that are something else here than anywhere else, by `KeyboardEvent.code`: null for none. The same set as long as they are the same. */
  keys?(): ReadonlySet<string> | null;
  /** One of them went down. */
  key?(code: string): void;
  /** The first press counts, even with nothing lit yet. */
  eager?: true;
  /**
   * Where the outline starts is lit the moment the screen is on top, on any
   * device, so one press uses it. For a screen whose outline has not the
   * browser's focus to start on (a second child's, in her half).
   */
  lit?: true;
  /** Over everything, whatever else is open. */
  urgent?: true;
}

/** How something that is not a plain button is worked. */
export interface Working {
  /** The use button went down on it; without this it is clicked. */
  press?(): void;
  /** ...and came up again. */
  release?(): void;
  /** A direction, held, each frame: `dy` is down, both to 1. True if it had a use for it. */
  steer?(dx: number, dy: number, dt: number): boolean;
}

const workings = new WeakMap<Element, Working>();

export function workedBy(element: HTMLElement, working: Working): void {
  workings.set(element, working);
}

/** Seconds a direction is held before it steps again, first and then after. */
const FIRST_REPEAT = 0.4;
const NEXT_REPEAT = 0.16;
const PUSH = 0.5;
/** How much further a thing off to the side counts than one straight ahead. */
const SIDEWAYS = 2.5;

const PRESSABLE = 'button, a[href], input, [role="button"], [role="slider"]';

export class Screens {
  private readonly all: InputScreen[] = [];
  /** The open ones, latest last. */
  private readonly opened: InputScreen[] = [];
  private lit: HTMLElement | null = null;
  private on: InputScreen | null = null;
  private pushedX = 0;
  private pushedY = 0;
  private repeatIn = 0;
  private holding: Working | null = null;
  /**
   * Whether the outline takes the browser's focus with it. The game's own
   * does. Where two children each work a half of the screen at once there is
   * one focus between them, and it is the keyboard's child's: the other's
   * outline is only drawn (`game/setup/seatControls.ts`).
   */
  private readonly takesFocus: boolean;

  constructor(options: { readonly focus?: boolean } = {}) {
    this.takesFocus = options.focus ?? true;
  }

  /** Says a screen exists. Returns the way to take it back. */
  add(screen: InputScreen): () => void {
    this.all.push(screen);
    return () => {
      for (const list of [this.all, this.opened]) {
        const at = list.indexOf(screen);
        if (at >= 0) list.splice(at, 1);
      }
    };
  }

  /** The screen on top, or null for none. Once a frame, first. */
  private top(): InputScreen | null {
    for (const screen of this.all) {
      const at = this.opened.indexOf(screen);
      const open = screen.isOpen();
      if (open && at < 0) this.opened.push(screen);
      else if (!open && at >= 0) this.opened.splice(at, 1);
    }
    let top: InputScreen | null = null;
    for (const screen of this.opened) if (!top?.urgent || screen.urgent) top = screen;
    return top;
  }

  get anyOpen(): boolean {
    return this.top() !== null;
  }

  get urgentOpen(): boolean {
    return this.top()?.urgent === true;
  }

  /** Has `input` hear the keys of the screen on top as that screen's own. Before `input.update()`. */
  claimKeys(input: Pick<ControlGate, 'claimKeys'>): void {
    input.claimKeys(this.top()?.keys?.() ?? null);
  }

  /** The owner for `Controls`: the urgent ones ahead of everything, the rest in their place. */
  owner(urgent: boolean): ControlOwner {
    return {
      name: urgent ? 'urgentScreen' : 'screen',
      control: (input, dt) => {
        const top = this.top();
        if (!top || (urgent && !top.urgent)) {
          if (!top) this.leave();
          return false;
        }
        this.drive(top, input, dt);
        return true;
      },
    };
  }

  /** The use button, down: `InteractRouter`'s claim in the park, and A or Space here. */
  press(): void {
    if (!this.on) return;
    if (this.on.press) {
      this.on.press();
      return;
    }
    let at = this.current();
    if (!at) {
      this.light(this.starting());
      // The first press only shows her where she is, unless there is one thing to press.
      if (!this.on.eager && this.things().length > 1) return;
      at = this.lit;
      if (!at) return;
    }
    const working = workings.get(at);
    if (working?.press) {
      this.holding = working;
      working.press();
      // It may have handed her on to the next thing.
      if (document.activeElement !== at) this.light(this.current());
      return;
    }
    at.click();
    // Panels let go of a button once it is clicked, for the mouse's sake.
    if (this.on.isOpen() && at.isConnected && document.activeElement !== at && this.usable(at)) this.light(at);
  }

  /** F or the pad's X, down: `InteractRouter`'s claim. */
  pressSecond(): void {
    this.on?.second?.();
  }

  private drive(screen: InputScreen, input: PlayerControls, dt: number): void {
    if (screen !== this.on) {
      this.leave();
      this.on = screen;
      // Whatever is held already was for something else.
      this.pushedX = NaN;
      if ((screen.lit || input.lastDevice === 'gamepad') && !screen.move) this.light(this.current() ?? this.starting());
    }
    if (this.holding && !input.isDown('jump') && !input.isDown('interact')) {
      this.holding.release?.();
      this.holding = null;
    }
    if (screen.back && (input.justPressed('cancel') || input.justPressed('menu'))) {
      screen.back();
      return;
    }
    if (screen.key) for (const code of screen.keys?.() ?? []) if (input.keyJustPressed(code)) screen.key(code);
    if (input.justPressed('jump')) {
      this.press();
      return;
    }
    this.steer(screen, input.moveX, -input.moveY, dt);
  }

  private steer(screen: InputScreen, x: number, y: number, dt: number): void {
    const across = Math.abs(x) >= Math.abs(y);
    const dx = across && Math.abs(x) >= PUSH ? Math.sign(x) : 0;
    const dy = !across && Math.abs(y) >= PUSH ? Math.sign(y) : 0;
    if (Number.isNaN(this.pushedX)) {
      if (dx !== 0 || dy !== 0) return;
      this.pushedX = 0;
      this.pushedY = 0;
    }
    const at = screen.move ? null : this.current();
    if (at && (x !== 0 || y !== 0) && workings.get(at)?.steer?.(x, y, dt)) {
      this.pushedX = dx;
      this.pushedY = dy;
      return;
    }
    this.repeatIn -= dt;
    const same = dx === this.pushedX && dy === this.pushedY;
    if ((dx !== 0 || dy !== 0) && (!same || this.repeatIn <= 0)) {
      this.repeatIn = same ? NEXT_REPEAT : FIRST_REPEAT;
      if (screen.move) screen.move(dx, dy);
      else this.light(at ? this.next(at, dx, dy) : this.starting());
    }
    this.pushedX = dx;
    this.pushedY = dy;
  }

  private leave(): void {
    this.holding?.release?.();
    this.holding = null;
    this.light(null);
    this.on = null;
  }

  /** What is lit: where the browser's focus is, or where it was before a click let go of it. */
  private current(): HTMLElement | null {
    const active = this.takesFocus ? document.activeElement : null;
    if (active instanceof HTMLElement && this.on?.root.contains(active) && this.usable(active)) return active;
    return this.lit && this.on?.root.contains(this.lit) && this.usable(this.lit) ? this.lit : null;
  }

  private light(element: HTMLElement | null): void {
    if (this.lit !== element) {
      if (this.lit) delete this.lit.dataset.padFocus;
      this.lit = element;
    }
    if (!element) return;
    element.dataset.padFocus = 'true';
    if (this.takesFocus && document.activeElement !== element) element.focus({ preventScroll: true });
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  private starting(): HTMLElement | null {
    const start = this.on?.start?.();
    if (start && this.usable(start)) return start;
    return this.things()[0] ?? null;
  }

  private usable(element: HTMLElement): boolean {
    if (element.tabIndex < 0 || !element.matches(PRESSABLE) || (element as HTMLButtonElement).disabled) return false;
    return element.checkVisibility({ visibilityProperty: true });
  }

  private things(): HTMLElement[] {
    return [...(this.on?.root.querySelectorAll<HTMLElement>(PRESSABLE) ?? [])].filter((each) => this.usable(each));
  }

  /** The nearest thing that way, or the same one if there is none. */
  private next(from: HTMLElement, dx: number, dy: number): HTMLElement {
    const a = from.getBoundingClientRect();
    let best = from;
    let least = Infinity;
    for (const each of this.things()) {
      if (each === from) continue;
      const b = each.getBoundingClientRect();
      // Edge to edge the way she pushed, and how far it misses to the side. A
      // bin on a card's corner is mostly over the card, so some overlap is fine.
      const ahead = dx !== 0 ? (dx > 0 ? b.left - a.right : a.left - b.right) : dy > 0 ? b.top - a.bottom : a.top - b.bottom;
      // Sideways stays in its row; up and down may go to a row that is not in line.
      if (dx !== 0 && (b.top >= a.bottom || b.bottom <= a.top)) continue;
      const middle = dx !== 0 ? (b.left + b.right - a.left - a.right) * dx : (b.top + b.bottom - a.top - a.bottom) * dy;
      if (middle <= 1 || ahead <= -Math.min(dx !== 0 ? a.width : a.height, dx !== 0 ? b.width : b.height)) continue;
      const miss =
        dx !== 0
          ? Math.max(0, b.top - a.bottom, a.top - b.bottom) + Math.abs(b.top + b.bottom - a.top - a.bottom) / 40
          : Math.max(0, b.left - a.right, a.left - b.right) + Math.abs(b.left + b.right - a.left - a.right) / 40;
      const cost = Math.max(0, ahead) + miss * SIDEWAYS;
      if (cost < least) {
        least = cost;
        best = each;
      }
    }
    return best;
  }
}

/** The game's one set of screens. A panel adds itself where it is built. */
export const screens = /* @__PURE__ */ new Screens();
