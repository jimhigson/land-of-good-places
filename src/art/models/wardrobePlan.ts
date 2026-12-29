/**
 * **The sizes of her walk-in wardrobe** (`art/sculta/wardrobe.sculta`), metres:
 * the one owner of how it is fitted out, given to the Sculta script and read by
 * what hangs in it (`wardrobe.ts`). Where it stands and how big it is are
 * `world/hotel/layout.ts`'s `SUITE_WARDROBE`. A leaf with no imports.
 *
 * Its own frame: the floor is 0, its middle across is 0, the line its doors
 * hinge on is z 0, and its inside runs back to -Z.
 */

/** Top of the shelf the hats stand on: over her head as she walks under it. */
export const HAT_SHELF_TOP = 2.24;
export const HAT_SHELF_THICK = 0.05;
/** How deep that shelf is along the back, and along each side. */
export const HAT_SHELF_BACK = 0.62;
export const HAT_SHELF_SIDE = 0.56;
/** Where the side shelves stop, short of the doors. */
export const HAT_SHELF_FRONT = 0.4;

/** The middle of the rails and of the pegs, up from the floor. */
export const RAIL_Y = 2.06;
export const RAIL_R = 0.022;
/** A side rail's middle, in from the inside face of its wall. */
export const RAIL_IN = 0.38;
/** How far each side rail runs forward from the back wall: her left, the pet's side, stops short of the pet. */
export const RAIL_LONG = 3.3;
export const RAIL_SHORT = 1.15;

/** The pegs along the back wall that shirts hang facing out from. */
export const PEG_XS = [-0.86, 0, 0.86] as const;
export const PEG_OUT = 0.2;

/** The low shelf of shoes along the back. */
export const SHOE_SHELF_TOP = 0.36;
export const SHOE_SHELF_DEEP = 0.5;
export const SHOE_SHELF_HALF = 1.24;

/**
 * A shirt on its hanger, as wide and as high as `shirts.ts`'s flat front: the
 * same outline, so the picture on a shirt's button lies on the shirt itself.
 */
export const HUNG_SHIRT_WIDE = 0.66;
/** How far the hanger's hook stands over the shirt's top, to the inside of its bend. */
export const HOOK_UP = 0.13;

/** A door's thickness and its gap from the floor, the walls' tops and the other door. */
export const DOOR_FOOT = 0.03;
export const DOOR_TOP_GAP = 0.05;
export const DOOR_GAP = 0.012;
/** The frame round a door's panels, and where the panels start, part and end, up from the floor. */
export const DOOR_STILE = 0.27;
export const DOOR_LOW = 0.27;
export const DOOR_MID = 1.02;
export const DOOR_HIGH = 2.62;

/** The pegs for bags on the wall to her left: how high, and how far in from the doors. */
export const BAG_PEG_Y = 1.72;
export const BAG_PEG_IN = [0.62, 1.2] as const;

/** A skirt's waist on its hanger. */
export const SKIRT_WIDE = 0.44;
/** The lower pegs, for skirts, under each shirt along the back. */
export const LOW_PEG_Y = 1.17;
