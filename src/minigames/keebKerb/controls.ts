import { inHands, type PlayerHands } from '../../core/input/heldStick';
import type { GamepadFrame } from '../../core/input/PlayerControls';
import type { KeebInput } from './sim';

/**
 * A gamepad, as the park's `InputSystem` reads it (its one reader, handed to
 * every mini-game as `frame.input.pad`): the stick or d-pad walks and, held
 * down, swallows; A (the park's 'jump') jumps, floats and answers a card; X
 * (its 'interactSecond') inhales, spits and uses a power; LB (its 'photo', formerly Y) drops one.
 * Start (its 'inventory') and RB (its 'menu') pause, and in the pause menu A or Start resumes and B
 * (its 'cancel') quits: the game owns the pad's Start and B
 * (`MiniGame.ownsPadStartAndBack`), so B never leaves from play.
 */
const PAD_TILT = 0.4;

/** Client pixels between her and the pointer that count as there. */
const MOUSE_NEAR = 20;
/** Seconds from one hop towards the pointer to the next, and how long each is held. */
const MOUSE_HOP_EVERY = 0.45;
const MOUSE_HOP_HELD = 0.3;

/**
 * **Keeb-Kerb's own reading of the keyboard and the thumb buttons.**
 *
 * The mini-game framework hands every game one button, which is the right
 * answer for a fairground stall and not enough for a platformer: she has to
 * walk, jump and inhale. So, as the water fight does (`waterFight/controls.ts`),
 * this reads its own keys on `window` in the capture phase, and its own touch
 * buttons, and ignores the framework's hold.
 *
 * Keys: ← → or A D walk; Space, ↑, W or Z jump (press again in the air to
 * puff up and float); X, J or Shift inhale, and spit a star when full — or,
 * with a copy ability, X only ever uses it (it never inhales); ↓ or S swallows
 * what she is holding (taking its ability); Q drops an ability.
 *
 * The thumb buttons never steer by rotation (GAME_DESIGN's CONTROL RULE): the
 * left pad is "go left" and "go right", read from where the thumb is, so a
 * thumb can slide from one to the other without lifting.
 */

const LEFT_KEYS = new Set(['ArrowLeft', 'KeyA']);
const RIGHT_KEYS = new Set(['ArrowRight', 'KeyD']);
const JUMP_KEYS = new Set(['Space', 'ArrowUp', 'KeyW', 'KeyZ', 'KeyK']);
const ACTION_KEYS = new Set(['KeyX', 'KeyJ', 'ShiftLeft', 'ShiftRight', 'KeyC']);
const DOWN_KEYS = new Set(['ArrowDown', 'KeyS']);
const DROP_KEYS = new Set(['KeyQ']);
/** Keys that also say "yes, go on" on a card. */
const CONFIRM_KEYS = new Set(['Enter', ...JUMP_KEYS]);

export type ButtonRole = 'jump' | 'action' | 'drop';

export interface KeebControls {
  /** The input as it stands this frame. */
  read(): KeebInput;
  /** True once per press of a confirm key or the jump button — for the cards. */
  takeConfirm(): boolean;
  /** -1 / 1 once per press of left or right — for picking a level on the title card. */
  takeStep(): number;
  /** True once a finger has touched one of the buttons (or `touch` said so). */
  readonly touchSeen: boolean;
  /** This frame's gamepad (`frame.input.pad`), before anything reads; null with none connected. */
  feedPad(pad: GamepadFrame | null): void;
  /** A gamepad is connected: the thumb buttons step aside. */
  readonly padConnected: boolean;
  /** True once per press of the pad's Start, and of its B. */
  takeStart(): boolean;
  takeBack(): boolean;
  /**
   * **A mouse has one button and no thumbs**, so held down it calls her: she
   * walks to the pointer, and hops and floats up to it when it is above her.
   * Told each frame where her feet are, in client pixels, and how far above
   * them the pointer must be to be "up".
   */
  comeToMouse(feetX: number, feetY: number, above: number, dt: number): void;
  /** Forgets every press not yet read (on leaving the pause menu, so the A that resumed does not jump). */
  clearPresses(): void;
  /** Wires the left/right pad: the half of it a thumb is on is the way she walks. */
  attachPad(element: HTMLElement): void;
  attachButton(element: HTMLElement, role: ButtonRole): void;
  dispose(): void;
}

