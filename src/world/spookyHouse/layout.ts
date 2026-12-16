import { BUILT_SOLID_MARGIN, SPUR_PAVED_REACH } from '../../core/constants';
import {
  SPOOKY_HOUSE_GROUND_REACH,
  SPOOKY_HOUSE_HALF_DEPTH,
  SPOOKY_HOUSE_HALF_WIDTH,
  SPOOKY_HOUSE_PLAN_REACH,
} from './dimensions';

/**
 * **Where the Spooky House stands in the park, and where she stands at it** —
 * derived from the house's own numbers (`dimensions.ts`), the Library's way
 * (`library/layout.ts`).
 */

/** The front of everything that comes down to the ground: the door's boards. */
export const SPOOKY_HOUSE_FRONT_Z = SPOOKY_HOUSE_HALF_DEPTH + SPOOKY_HOUSE_GROUND_REACH;

/**
 * The plot: the house turns to face the camera and plots are axis-aligned, so
 * it is the circle that holds the house at child height at any turn — its
 * ground-level corner's distance from the middle.
 */
export const SPOOKY_HOUSE_FOOTPRINT_RADIUS = Math.hypot(
  SPOOKY_HOUSE_HALF_WIDTH + SPOOKY_HOUSE_GROUND_REACH,
  SPOOKY_HOUSE_FRONT_Z,
);

/** The ink outline's reach past the mesh, the Library's allowance. */
const OUTLINE_ALLOWANCE = 0.1;

/** The manifest's bounding radius: every drawn vertex, eaves and outline included, stands inside it. */
export const SPOOKY_HOUSE_BOUNDING_RADIUS = SPOOKY_HOUSE_PLAN_REACH + OUTLINE_ALLOWANCE;

/**
 * **Where she stands to go in**, out from the middle along the door's facing —
 * the layout's doormat (`parkManifest.ts`'s `door.reach`) and the stall's stand
 * point (`stallPlacement.ts`) both, so the path arrives where she presses. A
 * spur's paved half-width (plus the router's margin) out past the door's
 * boards, as the Library's and the arcade's doormats stand.
 */
export const SPOOKY_HOUSE_DOOR_REACH = SPOOKY_HOUSE_FRONT_Z + SPUR_PAVED_REACH + BUILT_SOLID_MARGIN;
