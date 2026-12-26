/**
 * **How big a book she can read is, stood on a shelf** — cartoon size, half as
 * tall as she is and more (Jim, 26 December 2026: *"the books should be larger
 * - currently they are a realistic size but we can let go of scale of things
 * sometimes for the game"*). The one owner: `art/sculta/display_book.sculta`
 * is built with these numbers, and the room is laid out from them.
 *
 * Data only — the build script and `layout.ts` both read it.
 */

/** The cover's width, across the case, metres. */
export const DISPLAY_BOOK_WIDTH = 1.1;
/** How far its rounded spine stands out past the cover on its left, metres. */
export const DISPLAY_BOOK_SPINE = 0.02;
/** The cover's height, metres. */
export const DISPLAY_BOOK_HEIGHT = 1.35;
/** Cover board to cover board, metres. */
export const DISPLAY_BOOK_THICKNESS = 0.14;
/** How far it leans back against its case, radians: the camera looks down on it, so a cover that leans looks up at the camera. */
export const DISPLAY_BOOK_LEAN = 0.1;
/** How far the little wooden stand it rests on reaches out past the foot of the book, metres. */
export const DISPLAY_STAND_LIP = 0.04;
/** How thick the stand's board is, metres: its top is where the book rests. */
export const DISPLAY_STAND_BOARD = 0.07;

/** How far the book and its stand reach out from what the book leans on, metres. */
export const DISPLAY_BOOK_REACH =
  Math.sin(DISPLAY_BOOK_LEAN) * DISPLAY_BOOK_HEIGHT + Math.cos(DISPLAY_BOOK_LEAN) * DISPLAY_BOOK_THICKNESS + DISPLAY_STAND_LIP;

/** One cover's picture, texels: about one for each pixel it covers at the closest the camera comes. */
export const COVER_TILE_WIDTH = 192;
export const COVER_TILE_HEIGHT = Math.round((COVER_TILE_WIDTH * DISPLAY_BOOK_HEIGHT) / DISPLAY_BOOK_WIDTH / 4) * 4;
/** Covers across one half of the picture sheet: the bright covers on its left half, the same covers read on its right. */
export const COVER_COLUMNS = 6;
