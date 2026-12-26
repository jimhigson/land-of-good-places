/**
 * **The planetarium's sizes** — the one owner of every number its models, its
 * solids and its plot share. A leaf of plain numbers, metres.
 *
 * - **Building**: origin on the ground at the plot's middle, +Z out through the
 *   door, +Y up. The round part's middle is {@link PLANETARIUM_DRUM_Z} behind it,
 *   so the porch and the back reach equally far.
 * - **Room**: origin on the floor at the middle, +Z towards the camera, where the
 *   way out is. Its north is the park's (`stars/compass.ts`).
 */

export const PLANETARIUM_DRUM_Z = -1.1;
export const PLANETARIUM_DRUM_RADIUS = 5.2;
/** The plinth round the drum's foot: the furthest out anything stands at a child's height. */
export const PLANETARIUM_BASE_RADIUS = PLANETARIUM_DRUM_RADIUS + 0.22;
export const PLANETARIUM_DRUM_HEIGHT = 3.5;
/** The dome springs just inside the drum's top. */
export const PLANETARIUM_DOME_RADIUS = 4.95;

/** The porch she walks in through. */
export const PLANETARIUM_PORCH_HALF_X = 2.4;
export const PLANETARIUM_PORCH_FRONT_Z = 5.6;
export const PLANETARIUM_PORCH_HEIGHT = 4.1;
export const PLANETARIUM_DOOR_HALF = 1.5;
/** Over the tallest child in the tallest hat (2.97), by the arcade's rule. */
export const PLANETARIUM_DOOR_HEIGHT = 3.2;
/** The inner doors, at the back of the porch. */
export const PLANETARIUM_LEAVES_Z = 4.1;

/** How far the building goes on under its own ground line, so none of it hangs over the planet's curve. */
export const PLANETARIUM_SKIRT = 0.8;

/** Everything drawn, in plan, from the building's origin; and the plot round it. */
export const PLANETARIUM_FOOTPRINT_RADIUS = 6.6;
export const PLANETARIUM_BOUNDING_RADIUS = 7;
/** The ringed planet's top. */
export const PLANETARIUM_TOP_Y = 11.4;

// ------------------------------------------------------------------ the room

/** The wall's inner face, and the dome's foot on top of it. */
export const PLANETARIUM_ROOM_RADIUS = 9;
export const PLANETARIUM_WALL_HEIGHT = 3.4;
export const PLANETARIUM_ROOM_DOOR_HALF = 1.5;

/** The star projector in the middle: how wide it stands and how tall. */
export const PROJECTOR_RADIUS = 0.8;
export const PROJECTOR_HEIGHT = 2.3;

/** A seat: how wide, how deep, and where its back stops. Its cushion's top is a child's hips (`kid.ts`). */
export const SEAT_HALF_WIDTH = 0.52;
export const SEAT_HALF_DEPTH = 0.5;
export const SEAT_BACK_TOP = 1.5;
