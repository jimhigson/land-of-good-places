import { MARKET_STALL, SHOP_SCALE } from '../layout';

/**
 * **How big a mall stall's parts are**: numbers only, so whoever asks for one
 * does not bring the stalls' models with it. In the stall's own metres.
 */

// --------------------------------------------------------------- the envelope

/** Half a stall's floor footprint. Past it is the aisle `check:shop-spacing` measures. */
export const FOOTPRINT_HALF = MARKET_STALL / 2 / SHOP_SCALE;

/**
 * How wide a canopy may be: exactly the footprint. Its eave is not far over the
 * tallest child's hat, and the slot between two stalls is floor she walks
 * through (`check:stall-shape`).
 */
export const CANOPY_HALF = FOOTPRINT_HALF;

/** The top of every canopy, and the foot of the board over it. */
export const CANOPY_TOP = 2.3;

/** The board: its size, how thick it is, and how far its foot is over the top of what it is on ({@link signFoot}). */
export const BOARD_WIDTH = 3.34;
export const BOARD_HEIGHT = 1.02;
export const BOARD_THICK = 0.11;
export const BOARD_LIFT = 0.08;
/** How far a post goes up into the board, and down into the roof it stands on: they hold, from every side. */
export const INTO = 0.05;

/**
 * # The stall envelope — the numbers `kiosk.ts` and this file both build to
 *
 * These live here, at the bottom of the two, rather than in `kiosk.ts`, purely
 * so there is no import cycle: `kiosk.ts` calls {@link buildStallDress}, so
 * this file cannot call back into it. `kiosk.ts` re-exports the two that
 * `fitouts.ts` has always taken from it, so nothing outside had to move.
 *
 * They are written once because a skirt has to sit flush on a counter face and
 * a back dressing flush on a back panel, and "two numbers a comment promises
 * agree" is the bug this repo keeps a whole CLAUDE.md section about.
 */
/** Middle of the counter box, and where a child stands to be served. */
export const COUNTER_Z = 1.15;
export const COUNTER_DEPTH = 0.7;
/** Top of the counter: the good place to stand stock, in front of everything. Low, so she is seen over it. */
export const COUNTER_TOP_Y = 0.86;
/**
 * The pale plank across the counter: its middle's height and its thickness.
 * Its top is the counter's real top.
 */
export const COUNTER_BOARD_Y = 0.82;
export const COUNTER_BOARD_THICKNESS = 0.12;
/** The top of that plank: what is on the counter stands here. */
export const COUNTER_TOP = COUNTER_BOARD_Y + COUNTER_BOARD_THICKNESS / 2;
export const COUNTER_FRONT_Z = COUNTER_Z + COUNTER_DEPTH / 2;

/** Shelf boards sit just in front of the back panel; see `kiosk.ts`. */
export const SHELF_Z = -0.05;
export const SHELF_HALF_WIDTH = 1.55;

/** The shelving's back panel: its middle, its thickness, and how tall it is. */
export const BACK_PANEL_Z = SHELF_Z - 0.25;
export const BACK_PANEL_THICKNESS = 0.1;
export const BACK_PANEL_HEIGHT = 1.34;

/**
 * Half the counter's width, unit-local — and the **one owner** of that number.
 *
 * `kiosk.ts` builds the box, `ShopUnits.registerCounter` builds the collision
 * segment that has to land on its ends, and the placeholder unit draws a third
 * copy. All three used to write `3.5` and `1.75` out separately, which is this
 * repo's most-repeated bug in miniature. They import this instead.
 */
export const COUNTER_HALF_WIDTH = 1.65;

/** Where a skirt's outermost surface sits: flush on the counter's front face. */
export const SKIRT_FACE_Z = COUNTER_FRONT_Z + 0.04;

/**
 * Where a roof's two posts stand: at its back, the roof reaching out over the
 * counter from them. An upright phone looks along the counter from one end
 * (`stallShot.ts`), and a post any further forward is in front of the goods.
 */
export const POST_Z = -0.2;

/** How deep a `'picket'` skirt's rail is, front to back — its deepest part. */
export const PICKET_RAIL_DEPTH = 0.1;

/** Where a picket's pales and rail stand, front to back: a hair inside the skirt's face. */
export const PICKET_Z = SKIRT_FACE_Z - 0.02;

/**
 * **The inside face of a `'picket'` skirt** — the back of its rail, the
 * innermost thing it stands on the counter top. A display on the counter
 * behind it (the sticker shop's pets) keeps clear of this rather than of a
 * number of its own: when that pen had its own front posts, they stood in the
 * picket, cap to cap.
 */
export const PICKET_INSIDE_Z = PICKET_Z - PICKET_RAIL_DEPTH / 2;

/** The outward face of that panel — where the back dressing lies flush. */
export const BACK_PANEL_FACE_Z = BACK_PANEL_Z - BACK_PANEL_THICKNESS / 2;

/** The top of the one shelf behind the counter. */
export const SHELF_TOP = 0.625;

/** **Where the board's foot is** over a roof this high, and so where its posts end. */
export const signFoot = (top: number): number => top + BOARD_LIFT;
/** How far from the middle a sign's two posts stand on a roof. */
export const SIGN_POST_X = BOARD_WIDTH * 0.32;

/**
 * The candy floss parasol: the middle of it, its rim's height, and its reach
 * to a side and to the front. **Not round**: wide enough to shelter the
 * counter, a round one would hang over where she stands to be served.
 */
export const PARASOL = { z: 0.2, rim: 1.96, x: 1.64, deep: 1.12 } as const;
