import type { InputSystemOptions } from '../../core/input/InputSystem';

/**
 * **Who is playing, and with what**: what the start screen and the device
 * screen hand to the game (`ui/StartScreen.ts`, `ui/DeviceScreen.ts`).
 *
 * Jim, 1 January 2027: *"Selecting multi-player is a matter of pressing a one
 * player start or two player start before the character select screen, after
 * which users can be assigned to keyboard, mouse, or controller."* And the
 * rules everything below keeps:
 *
 * - *"Mouse always controls player one, but we should make it possible for
 *   keyboard to control player 2."*
 * - *"On a computer with only keyboard and controller those options are
 *   default."*
 * - *"If on a phone with no paired controllers, it should ask to pair a
 *   controller to use multiplayer"*, and with none *"must be split all the
 *   time"*: each child has a half of the screen for her fingers.
 *
 * Plain data and plain functions, with no browser in them: the screens ask
 * these what to show, and the game reads what was chosen from
 * `chosenPlaySetup.ts`.
 */

/** How much of the touch screen is hers: all of it, or the half her view is in (`first` is player one's). */
export type TouchShare = 'whole' | 'first' | 'second';

/** What one player plays with. */
export interface DeviceChoice {
  readonly keyboard: boolean;
  readonly mouse: boolean;
  /** Her controller, by the browser's index for it; `'first'` is whichever there is, for one player alone. */
  readonly gamepad: number | 'first' | null;
  readonly touch: TouchShare | null;
}

export interface PlaySetup {
  readonly players: 1 | 2;
  /** Player one's, then player two's when there are two. */
  readonly devices: readonly [DeviceChoice, DeviceChoice?];
}

/** What there is on this machine to give out. */
export interface DevicesPresent {
  readonly keyboard: boolean;
  readonly mouse: boolean;
  readonly touch: boolean;
  /** The controllers, by the browser's index, lowest first. */
  readonly pads: readonly number[];
}

/** One thing that can be given to a player: a controller is its index. */
export type Device = 'keyboard' | 'mouse' | 'touch' | number;

/** Player one or player two. */
export type Seat = 0 | 1;

const NOTHING: DeviceChoice = { keyboard: false, mouse: false, gamepad: null, touch: null };

/** One player has everything, as the game has always been. */
export const ONE_PLAYER: PlaySetup = {
  players: 1,
  devices: [{ keyboard: true, mouse: true, gamepad: 'first', touch: 'whole' }],
};

const two = (one: DeviceChoice, other: DeviceChoice): PlaySetup => ({ players: 2, devices: [one, other] });

/** Has she anything to play with? */
export function hasDevice(choice: DeviceChoice): boolean {
  return choice.keyboard || choice.mouse || choice.gamepad !== null || choice.touch !== null;
}

/**
 * **Two players, given out the way Jim said**, or null where two cannot play
 * with what there is: the screen then asks for a controller.
 *
 * - two controllers: one each;
 * - one controller: player one has the keyboard, the mouse and the screen,
 *   player two the controller;
 * - none, with a mouse (or a touch screen) and a keyboard: player one the
 *   mouse, player two the keyboard;
 * - none, and one thing only (a phone, a keyboard alone): null.
 *
 * The mouse and the touch screen are always player one's here. Sharing the
 * screen by halves is {@link sharedTouch}, and is only ever asked for.
 */
export function twoPlayerDefault(present: DevicesPresent): PlaySetup | null {
  const [first, second] = present.pads;
  const touch = present.touch ? 'whole' : null;
  const desk: DeviceChoice = { keyboard: present.keyboard, mouse: present.mouse, gamepad: null, touch };
  if (first !== undefined && second !== undefined) return two({ ...desk, gamepad: first }, { ...NOTHING, gamepad: second });
  if (first !== undefined) return hasDevice(desk) ? two(desk, { ...NOTHING, gamepad: first }) : null;
  if (!present.keyboard || !(present.mouse || present.touch)) return null;
  return two({ ...desk, keyboard: false }, { ...NOTHING, keyboard: true });
}

/** A touch screen with a half each: player one's fingers in the first half, player two's in the second. Null with no touch screen. */
export function sharedTouch(present: DevicesPresent): PlaySetup | null {
  if (!present.touch) return null;
  return two({ ...NOTHING, mouse: present.mouse, touch: 'first' }, { ...NOTHING, touch: 'second' });
}

/** What is wrong with a setup, in the order found. */
export type SetupProblem =
  | 'wrong number of players'
  | 'the mouse is not player one’s'
  | 'the keyboard is given twice'
  | 'a controller is given twice'
  | 'any controller is only for one player'
  | 'the touch screen is given twice'
  | 'a half of the screen is only for two players'
  | 'a player has nothing to play with';

/**
 * Everything wrong with `setup`; none is a setup the game can start.
 *
 * The rules: the mouse is only ever player one's; nothing is given to both;
 * each player has something. A touch screen is one player's whole, or a half
 * each, player one's the first.
 */
