import type { DeviceChoice, PlaySetup, Seat } from './playSetup';

/**
 * **Two markers on "Who's playing?"**: which card each child is on, and
 * whether she has said "this one is me".
 *
 * Jim, 1 January 2027: *"The character select would then be two markers for
 * which to choose"*, and *"slot selection should only exit in 2p mode when
 * both have chosen"*. The rules, all of them here and none in the screen
 * (`ui/TwoPlayerPicker.ts`), so they are tested with no browser:
 *
 * - The two are never on the same card. A marker that is pushed at the other
 *   child's card hops over it, or stays where it is.
 * - A child who has chosen does not move until she backs out.
 * - It goes on when both have chosen, and not before.
 *
 * Cards are counted from 0 along the rows, as they are drawn.
 */
export interface Markers {
  /** The card each marker is on: player one's, then player two's. */
  readonly at: readonly [number, number];
  /** Whether each has chosen the card she is on. */
  readonly ready: readonly [boolean, boolean];
}

const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

/**
 * Where the markers start. Player one on the game played last (or the first
 * saved one, or the first card), player two on the next saved game that is
 * not player one's, or else the first empty card: most families press their
 * button twice and are in.
 */
export function openMarkers(filled: readonly boolean[], last: number | null): Markers {
  const firstFilled = filled.indexOf(true);
  const one = last !== null && filled[last] ? last : Math.max(0, firstFilled);
  let two = filled.findIndex((has, card) => has && card !== one);
  if (two < 0) two = filled.findIndex((has, card) => !has && card !== one);
  if (two < 0) two = one === 0 ? 1 : 0;
  return { at: [one, two], ready: [false, false] };
}

function withAt(markers: Markers, seat: Seat, card: number): Markers {
  if (markers.at[seat] === card) return markers;
  return { at: seat === 0 ? [card, markers.at[1]] : [markers.at[0], card], ready: markers.ready };
}

function withReady(markers: Markers, seat: Seat, ready: boolean): Markers {
  if (markers.ready[seat] === ready) return markers;
  return { at: markers.at, ready: seat === 0 ? [ready, markers.ready[1]] : [markers.ready[0], ready] };
}

/**
 * `seat`'s marker pushed one step: `dx` along the row, `dy` down the rows, of
 * `cards` cards drawn `columns` to a row. It does not leave its row sideways,
 * does not wrap, and steps over the other child's card.
 */
export function moveMarker(markers: Markers, seat: Seat, dx: number, dy: number, cards: number, columns: number): Markers {
  if (markers.ready[seat] || (dx === 0 && dy === 0)) return markers;
  const taken = markers.at[other(seat)];
  const from = markers.at[seat];
  const perRow = Math.max(1, columns);
  const row = Math.floor(from / perRow);
  const step = dx !== 0 ? Math.sign(dx) : Math.sign(dy) * perRow;
  for (let card = from + step; ; card += step) {
    if (dx !== 0) {
      if (card < 0 || card >= cards || Math.floor(card / perRow) !== row) return markers;
    } else if (card < 0) {
      return markers;
    } else if (card >= cards) {
      // A short last row: down from above its gap lands on its last card.
      const lastCard = cards - 1;
      if (Math.floor(lastCard / perRow) <= Math.floor((card - step) / perRow) || lastCard === taken) return markers;
      return withAt(markers, seat, lastCard);
    }
    if (card !== taken) return withAt(markers, seat, card);
  }
}

/** `seat` says the card she is on is her. */
export function chooseCard(markers: Markers, seat: Seat): Markers {
  return withReady(markers, seat, true);
}

/** `seat` backs out of having chosen. The same markers if she had not: then back means leave the screen. */
export function unchooseCard(markers: Markers, seat: Seat): Markers {
  return withReady(markers, seat, false);
}

/**
 * `seat` pressed `card` itself, with the mouse or a finger. The other child's
 * card: nothing. Her own chosen card: she backs out. Any other: her marker
 * goes there and she has chosen it.
 */
export function pressCard(markers: Markers, seat: Seat, card: number): Markers {
  if (card === markers.at[other(seat)]) return markers;
  if (markers.ready[seat]) return card === markers.at[seat] ? withReady(markers, seat, false) : markers;
  return withReady(withAt(markers, seat, card), seat, true);
}

/** `seat` pointed at `card` without pressing it (the mouse over it): her marker goes there, unless she has chosen or it is the other child's. */
export function pointAtCard(markers: Markers, seat: Seat, card: number): Markers {
  if (markers.ready[seat] || card === markers.at[other(seat)]) return markers;
  return withAt(markers, seat, card);
}

export function bothReady(markers: Markers): boolean {
  return markers.ready[0] && markers.ready[1];
}

/** Whose go it is where the two take turns with one thing: the first who has not chosen, or null when both have. */
export function turnOf(markers: Markers): Seat | null {
  return !markers.ready[0] ? 0 : !markers.ready[1] ? 1 : null;
}

/** What a press with the mouse or a finger is, to {@link pointerSeat}. */
export type PointerKind = 'mouse' | 'touch';

/**
 * **Whose press a press on a card is.** The mouse is the child's who has the
 * mouse, which is always player one. A finger is the child's who has the
 * whole touch screen. Where they have **a half of the screen each**
 * (`sharedTouch`), this screen is not in halves, so they take turns: a press
 * on a chosen card is its owner backing out, and any other press is the go of
 * the first child who has not chosen, player one first.
 */
export function pointerSeat(setup: PlaySetup, markers: Markers, kind: PointerKind, card: number): Seat | null {
  const [one, two] = setup.devices;
  if (!two) return 0;
  const has = (choice: DeviceChoice): boolean => (kind === 'mouse' ? choice.mouse : choice.touch === 'whole');
  if (has(one)) return 0;
  if (has(two)) return 1;
  if (kind === 'touch' && (one.touch === 'first' || two.touch === 'second')) {
    for (const seat of [0, 1] as const) if (markers.ready[seat] && markers.at[seat] === card) return seat;
    return turnOf(markers);
  }
  // Nobody was given it: the mouse and the touch screen are player one's.
  return 0;
}
