import { machineDevices } from '../../core/input/devices/machineDevices';
import { InputSystem } from '../../core/input/InputSystem';
import { Screens } from '../../core/input/Screens';
import { controlsOf, type DeviceChoice, type PlaySetup, type Seat } from './playSetup';

/**
 * **Each child's own controls, before there is a park**: for "Who's
 * playing?" with two markers and for two creators side by side.
 *
 * The screens before the park are worked by one set of controls that hears
 * everything (`core/input/screenLoop.ts`). With two children that is no use:
 * each marker, and each creator, must answer to its own child's things only
 * (Jim, 1 January 2027: *"Mouse always controls player one"*, and the
 * keyboard can be player two's). So each child has controls made from what
 * the device screen gave her ({@link controlsOf}), reading the machine's one
 * set of hardware (`machineDevices`), and a {@link Screens} of her own for a
 * screen of buttons in her half.
 *
 * Nothing of theirs is in the game's own `screens`, so the loop that works
 * those finds nothing open and does nothing meanwhile.
 */
export interface SeatControls {
  readonly seat: Seat;
  readonly choice: DeviceChoice;
  readonly input: InputSystem;
  /** Screens of buttons that only she works. */
  readonly screens: Screens;
}

export interface SeatFrame {
  /** Seconds since the frame before. */
  readonly dt: number;
  /** Whether each child pressed her use button this frame. */
  readonly used: readonly [boolean, boolean];
}

export interface BothSeats {
  readonly seats: readonly [SeatControls, SeatControls];
  /** Called once a frame, after both children's controls are read. Returns the way to stop. */
  eachFrame(listener: (frame: SeatFrame) => void): () => void;
  close(): void;
}

/** Null unless `setup` is two players. */
export function openSeats(setup: PlaySetup): BothSeats | null {
  const [one, two] = setup.devices;
  if (setup.players !== 2 || !two) return null;
  // The browser's one focus goes with the keyboard; with no keyboard given out, with player one.
  const focusSeat: Seat = two.keyboard && !one.keyboard ? 1 : 0;
  const make = (seat: Seat, choice: DeviceChoice): SeatControls & { readonly owner: ReturnType<Screens['owner']> } => {
    const input = new InputSystem({ devices: machineDevices, ...controlsOf(choice) });
    input.attach();
    // What is held as these open was for the screen before.
    input.update();
    input.takeInteractPress();
    const screens = new Screens({ focus: seat === focusSeat });
    return { seat, choice, input, screens, owner: screens.owner(false) };
  };
  const seats = [make(0, one), make(1, two)] as const;
  const listeners = new Set<(frame: SeatFrame) => void>();
  let frame = 0;
  let last = performance.now();
  let closed = false;
  const tick = (now: number): void => {
    if (closed) return;
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    const used: [boolean, boolean] = [false, false];
    for (const each of seats) {
      each.input.update();
      const pressed = each.input.takeInteractPress();
      used[each.seat] = pressed || each.input.justPressed('jump');
      // A screen of buttons of hers, if one is open: as `screenLoop` works the game's.
      if (each.owner.control(each.input, dt) && pressed) each.screens.press();
    }
    for (const listener of [...listeners]) listener({ dt, used });
  };
  frame = requestAnimationFrame(tick);
  return {
    seats,
    eachFrame: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close: () => {
      if (closed) return;
      closed = true;
      cancelAnimationFrame(frame);
      listeners.clear();
      for (const each of seats) each.input.detach();
    },
  };
}

/** What a press with the mouse or a finger is called here. */
export function pointerKind(pointerType: string): 'mouse' | 'touch' {
  return pointerType === 'touch' || pointerType === 'pen' ? 'touch' : 'mouse';
}

/**
 * Whether a press of `kind` inside `seat`'s own half is hers: the mouse is
 * the child's who has it; a finger is hers with the whole touch screen or
 * with a half each (it landed in her half). Where nobody was given the thing,
 * it is player one's.
 */
export function ownsPointer(setup: PlaySetup, seat: Seat, kind: 'mouse' | 'touch'): boolean {
  const [one, two] = setup.devices;
  if (!two) return seat === 0;
  const has = (choice: DeviceChoice): boolean => (kind === 'mouse' ? choice.mouse : choice.touch !== null);
  if (has(seat === 0 ? one : two)) return true;
  return seat === 0 && !has(two);
}