export function setupProblems(setup: PlaySetup): SetupProblem[] {
  const problems: SetupProblem[] = [];
  const [one, other] = setup.devices;
  if ((setup.players === 2) !== (other !== undefined)) problems.push('wrong number of players');
  if (!other) {
    if (one.touch === 'first' || one.touch === 'second') problems.push('a half of the screen is only for two players');
    if (!hasDevice(one)) problems.push('a player has nothing to play with');
    return problems;
  }
  if (other.mouse) problems.push('the mouse is not player one’s');
  if (one.keyboard && other.keyboard) problems.push('the keyboard is given twice');
  if (one.gamepad === 'first' || other.gamepad === 'first') problems.push('any controller is only for one player');
  else if (one.gamepad !== null && one.gamepad === other.gamepad) problems.push('a controller is given twice');
  const halves = one.touch === 'first' && other.touch === 'second';
  const alone = (one.touch === 'whole' && other.touch === null) || (one.touch === null && other.touch === 'whole');
  if ((one.touch !== null || other.touch !== null) && !halves && !alone) problems.push('the touch screen is given twice');
  if (!hasDevice(one) || !hasDevice(other)) problems.push('a player has nothing to play with');
  return problems;
}

export function isValidSetup(setup: PlaySetup): boolean {
  return setupProblems(setup).length === 0;
}

/** Whose `device` is, or null for nobody's: a spare controller, or something that is not there. */
export function ownerOf(setup: PlaySetup, device: Device): Seat | null {
  for (const seat of [0, 1] as const) {
    const choice = setup.devices[seat];
    if (!choice) continue;
    const hers = typeof device === 'number' ? choice.gamepad === device || choice.gamepad === 'first' : device === 'touch' ? choice.touch !== null : choice[device];
    if (hers) return seat;
  }
  return null;
}

/** Can `device` be given to the other player at all? The mouse and the touch screen stay player one's. */
export function isMovable(device: Device): boolean {
  return device === 'keyboard' || typeof device === 'number';
}

/** Is `device` there to be given? */
export function isPresent(present: DevicesPresent, device: Device): boolean {
  return typeof device === 'number' ? present.pads.includes(device) : present[device];
}

function withDevice(choice: DeviceChoice, device: Device, has: boolean): DeviceChoice {
  if (typeof device === 'number') return has ? { ...choice, gamepad: device } : choice.gamepad === device ? { ...choice, gamepad: null } : choice;
  if (device === 'touch') return { ...choice, touch: has ? 'whole' : null };
  return { ...choice, [device]: has };
}

/**
 * **Gives `device` to `to`**, for two players, and keeps the setup one that
 * can start:
 *
 * - a controller given to a player who has one swaps the two;
 * - a player left with nothing is given something back: the keyboard for a
 *   controller, the other's controller for the keyboard, else a spare
 *   controller;
 * - where nothing can be given back, for the mouse and the touch screen, and
 *   for a thing that is not there, nothing changes and the same setup comes back.
 */
export function moveDevice(setup: PlaySetup, device: Device, to: Seat, present: DevicesPresent): PlaySetup {
  const [one, other] = setup.devices;
  if (!other || !isMovable(device) || !isPresent(present, device)) return setup;
  const from = ownerOf(setup, device);
  if (from === to) return setup;
  const seats: [DeviceChoice, DeviceChoice] = [one, other];
  const displaced = typeof device === 'number' ? seats[to].gamepad : null;
  if (from !== null) seats[from] = withDevice(seats[from], device, false);
  seats[to] = withDevice(seats[to], device, true);
  // The controller she had there goes to whoever gave this one.
  if (from !== null && typeof displaced === 'number') seats[from] = withDevice(seats[from], displaced, true);
  if (from !== null && !hasDevice(seats[from])) {
    if (device !== 'keyboard' && seats[to].keyboard) {
      seats[to] = withDevice(seats[to], 'keyboard', false);
      seats[from] = withDevice(seats[from], 'keyboard', true);
    } else if (device === 'keyboard' && typeof seats[to].gamepad === 'number') {
      const pad = seats[to].gamepad;
      seats[to] = withDevice(seats[to], pad, false);
      seats[from] = withDevice(seats[from], pad, true);
    } else {
      const spare = present.pads.find((index) => index !== seats[0].gamepad && index !== seats[1].gamepad);
      if (spare === undefined) return setup;
      seats[from] = withDevice(seats[from], spare, true);
    }
  }
  return two(seats[0], seats[1]);
}

/**
 * **A setup for two after something was plugged in or taken away.** What is
 * gone is taken from whoever had it. What is new goes to a player with
 * nothing, else to one with no controller (a controller) or to player one
 * (anything else). A player left with nothing is given the other's keyboard.
 * Null when somebody still has nothing: two cannot play with what there is.
 */