/** `hands`: with two players, only her own keys and a press in her own part of the screen (`core/input/heldStick.ts`). */
export function createControls(touch: boolean, hands?: PlayerHands): KeebControls {
  const keyboard = hands?.keyboard ?? true;
  const keys = new Set<string>();
  let confirmQueued = false;
  let stepQueued = 0;
  let touchSeen = touch;
  /**
   * A press is latched until the next {@link KeebControls.read}, so a tap
   * shorter than a frame still jumps: down and up between two frames would
   * otherwise never be seen held.
   */
  let jumpLatch = false;
  let actionLatch = false;
  let dropLatch = false;
  let downLatch = false;
  /** The gamepad as last fed, and the frame before it, for its presses. */
  interface PadHeld {
    readonly move: number;
    readonly jump: boolean;
    readonly action: boolean;
    readonly drop: boolean;
    readonly down: boolean;
    readonly start: boolean;
    readonly back: boolean;
  }
  const PAD_IDLE: PadHeld = { move: 0, jump: false, action: false, drop: false, down: false, start: false, back: false };
  let startQueued = false;
  let backQueued = false;
  let pad: PadHeld | null = null;
  let padPrevious: PadHeld = PAD_IDLE;
  /** pointerId → where each thumb on the pad is: -1 left, 1 right, 0 on ▼. */
  const padPointers = new Map<number, number>();
  const buttonPointers: Record<ButtonRole, Set<number>> = { jump: new Set(), action: new Set(), drop: new Set() };
  const cleanups: (() => void)[] = [];
  /** The mouse, held down over the game rather than on a button. */
  let mouseHeld = false;
  let mouseX = 0;
  let mouseY = 0;
  let mouseMove = 0;
  let mouseJump = false;
  let mouseHopFor = 0;

  const onKeyDown = (event: KeyboardEvent): void => {
    // The other child's keyboard is not hers.
    if (!keyboard) return;
    const code = event.code;
    const ours =
      LEFT_KEYS.has(code) ||
      RIGHT_KEYS.has(code) ||
      JUMP_KEYS.has(code) ||
      ACTION_KEYS.has(code) ||
      DOWN_KEYS.has(code) ||
      DROP_KEYS.has(code) ||
      code === 'Enter';
    if (!ours) return;
    // Arrows and Space scroll the page; nothing scrolls under a game.
    event.preventDefault();
    if (event.repeat) return;
    keys.add(code);
    if (JUMP_KEYS.has(code)) jumpLatch = true;
    if (ACTION_KEYS.has(code)) actionLatch = true;
    if (DROP_KEYS.has(code)) dropLatch = true;
    if (DOWN_KEYS.has(code)) downLatch = true;
    if (CONFIRM_KEYS.has(code)) confirmQueued = true;
    if (LEFT_KEYS.has(code)) stepQueued = -1;
    if (RIGHT_KEYS.has(code)) stepQueued = 1;
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    keys.delete(event.code);
  };
  /** A lost focus lets go of everything: a child must not be left walking. */
  const onBlur = (): void => {
    keys.clear();
    padPointers.clear();
    buttonPointers.jump.clear();
    buttonPointers.action.clear();
    buttonPointers.drop.clear();
    mouseHeld = false;
  };
  // Not in the capture phase: a press on a button or a card stops before it gets here.
  const onMouse = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') return;
    mouseX = event.clientX;
    mouseY = event.clientY;
    if (event.type === 'pointerdown' && event.button === 0) mouseHeld = inHands(hands, event);
    else if (event.type !== 'pointermove') mouseHeld = false;
  };
  const MOUSE_EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const;
  for (const type of MOUSE_EVENTS) window.addEventListener(type, onMouse);
  cleanups.push(() => {
    for (const type of MOUSE_EVENTS) window.removeEventListener(type, onMouse);
  });
  window.addEventListener('keydown', onKeyDown, { capture: true });
  window.addEventListener('keyup', onKeyUp, { capture: true });
  window.addEventListener('blur', onBlur);
  cleanups.push(() => {
    window.removeEventListener('keydown', onKeyDown, { capture: true });
    window.removeEventListener('keyup', onKeyUp, { capture: true });
    window.removeEventListener('blur', onBlur);
  });

  /**
   * Presses on our buttons stop here: the framework's layer underneath takes
   * pointer capture on every press, which would steal this pointer's `up`.
   */
  function claim(element: HTMLElement, event: PointerEvent): void {
    event.preventDefault();
    event.stopPropagation();
    touchSeen = touchSeen || event.pointerType === 'touch';
    try {
      element.setPointerCapture(event.pointerId);
    } catch {
      // Already gone; nothing to hold.
    }
  }

  function listen(element: HTMLElement, type: string, handler: (event: PointerEvent) => void): void {
    const wrapped = (event: Event): void => handler(event as PointerEvent);
    element.addEventListener(type, wrapped);
    cleanups.push(() => element.removeEventListener(type, wrapped));
  }

  function axis(): number {
    let move = 0;
    for (const code of keys) {
      if (LEFT_KEYS.has(code)) move -= 1;
      if (RIGHT_KEYS.has(code)) move += 1;
    }
    for (const direction of padPointers.values()) move += direction;
    if (pad) move += pad.move;
    move += mouseMove;
    return Math.max(-1, Math.min(1, move));
  }

  function padDown(): boolean {
    for (const direction of padPointers.values()) if (direction === 0) return true;
    return false;
  }

  function anyKey(set: ReadonlySet<string>): boolean {
    for (const code of keys) if (set.has(code)) return true;
    return false;
  }

  return {
    read(): KeebInput {
      const input = {
        move: axis(),
        jump: jumpLatch || anyKey(JUMP_KEYS) || buttonPointers.jump.size > 0 || (pad?.jump ?? false) || mouseJump,
        action: actionLatch || anyKey(ACTION_KEYS) || buttonPointers.action.size > 0 || (pad?.action ?? false),
        drop: dropLatch || anyKey(DROP_KEYS) || buttonPointers.drop.size > 0 || (pad?.drop ?? false),
        down: downLatch || anyKey(DOWN_KEYS) || padDown() || (pad?.down ?? false),
      };
      jumpLatch = false;
      actionLatch = false;
      dropLatch = false;
      downLatch = false;
      return input;
    },

    takeConfirm(): boolean {
      const queued = confirmQueued;
      confirmQueued = false;
      return queued;
    },

    takeStep(): number {
      const queued = stepQueued;
      stepQueued = 0;
      return queued;
    },

    get touchSeen(): boolean {
      return touchSeen;
    },

    feedPad(frame: GamepadFrame | null): void {
      if (!frame) {
        pad = null;
        padPrevious = PAD_IDLE;
        return;
      }
      const now: PadHeld = {
        move: Math.abs(frame.x) >= PAD_TILT ? Math.sign(frame.x) : 0,
        jump: frame.held.has('jump'),
        action: frame.held.has('interactSecond'),
        drop: frame.held.has('photo'),
        down: frame.y <= -PAD_TILT,
        // Start (the park's 'inventory') and RB (its 'menu') both pause.
        start: frame.held.has('menu') || frame.held.has('inventory'),
        back: frame.held.has('cancel'),
      };
      if (now.start && !padPrevious.start) startQueued = true;
      if (now.back && !padPrevious.back) backQueued = true;
      // A press is latched like a key's, so one shorter than a step is still seen.
      if (now.jump && !padPrevious.jump) {
        jumpLatch = true;
        confirmQueued = true;
      }
      if (now.action && !padPrevious.action) actionLatch = true;
      if (now.drop && !padPrevious.drop) dropLatch = true;
      if (now.down && !padPrevious.down) downLatch = true;
      if (now.move !== 0 && now.move !== padPrevious.move) stepQueued = now.move;
      pad = now;
      padPrevious = now;
    },

    comeToMouse(feetX: number, feetY: number, above: number, dt: number): void {
      const dx = mouseX - feetX;
      mouseMove = mouseHeld && Math.abs(dx) > MOUSE_NEAR ? Math.sign(dx) : 0;
      if (mouseHeld && feetY - mouseY > above) {
        mouseJump = mouseHopFor < MOUSE_HOP_HELD;
        mouseHopFor = (mouseHopFor + dt) % MOUSE_HOP_EVERY;
      } else {
        mouseJump = false;
        mouseHopFor = 0;
      }
    },

    get padConnected(): boolean {
      return pad !== null;
    },

    takeStart(): boolean {
      const queued = startQueued;
      startQueued = false;
      return queued;
    },

    takeBack(): boolean {
      const queued = backQueued;
      backQueued = false;
      return queued;
    },

    clearPresses(): void {
      jumpLatch = false;
      actionLatch = false;
      dropLatch = false;
      downLatch = false;
      confirmQueued = false;
      stepQueued = 0;
      startQueued = false;
      backQueued = false;
    },

    attachPad(element: HTMLElement): void {
      // The ▼ key, if the pad has one (`data-dir="down"`): a thumb on it is
      // Down, and a thumb anywhere else on the pad walks by which half it is in.
      const downKey = element.querySelector<HTMLElement>('[data-dir="down"]');
      const directionAt = (event: PointerEvent): number => {
        if (downKey) {
          const down = downKey.getBoundingClientRect();
          if (event.clientY >= down.top) return 0;
        }
        const box = element.getBoundingClientRect();
        return event.clientX < box.left + box.width / 2 ? -1 : 1;
      };
      const mark = (): void => {
        let left = false;
        let right = false;
        let down = false;
        for (const direction of padPointers.values()) {
          if (direction < 0) left = true;
          else if (direction > 0) right = true;
          else down = true;
        }
        element.dataset.left = left ? 'true' : 'false';
        element.dataset.right = right ? 'true' : 'false';
        element.dataset.down = down ? 'true' : 'false';
      };
      listen(element, 'pointerdown', (event) => {
        claim(element, event);
        const direction = directionAt(event);
        padPointers.set(event.pointerId, direction);
        if (direction === 0) downLatch = true;
        else stepQueued = direction;
        mark();
      });
      listen(element, 'pointermove', (event) => {
        if (!padPointers.has(event.pointerId)) return;
        const direction = directionAt(event);
        if (direction === 0 && padPointers.get(event.pointerId) !== 0) downLatch = true;
        padPointers.set(event.pointerId, direction);
        mark();
      });
      const release = (event: PointerEvent): void => {
        padPointers.delete(event.pointerId);
        mark();
      };
      listen(element, 'pointerup', release);
      listen(element, 'pointercancel', release);
      listen(element, 'lostpointercapture', release);
    },

    attachButton(element: HTMLElement, role: ButtonRole): void {
      const pointers = buttonPointers[role];
      listen(element, 'pointerdown', (event) => {
        claim(element, event);
        pointers.add(event.pointerId);
        if (role === 'jump') {
          confirmQueued = true;
          jumpLatch = true;
        } else if (role === 'action') {
          actionLatch = true;
        } else {
          dropLatch = true;
        }
        element.dataset.held = 'true';
      });
      const release = (event: PointerEvent): void => {
        pointers.delete(event.pointerId);
        element.dataset.held = pointers.size > 0 ? 'true' : 'false';
      };
      listen(element, 'pointerup', release);
      listen(element, 'pointercancel', release);
      listen(element, 'lostpointercapture', release);
    },

    dispose(): void {
      for (const cleanup of cleanups) cleanup();
      cleanups.length = 0;
      keys.clear();
    },
  };
}
