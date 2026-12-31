/**
 * **The Penguin House's sizes** — the one owner of every number its models, its
 * solids and its plot share. A leaf of plain numbers, metres.
 *
 * - **Building**: origin on the ground at the plot's middle, +Z out through the
 *   door (it turns to the camera), +Y up. A big igloo, its middle
 *   {@link PENGUIN_DOME_Z} behind the origin, with a tunnel for a porch.
 * - **Room**: see `layout.ts`.
 */

/**
 * **Whether it stands in the park.** Not until the park is laid out with its
 * plot: till then only the `/penguin-house` links go in, and nothing in the game
 * speaks of it, its secret's card in the Cute-o-dex included. The layout that
 * places it turns this on.
 */
export const PENGUIN_HOUSE_IN_PARK: boolean = false;

// -------------------------------------------------------------- the outside

export const PENGUIN_DOME_Z = -1.4;
export const PENGUIN_DOME_RADIUS = 6;
/** The snow heaped round the igloo's foot: the furthest out anything stands. */
export const PENGUIN_BASE_RADIUS = PENGUIN_DOME_RADIUS + 0.3;
/** The igloo is a little flatter than a ball. */
export const PENGUIN_DOME_HEIGHT = 5.6;

/** The tunnel she walks in through. */
export const PENGUIN_PORCH_HALF_X = 2.4;
export const PENGUIN_PORCH_FRONT_Z = 6.6;
export const PENGUIN_PORCH_HEIGHT = 4.2;
export const PENGUIN_DOOR_HALF = 1.5;
/** Over the tallest child in the tallest hat (2.97), by the arcade's rule. */
export const PENGUIN_DOOR_HEIGHT = 3.2;
/** The inner doors, at the back of the tunnel. */
export const PENGUIN_LEAVES_Z = 4.9;

/** How far the building goes on under its own ground line, so none of it hangs over the planet's curve. */
export const PENGUIN_SKIRT = 0.8;

/** Everything drawn, in plan, from the building's origin; and the plot round it. */
export const PENGUIN_FOOTPRINT_RADIUS = 7.7;
export const PENGUIN_BOUNDING_RADIUS = 8.1;
/** The top of the big penguin on the roof. */
export const PENGUIN_TOP_Y = 10.2;
