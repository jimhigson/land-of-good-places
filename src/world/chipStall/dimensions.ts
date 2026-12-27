/**
 * **The chips stall's sizes**, metres: the one owner, read by the sculpt script
 * (`scripts/sculpt-chip-stall.mts`), by its plot and by the ground it claims.
 * Data only.
 *
 * Origin on the ground at the middle of the box, +Z out of the window, +X to
 * the right of somebody who looks at it.
 */

/** The box: half its width and depth at the ground, and at its rim, which is wider. */
export const CHIP_BOX_FOOT = { x: 1.45, z: 1.1 } as const;
export const CHIP_BOX_RIM = { x: 1.95, z: 1.5 } as const;
export const CHIP_BOX_HIGH = 3.3;
/** How much of each corner is slanted off. */
export const CHIP_BOX_CORNER = 0.42;
/** The serving window, and the counter under it. */
export const CHIP_WINDOW = { half: 1.06, sill: 0.94, head: 2.3 } as const;
export const CHIP_COUNTER = { half: 1.2, front: 1.72, thick: 0.1 } as const;
export const CHIP_AWNING = { half: 1.3, top: 2.68, drop: 0.32, out: 0.62 } as const;
export const CHIP_SIGN = { width: 2.3, height: 0.62, thick: 0.1, foot: 2.74, z: 1.56 } as const;
/** The room behind the window, up to the lid the chips stand on: half its width, and how far it goes to the front and the back. */
export const CHIP_ROOM = { half: 1.15, front: 0.95, back: -0.95, floor: 0.5, ceiling: 2.75 } as const;
/** The shopkeeper stands on its floor with room to turn right round, the counter at their waist. */
export const CHIP_KEEPER = { x: 0.48, y: CHIP_ROOM.floor, z: 0.3 } as const;
/** The top of the tallest chip. */
export const CHIP_HEAP_TOP = 6.1;

/** The round table beside it, and the parasol over that. */
export const CHIP_TABLE = { x: 3.55, z: 0.55, r: 0.5, high: 0.88 } as const;
export const CHIP_PARASOL = { r: 1.2, edge: 2.72, top: 3.35 } as const;

/** Under its own ground line, for the planet's curve. */
export const CHIP_SKIRT = 0.3;

/** Where she is sent to, out from the middle: at the end of its path. */
export const CHIP_STAND = 4.4;
export const CHIP_FOOTPRINT_RADIUS = 4.75;
export const CHIP_BOUNDING_RADIUS = 4.9;
