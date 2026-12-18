import type { Ray, Vector3 } from 'three';
import { BUILDING_STEP_UP } from '../core/constants';
/**
 * **The floors a tap is picked against**: the height of the highest floor at
 * `(x, z)` no more than a step above `y` (`-Infinity` for none). `TapNavigator`
 * hands in its route map's own (`NavGrid.floorBelow`), the floors of the
 * physics world — every face she could stand on.
 */
export type FloorSampler = (x: number, z: number, y: number) => number;

/**
 * **Whether she can get to a picked surface** — `TapNavigator` hands in its
 * route map's own answer (`NavGrid.canReach`, from where she stands). A
 * surface it says no to is passed through, as a wall or a pane of glass is.
 */
export type ReachTest = (x: number, y: number, z: number) => boolean;

/**
 * "Where would the character stand if I tapped here?"
 *
 * Instead of firing a three.js `Raycaster` at the drawn triangles (which would
 * happily hit the underside of a deck, a pane of glass, or a wall) this walks
 * along the ray asking the floor sampler ({@link FloorSampler}) where the
 * floor is, and stops at the first place the ray is no longer above it.
 *
 * Two things fall out of doing it this way, both of them the reason it is done
 * this way:
 *
 * - **A tap can only ever land somewhere you could actually stand.** Glass,
 *   railings, balloons and shop signs are invisible to it.
 * - **A tap lands on what the child can see.** The surface the ray is tested
 *   against is the **topmost visible** one at each point — the lobby's gallery
 *   deck catches a tap from the floor below, because the deck is right there
 *   in front of her. `visibleCeiling` is what "visible" means: everything, in
 *   an open room or the park (`Infinity`), and only the floors the cutaway
 *   has not faded in the castle — so a tap can never send a child to a floor
 *   they cannot see. Which level the tap chose travels onward in the hit's
 *   own `y`; the router treats the same `x, z` on different levels as
 *   different destinations (`NavGrid`, Decision 11).
 *
 * - **A surface she cannot get to is looked through** when `reachable` is
 *   given. A roof, a canopy or an awning has a top that faces up — a floor to
 *   the sampler, and often one her body fits on — and it stands over the very
 *   floor she is being asked to walk to: from the foot of the Sky Cruiser's
 *   entry stairs on seed 5, the station's roofs covered 154 of the 238 points
 *   of its entry deck on screen, and a tap on one walked her to the ground
 *   under it. So the march carries on along the same ray to the first floor
 *   she can walk to, and lands on the first surface it met only when there is
 *   none.
 *
 * It used to test against the surface within a step of the *walker's feet*
 * instead, which read as level-aware and was the opposite: a tap on the
 * plainly visible deck sailed through it and buried the target at ground
 * level inside the gallery's solid mass, because from down there the deck was
 * "not her floor". Found live, 8 August 2026, diagnosing Jim's mezzanine
 * report.
 */

/**
 * Far enough to cross the whole park from the camera's near plane, which sits
 * `CAMERA_DISTANCE` back from the focus.
 */
const MAX_RAY_DISTANCE = 240;

/**
 * Coarse march step, in metres along the ray.
 *
 * At the camera's 38° pitch this drops the ray about 22 cm per step, so nothing
 * a child can stand on is stepped over; the binary refinement afterwards brings
 * the answer inside a centimetre.
 */
const COARSE_STEP = 0.35;

const REFINE_ITERATIONS = 14;

/**
 * Marches `ray` until it meets the walkable surface and writes the meeting point
 * into `out`. Returns false if the ray leaves the park without touching ground
 * (a tap on the sky).
 *
 * `visibleCeiling` is the height above which surfaces are hidden from the
 * player — `Infinity` wherever everything is on show. Surfaces above it are
 * not candidates, exactly as they are not candidates for a finger.
 */
export function pickWalkablePoint(
  ray: Ray,
  sample: FloorSampler,
  visibleCeiling: number,
  out: Vector3,
  reachable: ReachTest | null = null,
): boolean {
  // `sample(x, z, r)` answers with the highest surface no more than a step
  // above `r`, so this reference makes it answer with the highest surface at
  // or below the visible ceiling. The ceiling itself may be Infinity; the
  // reference must stay a real number for the arithmetic downstream.
  const reference = Math.min(visibleCeiling - BUILDING_STEP_UP, 500);

  // A tap that starts below ground (the camera clipped into a hill) is not a
  // sensible pick; treat it as a miss rather than teleporting to the near plane.
  if (surfaceGap(ray, sample, reference, 0, out) <= 0) return false;

  let previous = 0;
  // Above the surface under the ray — so the next crossing is a meeting with
  // a floor, not the ray still inside the one it just met.
  let above = true;
  let first = false;
  let firstX = 0;
  let firstY = 0;
  let firstZ = 0;
  for (let distance = COARSE_STEP; distance <= MAX_RAY_DISTANCE; distance += COARSE_STEP) {
    const gap = surfaceGap(ray, sample, reference, distance, out);
    if (gap > 0) {
      above = true;
    } else if (above) {
      refine(ray, sample, reference, previous, distance, out);
      if (!reachable || reachable(out.x, out.y, out.z)) return true;
      if (!first) {
        first = true;
        firstX = out.x;
        firstY = out.y;
        firstZ = out.z;
      }
      above = false;
    }
    previous = distance;
  }

  if (!first) return false;
  out.set(firstX, firstY, firstZ);
  return true;
}

/**
 * Height of the ray above the topmost visible surface at `distance` along it.
 * Negative means the ray has passed through that surface. `out` is scratch.
 *
 * The reference is bounded by the **ray's own height**, so a surface the ray
 * has already passed *under* stops being a candidate: a tap through the
 * lobby's walk-through arch lands on the floor the child can see through it,
 * not on the front edge of the landing overhanging it. Before this bound, the
 * march compared the ray against the topmost surface outright, and the first
 * sample under the landing read "below the landing's top" and snapped the tap
 * 3.84 m up onto its edge — the same one-organ-earlier failure the topmost
 * rule itself fixed for the deck, inverted for an overhang.
 */
function surfaceGap(
  ray: Ray,
  sample: FloorSampler,
  reference: number,
  distance: number,
  out: Vector3,
): number {
  ray.at(distance, out);
  return out.y - sample(out.x, out.z, Math.min(reference, out.y));
}

/** Bisects the bracketing interval down to a centimetre and writes the hit. */
function refine(
  ray: Ray,
  sample: FloorSampler,
  reference: number,
  above: number,
  below: number,
  out: Vector3,
): void {
  let low = above;
  let high = below;
  for (let i = 0; i < REFINE_ITERATIONS; i += 1) {
    const middle = (low + high) / 2;
    if (surfaceGap(ray, sample, reference, middle, out) > 0) low = middle;
    else high = middle;
  }
  ray.at(high, out);
  // Snap to the surface itself rather than to wherever on it the ray stopped, so
  // the marker sits flat on the floor — bounded by the ray's own height for the
  // same overhang reason as `surfaceGap`, or the snap would lift a hit made
  // under the landing back up onto its top.
  out.y = sample(out.x, out.z, Math.min(reference, out.y + 0.05));
}
