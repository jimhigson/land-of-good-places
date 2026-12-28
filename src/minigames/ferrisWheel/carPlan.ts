/**
 * **The Space Ferris Wheel's cars, as numbers**: what kinds there are, the room
 * inside every one, and how the wheel carries them. Data only, no `three`, so
 * `check:gondola-sightline` and `check:ferris-cars` read the very numbers the
 * cars are built from.
 *
 * **Car metres**: floor at `y = 0`, axle along `X`, the window she faces at `-Z`.
 * The wheel in the park and the one round her in the ride are the same size.
 */

export const CAR_KINDS = ['rocket', 'saucer', 'planet', 'moon'] as const;
export type CarKind = (typeof CAR_KINDS)[number];

/** Eight cars: each kind twice, on opposite sides of the wheel. */
export const CAR_COUNT = 8;
export function carKindAt(index: number): CarKind {
  return CAR_KINDS[index % CAR_KINDS.length] as CarKind;
}

/** The bar each car hangs from, over its floor: car metres. */
export const CAR_PIVOT_Y = 3.15;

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

/** Top of the pet's cushion, and where its chair stands: beside her, so that the way ahead is clear. */
export const PET_CHAIR_SEAT_Y = 0.16;
export const PET_CHAIR_X = 0.9;
export const PET_CHAIR_Z = -0.38;
/** Top of her cushion, and where its middle is. */
export const PLAYER_SEAT_Y = 0.8;
export const PLAYER_SEAT_Z = 0.62;
/** Her eye. Position only: the look-around is `RideCamera`'s. */
export const GONDOLA_EYE = Object.freeze({ x: 0, y: 1.8, z: 0.45 });

/** Each kind's window: its foot and its head, over the floor. Glass all the way round between them. */
export const CAR_WINDOW: Readonly<Record<CarKind, { readonly sill: number; readonly head: number }>> = {
  rocket: { sill: 0.28, head: 3.05 },
  saucer: { sill: 0.74, head: 2.85 },
  planet: { sill: 0.34, head: 2.95 },
  moon: { sill: 0.3, head: 2.85 },
};

/** Four to a car, clear of the way ahead, behind and to each side. */
const FOUR = [1, 3, 5, 7].map((eighth) => (eighth * Math.PI) / 4);
const EIGHT = [0, 1, 2, 3, 4, 5, 6, 7].map((eighth) => ((eighth + 0.5) * Math.PI) / 4);

/**
 * The boosters every kind flies on: their bearings, how far out they stand, how
 * high the mouth of the bell is, and their size (1 is the rocket's). All outside
 * the glass floor. The model is `boosters.ts`'s, the fire `boosterFire.ts`'s.
 */
export const BOOSTERS: Readonly<Record<CarKind, { readonly bearings: readonly number[]; readonly out: number; readonly lip: number; readonly size: number; readonly pod: boolean }>> = {
  rocket: { bearings: FOUR, out: 2, lip: -0.3, size: 1.1, pod: true },
  saucer: { bearings: EIGHT, out: 1.56, lip: -0.38, size: 0.74, pod: false },
  planet: { bearings: FOUR, out: 1.6, lip: -0.44, size: 0.96, pod: false },
  moon: { bearings: FOUR, out: 1.66, lip: -0.32, size: 0.86, pod: true },
};

/**
 * The window as she sees it from her own seat, the same in every kind: glass
 * from her feet to over her head, with a small cap at the top, and thin bars.
 * The show is what the ride is for, and a roof or a rim that looks right from
 * the grass hides it (Jim, 28 Dec 2026: *"more obscured"*). `check:ferris-sights`.
 */
export const HER_WINDOW = Object.freeze({ sill: 0.1, head: 3.05, cap: 0.42, bar: 0.08 });
