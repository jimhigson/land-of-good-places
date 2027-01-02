/**
 * **The fast coaster's train and track, in numbers** — one owner for the drawn
 * train (`art/sculta/`), the track, the seats and the clearances. Metres, in
 * a car's own frame: its middle over the middle of the track at rail height,
 * +y up for whoever sits in it, +z the way it goes.
 */

/** Two children side by side. */
export const FAST_CAR_HALF_WIDTH = 1.08;
export const FAST_CAR_LENGTH = 1.9;
/** From car to car along the track. */
export const FAST_CAR_PITCH = 2.1;
export const FAST_CARS = 4;
/** The nose out in front of the first car. */
export const FAST_NOSE = 0.9;
/** The two headlamps on the nose: the middle of each, `x` to either side, in the first car's frame. */
export const FAST_LAMP = { x: 0.5, y: 0.51, z: 1.58 } as const;
/** A seated rider's feet, over the rails, and each seat's distance from the middle. */
export const FAST_FEET = 0.24;
export const FAST_SEAT_X = 0.52;
export const FAST_SEAT_Z = -0.25;
/** The top of a car's side: low, so she is seen in it. */
export const FAST_CAR_SIDE = 0.8;
/** The space a full train sweeps through round the track's middle: a child's head at the top of it. */
export const FAST_ENVELOPE = { halfWidth: FAST_CAR_HALF_WIDTH, ahead: FAST_CAR_LENGTH / 2 + FAST_NOSE, above: 2.36, below: 0.2 } as const;

/** Between the two running rails, and the spine's drop under them. */
export const FAST_GAUGE = 1.1;
export const FAST_RAIL_RADIUS = 0.07;
export const FAST_SPINE_DROP = 0.32;
export const FAST_SPINE_RADIUS = 0.15;
/** The names of all that the track is drawn as: what its trains' headlights throw the shadow of. */
export const FAST_TRACK_PARTS = ['fastCoaster:rails', 'fastCoaster:spine', 'fastCoaster:ties', 'fastCoaster:supports'] as const;

/** The platform she boards from: its top over the rails, its edges across, its half-length. */
export const FAST_DECK_RISE = 0.24;
export const FAST_DECK_GAP = 0.12;
export const FAST_DECK_DEPTH = 3.2;
export const FAST_DECK_HALF = 8.5;

/** The train's modelled parts (`art/sculta/fast_car.sculta`): every car's, then the first's nose and the last's tail. */
export const FAST_CAR_PARTS = ['shell', 'flash', 'seats', 'bar', 'under', 'nose', 'nose_trim', 'screen', 'tail', 'fins'] as const;
export type FastCarPart = (typeof FAST_CAR_PARTS)[number];
