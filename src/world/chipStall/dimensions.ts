import { KEEPER_ROUND, KEEPER_TOP, KEEPER_WAIST } from '../../art/models/keeperSize';

/**
 * **The chips stall's sizes**, metres: the one owner, read by the sculpt script
 * (`scripts/sculpt-chip-stall.mts`), by its plot and by the ground it claims.
 * Data only.
 *
 * Origin on the ground at the middle of the box, +Z out of the window, +X to
 * the right of somebody who looks at it.
 */

/** The box: half its width and depth at the ground, and at its rim, which is wider. */
export const CHIP_BOX_FOOT = { x: 1.55, z: 1.2 } as const;
export const CHIP_BOX_RIM = { x: 1.95, z: 1.5 } as const;
export const CHIP_BOX_HIGH = 3.45;
/** How much of each corner is slanted off. */
export const CHIP_BOX_CORNER = 0.42;
/** The serving window, and the counter under it. */
export const CHIP_WINDOW = { half: 1.06, sill: 1.06, head: 2.4 } as const;
export const CHIP_COUNTER = { half: 1.2, front: 1.72, thick: 0.1 } as const;
export const CHIP_AWNING = { half: 1.3, top: 2.78, drop: 0.32, out: 0.62 } as const;
export const CHIP_SIGN = { width: 2.3, height: 0.62, thick: 0.1, foot: 2.84, z: 1.56 } as const;
/** The shopkeeper stands on the floor of the room behind the window, the counter at their waist. */
export const CHIP_KEEPER = { x: 0.3, y: CHIP_WINDOW.sill - KEEPER_WAIST, z: 0.1 } as const;
/** That room, round the whole of them however they turn: half its width, how far it goes to the front and the back, its floor and its ceiling. */
const ELBOW_ROOM = KEEPER_ROUND + 0.05;
export const CHIP_ROOM = {
  half: CHIP_KEEPER.x + ELBOW_ROOM,
  front: CHIP_KEEPER.z + ELBOW_ROOM,
  back: CHIP_KEEPER.z - ELBOW_ROOM,
  floor: CHIP_KEEPER.y,
  ceiling: CHIP_KEEPER.y + KEEPER_TOP + 0.05,
} as const;
/** The top of the tallest chip. */
export const CHIP_HEAP_TOP = 6.55;

/** The round table beside it, and the parasol over that. */
export const CHIP_TABLE = { x: 3.55, z: 0.55, r: 0.5, high: 0.88 } as const;
export const CHIP_PARASOL = { r: 1.2, edge: 2.72, top: 3.35 } as const;

/** Under its own ground line, for the planet's curve. */
export const CHIP_SKIRT = 0.3;

/** Where she is sent to, out from the middle: at the end of its path. */
export const CHIP_STAND = 4.4;
export const CHIP_FOOTPRINT_RADIUS = 4.75;
export const CHIP_BOUNDING_RADIUS = 4.9;
