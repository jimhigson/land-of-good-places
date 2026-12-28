/**
 * **The Space Ferris Wheel's cars, as numbers**: what kinds there are, the room
 * inside every one, and how the wheel carries them. Data only, no `three`, so
 * `check:gondola-sightline` and `check:ferris-cars` read the very numbers the
 * cars are built from.
 *
 * **Car metres.** A car is drawn at the size it is ridden in: floor at `y = 0`,
 * axle along `X`, the window she faces at `-Z`. The wheel in the park draws the
 * same car {@link CAR_IN_PARK} times as big, and the ride draws the same wheel
 * at the size that makes the car whole ({@link RIDE_SCALE}).
 */

export const CAR_KINDS = ['rocket', 'saucer', 'planet', 'moon'] as const;
export type CarKind = (typeof CAR_KINDS)[number];

/** Eight cars: each kind twice, on opposite sides of the wheel. */
export const CAR_COUNT = 8;
export function carKindAt(index: number): CarKind {
  return CAR_KINDS[index % CAR_KINDS.length] as CarKind;
}

/** How big a car is drawn on the wheel in the park, and how much bigger the wheel is drawn for the ride. */
export const RIDE_SCALE = 1.35;
export const CAR_IN_PARK = 1 / RIDE_SCALE;

/** The bar each car hangs from, over its floor: car metres. */
export const CAR_PIVOT_Y = 2.95;

/** The round room every kind has: its glass wall at the height of her eye, and the glass floor. */
export const CAR_ROOM_RADIUS = 1.62;
export const CAR_FLOOR_RADIUS = 1.42;

// --- the two seat heights -------------------------------------------------------
//
// One decision (family, 27 July 2026: *"the pet should sit on a chair that is
// lower than the player's so it is easier to see above their head"*). The
// tallest pet on its cushion is 1.64 m, and her eye is a metre over her own
// cushion: 0.16 m of clear air over its head. `check:gondola-sightline` holds
// it to that.

/** Top of the pet's cushion, and where its chair stands. */
export const PET_CHAIR_SEAT_Y = 0.16;
export const PET_CHAIR_Z = -0.64;
/** Top of her cushion, and where its middle is. */
export const PLAYER_SEAT_Y = 0.8;
export const PLAYER_SEAT_Z = 0.95;
/** Her eye. Position only: the look-around is `RideCamera`'s. */
export const GONDOLA_EYE = Object.freeze({ x: 0, y: 1.8, z: 0.78 });

/** Each kind's window: its foot and its head, over the floor. Glass all the way round between them. */
export const CAR_WINDOW: Readonly<Record<CarKind, { readonly sill: number; readonly head: number }>> = {
  rocket: { sill: 0.42, head: 2.6 },
  saucer: { sill: 0.62, head: 2.74 },
  planet: { sill: 0.5, head: 2.62 },
  moon: { sill: 0.3, head: 2.74 },
};
