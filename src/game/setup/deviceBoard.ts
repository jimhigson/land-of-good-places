import { moveDevice, ownerOf, twoPlayerDefault, withPresent, type Device, type DevicesPresent, type PlaySetup, type Seat } from './playSetup';

/**
 * **The device screen's state, with no screen in it** (`ui/DeviceScreen.ts`):
 * what there is, who has it, and what each thing a child can do changes.
 *
 * It opens on the default for what there is (`twoPlayerDefault`), and stays
 * on the default as controllers come and go until somebody moves something by
 * hand. After that a new thing goes to whoever has room for it, and nothing
 * she chose is undone. `setup` is null while two cannot play with what there
 * is: the screen then asks for a controller.
 */
export interface Board {
  readonly present: DevicesPresent;
  readonly setup: PlaySetup | null;
  /** Somebody has moved something: the default no longer follows what is plugged in. */
  readonly byHand: boolean;
}

/** One picture on the board. */
export interface Token {
  readonly device: Device;
  /** Whose it is; null for a spare controller. */
  readonly seat: Seat | null;
  /** It cannot go to the other player: the mouse and the touch screen, which are always player one's, and a thing there is nothing to swap for. */
  readonly fixed: boolean;
}

export function openBoard(present: DevicesPresent): Board {
  return { present, setup: twoPlayerDefault(present), byHand: false };
}

export function samePresent(a: DevicesPresent, b: DevicesPresent): boolean {
  return a.keyboard === b.keyboard && a.mouse === b.mouse && a.touch === b.touch && a.pads.length === b.pads.length && a.pads.every((index, at) => index === b.pads[at]);
}

/** Something was plugged in, woke up or went away. The same board back if nothing did. */
export function boardWithPresent(board: Board, present: DevicesPresent): Board {
  if (samePresent(board.present, present)) return board;
  if (!board.byHand || !board.setup) return openBoard(present);
  const setup = withPresent(board.setup, present);
  // Nothing of what she chose can be kept: start again from what there is.
  return setup ? { present, setup, byHand: true } : openBoard(present);
}

/** `device` is given to `to`. The same board back if that cannot be. */
export function boardMove(board: Board, device: Device, to: Seat): Board {
  if (!board.setup) return board;
  const setup = moveDevice(board.setup, device, to, board.present);
  return setup === board.setup ? board : { present: board.present, setup, byHand: true };
}

/** `device` goes to the other player: a tap on its picture. A spare controller goes to player two. */
export function boardHop(board: Board, device: Device): Board {
  if (!board.setup) return board;
  return boardMove(board, device, ownerOf(board.setup, device) === 1 ? 0 : 1);
}

/** The pictures to show, in a fixed order: the mouse, the touch screen, the keyboard, then each controller. */
export function tokensOf(board: Board): Token[] {
  const { present, setup } = board;
  const devices: Device[] = [];
  if (present.mouse) devices.push('mouse');
  if (present.touch) devices.push('touch');
  if (present.keyboard) devices.push('keyboard');
  devices.push(...present.pads);
  return devices.map((device) => ({ device, seat: setup ? ownerOf(setup, device) : null, fixed: boardHop(board, device) === board }));
}

/**
 * **Which way each thing was just pushed**: a stick or a d-pad held over is
 * one push, until it comes back to the middle.
 */
export class Pushes {
  private readonly was = new Map<Device, number>();

  /** -1 or 1 the frame `device` goes over to that side, else 0. `x` is where it is now, -1 to 1. */
  read(device: Device, x: number): -1 | 0 | 1 {
    const side = x <= -PUSH ? -1 : x >= PUSH ? 1 : 0;
    const before = this.was.get(device) ?? 0;
    this.was.set(device, side);
    return side !== before ? side : 0;
  }

  /** `device` went away: what it was doing is forgotten. */
  forget(device: Device): void {
    this.was.delete(device);
  }
}

/** How far over a stick counts as pushed: the same as a menu's (`Screens`). */
const PUSH = 0.5;
