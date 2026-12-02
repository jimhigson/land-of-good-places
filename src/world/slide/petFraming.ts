import type { Vector3 } from 'three';
import { PARADE_MEMBER_RADIUS } from '../../core/constants';
import { PET_RECLINED_LENGTH } from './petRiders';

/**
 * **How much of the chase shot a companion may fill — the one owner.**
 *
 * These two numbers are a **band**, and reading them as anything else is the
 * mistake this file exists to prevent:
 *
 * - Under {@link PET_FRAME_FLOOR} the animal is **not in the picture**. That
 *   was #514: the nearest companion sat 34°–45° below the camera's own axis
 *   against a 30° half-fov, out of shot on every raster of every park, and the
 *   4–12% the clause scored was its top edge clipping in from underneath.
 * - Over {@link PET_FRAME_CEILING} the animal is **pressed against the glass**.
 *   That failure is already on the record: with the seats laid out plainly the
 *   third companion rode **0.45 m in front of the lens** and filled essentially
 *   the whole frame with the child nowhere in it.
 *
 * **So the target is a band, not a maximum, and "bigger is better" is the wrong
 * reading of any change in this area.** The honest case — a companion genuinely
 * following her at 1.5–2.7 m — lands at a few percent, comfortably inside both.
 *
 * ## Why this module exists at all
 *
 * `check:pet-slide` owned both numbers, and `slide/chaseEye.ts` now has to
 * respect them while *placing* the camera. A second copy in the solver would be
 * the two-definitions-kept-in-step-by-hand fault — **inside the fix for a
 * two-definitions fault** — so the constants moved here, to `src/`, where both
 * the game and the check can read them. The check imports them; it does not
 * restate them.
 */

/**
 * The least of the chase frame the nearest companion may fill and still count
 * as being in the shot.
 *
 * 1% of a 120 × 68 raster is 82 px — about a third the area a pet at the back
 * of the line makes, and far more than the handful of pixels an ear clipping
 * the border would.
 */
export const PET_FRAME_FLOOR = 0.01;

/**
 * The most of the chase frame any one companion may fill.
 *
 * **Read off the failure, not chosen in the abstract.** 25% sits far above the
 * honest case and far below the wall-of-fur one, so it cannot be satisfied by
 * accident and cannot fail correct behaviour.
 *
 * ## What #514's fix spent of it, stated because it is most of it
 *
 * Aiming the lens at the line put a great deal more animal in frame, and the
 * ceiling is the edge that pays for it. Canonical park, `check:pet-slide`'s own
 * rasters, the same two runs that prove the fix:
 *
 * | | biggest raster | this ceiling |
 * |---|---|---|
 * | aim reverted (pre-#514) | **8%** | 25% |
 * | aimed at the line | **21%** | 25% |
 *
 * **Four points of margin left of seventeen.** That is reported here rather
 * than left in a PR thread because of what sits next to it: the solve's own
 * ceiling guard in `chaseEye.ts` measures to the companion's *seat* while the
 * drawn body extends ~0.95 m back towards the lens, so it reads ~6% where the
 * raster measures 21% and **cannot fire** (#518). The mechanism that was meant
 * to protect this headroom is known dead, and the fix has just spent most of
 * the headroom.
 *
 * So: **"bigger is better" remains the wrong reading**, and it is now the
 * reading a well-meaning tweak in this area is most likely to take. A change
 * that pushes the nearest companion further into frame needs the biggest
 * raster checked on the whole pool, not the smallest — `check:pet-slide` prints
 * both edges on every run for exactly this reason.
 *
 * ## The whole pool, measured, because canonical is one park of sixteen
 *
 * `check:pet-slide` is canonical-only (#510), so the ceiling was swept by hand
 * across every seed in `PARK_SEED_POOL` — the question being whether any park
 * is *already* near 25%, which would mean #518 had to be fixed before the aim
 * change could land rather than after.
 *
 * **It is not. Biggest raster per seed, all sixteen:**
 *
 * | 17% | 18% | 19% | 20% | 21% |
 * |---|---|---|---|---|
 * | 346 | 24, 128, 131, 208, 225, 274, 428 | 5, 115, 288, 451 | 326 | canonical, 11, 267 |
 *
 * The range is **17–21% against a 25% ceiling**, the worst park keeps **four
 * points** of margin, and no seed sits near the edge. The spread across sixteen
 * parks is 4 points, so the ceiling is not being approached by a park-shape
 * effect that canonical happens to be lucky about.
 *
 * That is what makes the 8% → 21% move safe to land with #518 still open. It
 * does **not** make #518 less urgent: the guard is still dead, so the next
 * change in this area has no automatic protection and has to sweep by hand
 * exactly as this one did.
 */
export const PET_FRAME_CEILING = 0.25;

