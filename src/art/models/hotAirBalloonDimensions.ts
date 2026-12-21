/**
 * **The hot air balloon, as numbers**: the one owner.
 *
 * This file imports nothing. The basket is modelled in Blender
 * (`art/blend/balloon_basket_build.py`), and the Blender scripts read the
 * literal numbers here through `blendkit.ts_const`
 * (`art/blend/balloon_basket_constants.py`). The game builds, boards and
 * collides from the same numbers: the ride, the eye, the launch deck and the
 * tests. None of them has to load the model to ask.
 *
 * The basket's own frame is in metres. The origin is the bottom of the
 * basket, centred. Forward is +Z and up is +Y.
 */

/** Half the basket's outside width, metres (it is square). The posts, the rail and the floor's rim reach exactly this far. */
export const BALLOON_BASKET_HALF_WIDTH = 1.15;
/** The floor's top, metres above the basket's bottom: where her feet go. */
export const BALLOON_FLOOR_TOP = 0.14;
/** The padded rail's top, metres above the basket's bottom. Nothing in the basket stands higher. */
export const BALLOON_RIM_TOP = 1.3;
/**
 * The floor's rim, measured in from the outside, metres. The woven lattice
 * fills the square inside it, and she sees the park through the lattice.
 */
export const BALLOON_FLOOR_FRAME_WIDTH = 0.18;
/**
 * Half the width of the woven lattice inside the floor's rim, metres.
 * `test/balloonEye.test.ts` measures how much of the park she sees through it.
 */
export const BALLOON_WEAVE_HALF_WIDTH = BALLOON_BASKET_HALF_WIDTH - BALLOON_FLOOR_FRAME_WIDTH;

/** The envelope's widest radius, metres. */
export const BALLOON_ENVELOPE_RADIUS = 4.6;
/** The envelope's throat (its open bottom), metres above the basket's bottom. */
export const BALLOON_THROAT_Y = BALLOON_RIM_TOP + 2.7;
/** The envelope's height from throat to crown, metres. */
export const BALLOON_ENVELOPE_HEIGHT = BALLOON_ENVELOPE_RADIUS * 2.15;
/** The whole balloon's height, basket bottom to crown, metres. */
export const BALLOON_HEIGHT = BALLOON_THROAT_Y + BALLOON_ENVELOPE_HEIGHT;

/** Where she stands in the basket, in its own frame: a little to the left of the middle. */
export const BALLOON_HER_SPOT = { x: -0.42, z: 0.1 } as const;
/** Where her companion stands beside her, in the basket's own frame. */
export const BALLOON_COMPANION_SPOT = { x: 0.52, z: 0.05 } as const;
