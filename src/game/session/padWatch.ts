/**
 * **A controller that goes away while its child is playing, and comes back.**
 *
 * Jim, 1 Jan 2027, asked for the pad that drops out in play: the park stops
 * and says whose controller it is, and she has it back when it returns. With
 * two controllers it also has to be the right child's: the browser numbers
 * controllers as they wake, so two that went to sleep may come back with each
 * other's number.
 *
 * This is the rule, with no browser in it. Each child given a controller by
 * number has a seat here:
 *
 * - **Hers is there** while the controller at her number is the one she had
 *   (the same name, as the browser tells it).
 * - **Lost** when it is not, once she has had one. Her controls are then
 *   pointed at no controller at all, so another child's, arriving at her old
 *   number, never walks her.
 * - **Back** when the one she had is at her old number again; or when a
 *   controller nobody has presses a button, which is hers from then on,
 *   whatever its number. One that another waiting child had (by name) is
 *   left for that child.
 * - **Two of the same make, both gone**, cannot be told apart by name, and
 *   come back with either number. So neither is handed back by number: the
 *   card names one child and asks her to press a button on hers
 *   (`PadsInPlay`), and the controller that is pressed next is that child's,
 *   whatever its number; then the same for the other. Who is holding what
 *   is the one thing that does say whose it is.
 *
 * A child whose controller has never been seen (a link gave her a number
 * nothing is at) takes the first spare one to press a button, and nothing
 * stops for her.
 *
 * A child with whichever controller there is (`'first'`: one player's, and
 * player one's beside a keyboard child) is only watched: the machine finds
 * hers again by itself (`GamepadHub.first`).
 */

/** What of a child's controls the watch reads and sets (`InputSystem`). */
export interface PadSeatControls {
  readonly padSeat: number | 'first' | null;
  readonly gamepadConnected: boolean;
  /** Which of her devices she last used: a controller lying asleep while she plays with something else stops nothing. */
  readonly lastDevice: 'keyboard' | 'gamepad';
  givePad(index: number): void;
}

/** What of the machine's controllers the watch reads (`GamepadHub`). */
export interface PadsNow {
  readonly connected: readonly number[];
  pad(index: number): { readonly id?: string } | null;
  justPressed(index: number): boolean;
}

/** A number no controller has: where a lost child's controls are pointed. */
export const NO_PAD = -1;

interface Seat {
  readonly controls: PadSeatControls;
  /** The name of the controller she had; null until she has had one. */
  id: string | null;
  /** The number it had. */
  home: number;
  lost: boolean;
  /** It went while it was what she was playing with: the park stops for it. */
  missed: boolean;
}

export class PadWatch {
  private readonly seats: Seat[];

  constructor(players: readonly PadSeatControls[]) {
    this.seats = players.map((controls) => ({ controls, id: null, home: NO_PAD, lost: false, missed: false }));
  }

  /**
   * Once a frame, after every child's controls have been read. Answers the
   * first player whose controller went while she was playing with it and is
   * not back, or -1.
   */
  update(pads: PadsNow): number {
    const { seats } = this;
    for (const seat of seats) {
      const which = seat.controls.padSeat;
      if (which === null) continue;
      if (which === 'first') {
        // The machine's own latch finds hers again; only say while it is gone.
        const there = seat.controls.gamepadConnected;
        if (there) {
          seat.id = '';
          seat.lost = seat.missed = false;
        } else if (seat.id !== null && !seat.lost) {
          seat.lost = true;
          seat.missed = seat.controls.lastDevice === 'gamepad';
        }
        continue;
      }
      if (seat.lost) continue;
      const pad = pads.pad(which);
      if (pad && (seat.id === null || nameOf(pad) === seat.id)) {
        seat.id = nameOf(pad);
        seat.home = which;
      } else if (seat.id !== null) {
        seat.lost = true;
        seat.missed = seat.controls.lastDevice === 'gamepad';
        seat.controls.givePad(NO_PAD);
      }
    }

    // The one she had, back where it was. Not while another child is waiting for one of the same name: two of
    // the same make that went to sleep wake in any order, and the number says nothing of whose is whose.
    for (const seat of seats) {
      if (!seat.lost || seat.controls.padSeat === 'first' || this.wantedByAnother(seat.id ?? '', seat)) continue;
      const pad = pads.pad(seat.home);
      if (pad && nameOf(pad) === seat.id && !this.taken(seat.home)) this.give(seat, seat.home, seat.id);
    }
    // Or a spare one that presses a button: hers from now on. The child the park stopped for first (the one the
    // card names, and asks to press a button on hers), then the others.
    for (let pass = 0; pass < 2; pass += 1)
    for (const seat of seats) {
      const which = seat.controls.padSeat;
      if (which === null || which === 'first' || (pass === 0) !== (seat.lost && seat.missed)) continue;
      const waiting = seat.lost || (seat.id === null && pads.pad(which) === null);
      if (!waiting) continue;
      let pick = NO_PAD;
      for (const index of pads.connected) {
        if (!pads.justPressed(index) || this.taken(index)) continue;
        const name = nameOf(pads.pad(index)!);
        if (name === seat.id) {
          pick = index;
          break;
        }
        if (pick === NO_PAD && !this.wantedByAnother(name, seat)) pick = index;
      }
      if (pick !== NO_PAD) this.give(seat, pick, nameOf(pads.pad(pick)!));
    }

    for (let i = 0; i < seats.length; i += 1) if (seats[i]!.lost && seats[i]!.missed) return i;
    return -1;
  }

  /** Whether player `index`'s controller is away, stopped for or not. */
  lost(index: number): boolean {
    return this.seats[index]?.lost ?? false;
  }

  private give(seat: Seat, index: number, name: string): void {
    seat.controls.givePad(index);
    seat.id = name;
    seat.home = index;
    seat.lost = seat.missed = false;
  }

  /** A child who has her controller has this one. */
  private taken(index: number): boolean {
    for (const seat of this.seats) if (!seat.lost && seat.id !== null && seat.controls.padSeat === index) return true;
    return false;
  }

  /** Another child is waiting for a controller of this name, and `seat` is not. */
  private wantedByAnother(name: string, seat: Seat): boolean {
    for (const other of this.seats) if (other !== seat && other.lost && other.id === name) return true;
    return false;
  }
}

function nameOf(pad: { readonly id?: string }): string {
  return pad.id ?? '';
}