/**
 * **The radius to predict a reclining companion's screen area with** — and
 * emphatically *not* `PARADE_MEMBER_RADIUS`.
 *
 * `PARADE_MEMBER_RADIUS` is **0.22 m**, and its own doc says what it is for:
 * the number "the parade shoves that companion about with", shared with
 * `petBedFit` so two beds leave a walkable strip. It is a **collision** radius.
 * Using it to predict how much of the *screen* an animal covers is a category
 * error, and a measurable one: with it, the solve's estimate came out a
 * **median 4.2× under** what `check:pet-slide` then rastered, across 154 wired
 * samples on all 16 parks (range 1.65×–5.89×).
 *
 * A companion lying on the chute is not a 0.22 m ball. It is **1.53 m long**
 * (`PET_RECLINED_LENGTH`) and about 0.44 m across, presented side-on to a lens
 * following it down a slide. Modelling that as a circle of its *width* is what
 * made the guard optimistic in exactly the direction that stops it binding.
 *
 * So: the **ellipse-equivalent radius**, `sqrt(halfLength × halfWidth)`, which
 * is the radius of a circle with the same area as the ellipse the animal
 * actually projects. That is a real geometric quantity rather than a fudge
 * factor, and it is derived from the two lengths their own owners already
 * publish, so neither is copied here.
 *
 * **Measured before and after**, 154 wired rasters across all 16 parks,
 * comparing this estimate against what `check:pet-slide` actually rasters:
 *
 * | radius used | ratio measured ÷ estimate |
 * |---|---|
 * | `PARADE_MEMBER_RADIUS` (0.22) | median **4.21×**, range 1.65–5.89, *rising with distance* |
 * | `PET_SCREEN_RADIUS` (0.41) | around **1.0**, range ~0.67–1.61 |
 *
 * The old error was not a calibration — it swung by 3.6× and trended with
 * distance, so no safety factor could have absorbed it. That is why the model
 * was corrected rather than the factor, and why {@link estimatedFrameShare}'s
 * "cheap estimate" disclaimer is not licence for it to be wrong in shape.
 *
 * **Now only the fallback** (#803), for a frame where the parade cannot say
 * which body is riding. One radius for every companion is the same mistake one
 * size up: it sits near a kitten, a bunny and a mouse — which is all the check
 * ever rode — and it predicted the puff at a third of its area. The solve sizes
 * the animal actually riding with {@link projectedRadius}.
 */
export const PET_SCREEN_RADIUS = Math.sqrt(
  // half-length × half-width. The half-width *is* the collision radius: that
  // number is a radius already, which is precisely why it was so easy to reach
  // for here and so wrong to use alone.
  (PET_RECLINED_LENGTH / 2) * PARADE_MEMBER_RADIUS,
);

/**
 * **The screen radius of a body that has actually been measured** (#803): the
 * radius of the circle with the same area as the outline the body throws when
 * seen along `view` (a unit vector, from the lens towards it).
 *
 * The body is the ellipsoid inscribed in its own box — `halfAxes` are that
 * box's three world-space half-axes, as `RiderBody` carries them — and an
 * ellipsoid's outline has a closed-form area: with semi-axes `s` along unit
 * directions `u`, it is `π·s₀s₁s₂·√Σ((view·uᵢ)/sᵢ)²`. Half the square root of
 * that over π is this radius. A sphere of radius `r` gives back `r` from every
 * side, which is the sanity check.
 *
 * **Why this replaced {@link PET_SCREEN_RADIUS} in the solve.** That constant
 * is one size for every companion — the child's reclined length against the
 * parade's collision radius, which happens to land near a kitten, a bunny and
 * a mouse. The sticker & pet shop's puff is 1.23 m wide and 1.53 m tall;
 * predicted as a mouse, the near bound let the lens close in on it, and it
 * filled **36-37%** of the chase frame against a 25% ceiling on parks 0, 1 and
 * 6, while the clause that guards it only ever rode a mouse. Same disease as
 * #518 one layer in: a convenient stand-in where the drawn thing was available.
 */
export function projectedRadius(halfAxes: readonly [Vector3, Vector3, Vector3], view: Vector3): number {
  const [a, b, c] = halfAxes;
  const sa = a.length();
  const sb = b.length();
  const sc = c.length();
  if (sa <= 0 || sb <= 0 || sc <= 0) return 0;
  const ta = view.dot(a) / (sa * sa);
  const tb = view.dot(b) / (sb * sb);
  const tc = view.dot(c) / (sc * sc);
  return Math.sqrt(sa * sb * sc * Math.sqrt(ta * ta + tb * tb + tc * tc));
}

/**
 * Roughly what fraction of the frame a body of `radius` at `distance` covers.
 *
 * **An estimate, and deliberately a cheap one** — it treats the animal as a
 * sphere and the frame as a rectangle of angles. It exists so the camera solve
 * can *reject* a placement that would press a companion against the glass
 * before drawing it, at a cost it can afford every frame.
 *
 * It is **not** the measurement. `check:pet-slide` rasters the real camera and
 * counts what the rays land on, which is the honest form of the question and
 * far too expensive to run per frame. This only has to be right enough to keep
 * the solve inside the band; the check is what proves it landed there.
 */
export function estimatedFrameShare(
  distance: number,
  radius: number,
  halfFovRad: number,
  aspect: number,
): number {
  if (distance <= radius) return 1;
  const angular = Math.asin(Math.min(1, radius / distance));
  const halfHeight = halfFovRad;
  const halfWidth = Math.atan(Math.tan(halfFovRad) * aspect);
  const frame = 4 * halfHeight * halfWidth;
  if (frame <= 0) return 1;
  return Math.min(1, (Math.PI * angular * angular) / frame);
}
