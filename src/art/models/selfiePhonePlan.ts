/**
 * **The sizes of the phone she takes selfies with** (`art/sculta/selfie_phone.sculta`), metres: the one
 * owner, given to the Sculta script and read by whoever puts it in her hand (`selfie/phoneArm.ts`). A leaf
 * with no imports.
 *
 * Its own frame is a camera's: the origin is the lens at the top of its front glass, looking along −Z, +Y up.
 */
export const PHONE_WIDTH = 0.2;
export const PHONE_HEIGHT = 0.37;
export const PHONE_THICK = 0.036;
/** The lens, this far under the phone's top. */
export const PHONE_LENS_DOWN = 0.034;
/** Where the middle of her fist is, round its bottom end: a little to the side her arm comes from (+X for the model's right arm). */
export const PHONE_GRIP = { aside: 0.06, up: -0.28, back: 0.03 } as const;
