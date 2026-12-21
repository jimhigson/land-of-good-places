import { BALLOON_BASKET_HALF_WIDTH, BALLOON_HER_SPOT, BALLOON_RIM_TOP } from '../../art/models/hotAirBalloon';

/**
 * **Her eye in the basket, and the lens on it**: the one owner, read by the
 * ride (`BalloonRide`) and by the test that measures what the eye sees
 * (`test/balloonEye.test.ts`).
 *
 * Jim, 19 Dec 2026: *"a loosely woven basket that can be seen through and be
 * first-person"*. First person, then, but **not at her own eye height**: a
 * six-year-old's eyes are a hand above the rim, so at her height the rim
 * crossed the middle of the screen and the near weave filled the bottom half
 * of a portrait phone (21 Dec, measured in `test/balloonEye.test.ts`). So the
 * eye is lifted well clear of the rim and leant out towards the front of the
 * basket, and it looks down at the park. The rim stays in the foot of the
 * frame on a tall phone, which says "you are in a basket", and the weave is
 * there whenever she looks down through it.
 *
 * Her own body is hidden once the view is in her eyes (`Game`'s glide), so an
 * eye above her head shows nothing of her.
 */

/** How far above the rim's top the eye is, metres. */
const EYE_ABOVE_RIM = 1.1;

/** How far towards the front rim from where she stands the eye leans, metres. */
const EYE_LEAN_FORWARD = 0.6;

/**
 * **Where the eye is**, in the basket's own frame. The basket's front is +Z:
 * the eye group is turned half a turn, and a camera looks along its own −Z.
 */
export const BALLOON_EYE = {
  x: BALLOON_HER_SPOT.x,
  y: BALLOON_RIM_TOP + EYE_ABOVE_RIM,
  z: BALLOON_HER_SPOT.z + EYE_LEAN_FORWARD,
} as const;

/** The eye's facing, about the basket's up: half a turn, so it looks out of the front (+Z). */
export const BALLOON_EYE_YAW = Math.PI;

/** The front rim's inside face, for anyone measuring how far the eye is from it. */
export const BALLOON_FRONT_RIM_Z = BALLOON_BASKET_HALF_WIDTH;

/**
 * **The lens.** Every field is passed to `RideCamera`, and the test fits the
 * same `fov` to a portrait and a landscape window with `fitCameraToViewport`.
 *
 * - `startPitch`: looking down at the park ahead, not level at the horizon.
 * - `pitchMin`: **straight down**, at her feet and the park through the woven
 *   floor under them — Jim, 21 Dec 2026: *"can't even look down"*. A hair
 *   short of a right angle, so the view never turns over the top. `RideCamera`'s
 *   default stops at -0.33, which keeps a child off the floor of a car; here
 *   the floor is the point.
 * - Yaw is free all the way round (`RideCamera`'s `yawLimit` left `null`):
 *   the basket is open on every side.
 * - `pitchMax`: up into the envelope.
 */
export const BALLOON_LENS = {
  fov: 62,
  startPitch: -0.45,
  pitchMin: -1.55,
  pitchMax: 1.1,
} as const;
