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
 * **Whether it stands in the park.** Without it only the `/penguin-house` links
 * go in, and nothing in the game speaks of it, its secret's card in the
 * Cute-o-dex included.
 */
export const PENGUIN_HOUSE_IN_PARK: boolean = true;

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

/** The band in the tunnel that takes her in, building-local z. */
export const PENGUIN_ENTRY_INNER_Z = PENGUIN_LEAVES_Z + 0.3;
export const PENGUIN_ENTRY_OUTER_Z = PENGUIN_PORCH_FRONT_Z + 0.2;
export const PENGUIN_ENTRY_HALF = PENGUIN_DOOR_HALF;

/** How far the building goes on under its own ground line, so none of it hangs over the planet's curve. */
export const PENGUIN_SKIRT = 0.8;

/** Everything drawn, in plan, from the building's origin; and the plot round it. */
export const PENGUIN_FOOTPRINT_RADIUS = 7.7;
export const PENGUIN_BOUNDING_RADIUS = 8.1;
/** The top of the big penguin on the roof. */
export const PENGUIN_TOP_Y = 10.2;

// ------------------------------------------------- the hall, from the door

/** Where the hall is, its floor's middle. What is in it is `layout.ts`'s, which comes with it. */
export const PENGUIN_ORIGIN_X = 600;
export const PENGUIN_ORIGIN_Z = -1200;
export const PENGUIN_FLOOR_Y = 0;
/** How far from the origin still counts as being in it (`spaces.ts`): the library's figure. */
export const PENGUIN_SPACE_RADIUS = 70;

export const PENGUIN_ROOM_RADIUS = 15;
/** The soft edge, past the walls. */
export const PENGUIN_PLAY_RADIUS = PENGUIN_ROOM_RADIUS + 5;
/** The igloo closes over them: this is the outside of its top. */
export const PENGUIN_WALL_HEIGHT = 16.7;
export const PENGUIN_ROOM_DOOR_HALF = 1.5;
export const PENGUIN_ROOM_DOOR_HEIGHT = 3.2;
export const PENGUIN_EXIT_HALF_ALONG = 0.6;
/** Where she stands on coming in, on the room's own floor, and which way she faces, degrees. */
export const PENGUIN_ARRIVAL = { what: 'the arrival', x: 0, z: PENGUIN_ROOM_RADIUS - 2.2, facing: 180 } as const;