export function withPresent(setup: PlaySetup, present: DevicesPresent): PlaySetup | null {
  const [one, other] = setup.devices;
  if (!other) return setup;
  const seats: [DeviceChoice, DeviceChoice] = [one, other];
  const halves = one.touch === 'first' && other.touch === 'second' && present.touch;
  for (const seat of [0, 1] as const) {
    const choice = seats[seat];
    seats[seat] = {
      keyboard: choice.keyboard && present.keyboard,
      mouse: choice.mouse && present.mouse,
      gamepad: typeof choice.gamepad === 'number' && present.pads.includes(choice.gamepad) ? choice.gamepad : null,
      touch: present.touch ? choice.touch : null,
    };
  }
  if (present.mouse) seats[0] = { ...seats[0], mouse: true };
  if (!halves) {
    seats[0] = { ...seats[0], touch: present.touch ? 'whole' : null };
    seats[1] = { ...seats[1], touch: null };
  }
  const empty = (): Seat | null => (!hasDevice(seats[1]) ? 1 : !hasDevice(seats[0]) ? 0 : null);
  if (present.keyboard && !seats[0].keyboard && !seats[1].keyboard) {
    const to = empty() ?? 0;
    seats[to] = { ...seats[to], keyboard: true };
  }
  for (const index of present.pads) {
    if (seats[0].gamepad === index || seats[1].gamepad === index) continue;
    const to = empty() ?? (seats[1].gamepad === null ? 1 : seats[0].gamepad === null ? 0 : null);
    if (to !== null && seats[to].gamepad === null) seats[to] = { ...seats[to], gamepad: index };
  }
  const bare = empty();
  if (bare !== null) {
    const full: Seat = bare === 0 ? 1 : 0;
    const rich = seats[full];
    if (rich.keyboard && (rich.mouse || rich.gamepad !== null || rich.touch !== null)) {
      seats[full] = { ...rich, keyboard: false };
      seats[bare] = { ...seats[bare], keyboard: true };
    }
  }
  const next = two(seats[0], seats[1]);
  return isValidSetup(next) ? next : null;
}

/**
 * **Every way two can play with what there is**, the default first: what the
 * device screen lets them reach by moving things. The mouse and the touch
 * screen are player one's in all of them, and a controller is left spare only
 * when both players have one.
 */
export function twoPlayerChoices(present: DevicesPresent): PlaySetup[] {
  const first = twoPlayerDefault(present);
  if (!first) return [];
  const desk: DeviceChoice = { ...NOTHING, mouse: present.mouse, touch: present.touch ? 'whole' : null };
  const pads: (number | null)[] = [null, ...present.pads];
  const all: PlaySetup[] = [first];
  const same = JSON.stringify(first);
  for (const keyboard of present.keyboard ? ([0, 1] as const) : [null]) {
    for (const padOne of pads) {
      for (const padTwo of pads) {
        if (padOne !== null && padOne === padTwo) continue;
        // A controller is spare only when both have one.
        if ((padOne === null || padTwo === null) && present.pads.some((index) => index !== padOne && index !== padTwo)) continue;
        const setup = two({ ...desk, keyboard: keyboard === 0, gamepad: padOne }, { ...NOTHING, keyboard: keyboard === 1, gamepad: padTwo });
        if (isValidSetup(setup) && JSON.stringify(setup) !== same) all.push(setup);
      }
    }
  }
  return all;
}

/**
 * **What of the hardware is hers**, as `new InputSystem({ devices, ... })`
 * takes it. The touch screen is not in it: whose a finger is goes by which
 * view it lands in (`PointerControls`' `viewOf`), from {@link DeviceChoice.touch}.
 */
export function controlsOf(choice: DeviceChoice): Required<Pick<InputSystemOptions, 'keyboard' | 'mouse' | 'gamepad'>> {
  return { keyboard: choice.keyboard, mouse: choice.mouse, gamepad: choice.gamepad ?? false };
}

/** A setup read back from somewhere it was kept, or null if it is not one the game can start. */
export function readSetup(value: unknown): PlaySetup | null {
  const raw = value as { players?: unknown; devices?: unknown } | null;
  if (!raw || (raw.players !== 1 && raw.players !== 2) || !Array.isArray(raw.devices)) return null;
  const choices: DeviceChoice[] = [];
  for (const each of raw.devices as unknown[]) {
    const choice = each as Partial<Record<keyof DeviceChoice, unknown>> | null;
    if (!choice || typeof choice.keyboard !== 'boolean' || typeof choice.mouse !== 'boolean') return null;
    const gamepad = choice.gamepad;
    if (gamepad !== null && gamepad !== 'first' && !(typeof gamepad === 'number' && Number.isInteger(gamepad) && gamepad >= 0)) return null;
    const touch = choice.touch;
    if (touch !== null && touch !== 'whole' && touch !== 'first' && touch !== 'second') return null;
    choices.push({ keyboard: choice.keyboard, mouse: choice.mouse, gamepad, touch });
  }
  const [one, other, more] = choices;
  if (!one || more) return null;
  const setup: PlaySetup = { players: raw.players, devices: other ? [one, other] : [one] };
  return isValidSetup(setup) ? setup : null;
}
