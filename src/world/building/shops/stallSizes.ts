import { MARKET_STALL, SHOP_SCALE } from '../layout';

/**
 * **How big a mall stall's parts are**: numbers only, so whoever asks for one
 * does not bring the stalls' models with it. In the stall's own metres: its
 * middle on the floor, and +Z out to whoever is served.
 *
 * The model is made from these (`scripts/sculpt-mall-stalls.mts`): after a
 * change here, `pnpm run sculpt:mall-stalls`.
 */

/** Half a stall's floor footprint. Past it is the aisle `check:shop-spacing` measures: nothing leaves it. */
export const FOOTPRINT_HALF = MARKET_STALL / 2 / SHOP_SCALE;

// ---------------------------------------------------------------- the counter

/** Middle of the counter box, and where a child stands to be served. Low, so she is seen over it. */
export const COUNTER_Z = 1.15;
export const COUNTER_DEPTH = 0.7;
export const COUNTER_FRONT_Z = COUNTER_Z + COUNTER_DEPTH / 2;
/** Half the counter's width: the one owner of it. */
export const COUNTER_HALF_WIDTH = 1.65;
/** The planks across it: their middle's height, and their thickness. */
export const COUNTER_BOARD_Y = 0.82;
export const COUNTER_BOARD_THICKNESS = 0.12;
/** The top of them: what is on the counter stands here. */
export const COUNTER_TOP = COUNTER_BOARD_Y + COUNTER_BOARD_THICKNESS / 2;

// ------------------------------------------------------------ the shelf behind

export const SHELF_Z = -0.05;
export const SHELF_HALF_WIDTH = 1.55;
export const SHELF_TOP = 0.625;
/** The boards behind it: their middle, their thickness, and how tall they are. */
export const BACK_PANEL_Z = SHELF_Z - 0.25;
export const BACK_PANEL_THICKNESS = 0.1;
export const BACK_PANEL_HEIGHT = 1.34;
/** Their outward face, where what a counter's front wears is worn again. */
export const BACK_PANEL_FACE_Z = BACK_PANEL_Z - BACK_PANEL_THICKNESS / 2;

// --------------------------------------------------------- the roof and the sign

/** The top of every roof. */
export const CANOPY_TOP = 2.3;
/**
 * Where a roof's two posts stand: at its back, the roof reaching out over the
 * counter from them. An upright phone looks along the counter from one end
 * (`stallShot.ts`), and a post any further forward is in front of the goods.
 */
export const POST_Z = -0.2;
export const END_POST_X = FOOTPRINT_HALF - 0.13;
/** The balloon stall's poles, which hold its sign and no roof. */
export const POLE_X = FOOTPRINT_HALF - 0.16;

/** The sign: its size, and how thick it is. */
export const BOARD_WIDTH = 3.34;
export const BOARD_HEIGHT = 1.02;
export const BOARD_THICK = 0.11;
/** **Where its foot is**, and so where the posts under it end. */
export const SIGN_FOOT = CANOPY_TOP + 0.08;
/** How far a post goes up into the sign, and down into the roof it stands on: they hold, from every side. */
export const INTO = 0.05;
/** How far from the middle its two posts stand on a roof. */
export const SIGN_POST_X = BOARD_WIDTH * 0.32;

/**
 * The candy floss parasol: the middle of it, its rim's height, and its reach
 * to a side and to the front. **Not round**: wide enough to shelter the
 * counter, a round one would hang over where she stands to be served.
 */
export const PARASOL = { z: 0.2, rim: 2.04, x: 1.64, deep: 1.12 } as const;

/** How far forward each stall's sign stands. */
export const SIGN_Z = { toy: POST_Z, balloon: POST_Z, candyFloss: PARASOL.z, iceCream: 0.37, hat: -0.3, stickerPet: POST_Z, surpriseEgg: 0.62, shirt: POST_Z } as const;

// ------------------------------------------------------- what the goods stand on

/** What is more than the counter: the middle of it along the counter and front to back, its size, and how high its top is. */
export const TOY_BOX = { x: -0.76, z: 0.76, wide: 1.44, deep: 0.4, top: COUNTER_TOP + 0.56 } as const;
export const ICE_BOX = { x: -0.7, z: 0.72, wide: 1.4, deep: 0.4, top: COUNTER_TOP + 0.4 } as const;
/** The hats': two steps, the higher from the shelf. */
export const HAT_STEPS = [
  { x: -0.76, z: 0.88, wide: 1.98, deep: 0.3, foot: COUNTER_TOP, top: COUNTER_TOP + 0.4 },
  { x: -0.7, z: 0.4, wide: 2.1, deep: 0.3, foot: SHELF_TOP, top: COUNTER_TOP + 0.8 },
] as const;
/** The block on a hat's stand: flat on top, and sloping out to where a ring of flowers rests on it. */
export const HAT_BLOCK = { top: 0.1, bottom: 0.25, high: 0.06 } as const;

/** The pets' pen, on the counter's front edge. */
export const PICKET_Z = COUNTER_FRONT_Z + 0.02;
/** The pets' grass: a strip of it on a crate on the shelf, and one in their pen. */
export const GRASS = { x: -0.52, wide: 2.2, deep: 0.42, thick: 0.15 } as const;
export const GRASS_AT = [
  { z: SHELF_Z, top: COUNTER_TOP + 0.6 },
  { z: COUNTER_Z - 0.04, top: COUNTER_TOP + 0.15 },
] as const;

/** What a balloon is tied to. */
export const WEIGHT_HIGH = 0.26;
/** Two balloons behind the counter, tied down on the floor, and two over them, tied to the shelf: every face shows. */
export const BALLOON_ROWS = [
  { x: -0.42, z: 0.46, apart: 0.9, top: WEIGHT_HIGH },
  { x: -0.6, z: SHELF_Z, apart: 0.9, top: SHELF_TOP + 0.24 },
] as const;
export const WEIGHTS = BALLOON_ROWS.flatMap(({ x, z, apart, top }) => [-0.5, 0.5].map((i) => ({ x: x + i * apart, z, top })));

/** The T-shirt stall's: the rail and the T-shirts pegged along it, the necks of which are here. */
export const SHIRT_RAIL_Y = 2;
export const SHIRTS_ON_RAIL = { y: 1.9, xs: [-1.13, -0.28, 0.57] } as const;
export const SHIRT_THICK = 0.05;
/** Its easel on the counter: how far its top is back for its height, and what a T-shirt stands on. */
export const EASEL = { x: -0.85, z: 1.14, lean: 0.17, ledge: 0.13 } as const;
