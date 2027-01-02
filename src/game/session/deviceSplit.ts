import { playSetup } from '../setup/chosenPlaySetup';
import type { DeviceChoice, PlaySetup } from '../setup/playSetup';

/**
 * **Which of the machine's controls are whose**, as plain data: one entry a
 * local player, player one's first. It is what the start screen's device
 * page will hand the game; until there is one, a developer's link makes it
 * ({@link playersFromLink}).
 *
 * Jim, 1 Jan 2027: the mouse is always player one's. The keyboard can be
 * player two's, and is one player's whole keyboard.
 */
export interface PlayerDevices {
  /** The whole keyboard is hers. */
  readonly keyboard: boolean;
  /** The mouse is hers: only ever player one's. */
  readonly mouse: boolean;
  /** Her controller: the browser's index for it, `'first'` for whichever there is, or `false` for none. */
  readonly gamepad: number | 'first' | false;
  /**
   * Whether a finger on her own part of the screen is hers ({@link fingersAreHers}).
   * `false`: the glass is the other child's, and a finger on this child's half
   * is nobody's, as the mouse there is. Absent: hers, as it always was.
   */
  readonly touch?: boolean;
}

/** Whether a finger that lands in her picture walks her, and her hop button is on the screen to press. */
export function fingersAreHers(devices: PlayerDevices): boolean {
  return devices.touch !== false;
}

/**
 * Whether the glass is all she has: no keyboard, no mouse and no controller.
 * With two such children the screen is a half each and always split (Jim, 1 Jan
 * 2027: *"share the screen by touch, and then it is always split"*).
 */
export function touchAlone(devices: PlayerDevices): boolean {
  return fingersAreHers(devices) && !devices.keyboard && !devices.mouse && devices.gamepad === false;
}

/** One player with everything, as ever. */
export const EVERYTHING: PlayerDevices = { keyboard: true, mouse: true, gamepad: 'first' };

/** What the machine has to share out, as far as it can be known before anybody has pressed anything. */
export interface MachineControls {
  /** A mouse, or anything else that points without touching the glass. */
  readonly mouse: boolean;
  /** Controllers the browser knows of. It knows of none until a button on one has been pressed. */
  readonly gamepads: number;
}

/** What player two is to be given, as a link says it: `&p2=keyboard`, `pad0`, `pad1`, or `touch` for a half of the glass each. */
export type SecondPlayerAsks = 'keyboard' | 'pad0' | 'pad1' | 'touch';

/**
 * Two players' controls. With nothing asked: player two has the keyboard
 * where player one has a mouse or a controller to play with, and the second
 * controller otherwise.
 */
export function splitForTwo(machine: MachineControls, asked: SecondPlayerAsks | null = null): readonly [PlayerDevices, PlayerDevices] {
  const second = asked ?? (machine.mouse || machine.gamepads > 0 ? 'keyboard' : 'pad1');
  if (second === 'touch') {
    // A half of the glass each. Player one keeps whatever else there is, so a developer's desk can still work her.
    return [
      { keyboard: true, mouse: true, gamepad: 'first', touch: true },
      { keyboard: false, mouse: false, gamepad: false, touch: true },
    ];
  }
  if (second === 'keyboard') {
    return [
      { keyboard: false, mouse: true, gamepad: 'first', touch: true },
      { keyboard: true, mouse: false, gamepad: false, touch: false },
    ];
  }
  // A controller each where there are two; the keyboard stays player one's.
  const hers = second === 'pad0' ? 0 : 1;
  return [
    { keyboard: true, mouse: true, gamepad: 1 - hers, touch: true },
    { keyboard: false, mouse: false, gamepad: hers, touch: false },
  ];
}

/**
 * **`players=2`: a second child, by a developer's link**, like `views=2` and
 * `perf=1`. `&p2=keyboard|pad0|pad1` says what she plays with. Null for one
 * player, which is every link without it.
 */
export function playersFromLink(search: string, machine: MachineControls): readonly PlayerDevices[] | null {
  const params = new URLSearchParams(search);
  if (params.get('players') !== '2') return null;
  const p2 = params.get('p2');
  return splitForTwo(machine, p2 === 'keyboard' || p2 === 'pad0' || p2 === 'pad1' || p2 === 'touch' ? p2 : null);
}

/** What this machine has, asked of the browser. */
export function machineControls(): MachineControls {
  const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
  let gamepads = 0;
  for (const pad of pads) if (pad) gamepads += 1;
  const mouse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(any-pointer: fine)').matches;
  return { mouse, gamepads };
}

/**
 * What the start screen's device page chose (`game/setup/playSetup.ts`), as
 * the game takes it. Null for one player. Whose a finger is goes by the half
 * it lands in, for a child who has any of the glass (`touch`): all of it is
 * player one's until the two share it, and then a half each.
 */
export function playersFromSetup(setup: PlaySetup): readonly [PlayerDevices, PlayerDevices] | null {
  const second = setup.devices[1];
  if (setup.players !== 2 || !second) return null;
  const hers = (choice: DeviceChoice): PlayerDevices => ({ keyboard: choice.keyboard, mouse: choice.mouse, gamepad: choice.gamepad ?? false, touch: choice.touch !== null });
  return [hers(setup.devices[0]), hers(second)];
}

/**
 * **Who is playing on this page**: the players the game was handed, else a
 * developer's link's, else the start screen's. Null for one player. The one
 * answer for the game and for the cat bus's ride in, which is drawn before
 * there is a game.
 */
export function playersChosen(given?: readonly PlayerDevices[]): readonly PlayerDevices[] | null {
  return given ?? playersFromLink(location.search, machineControls()) ?? playersFromSetup(playSetup());
}
