import { BUILT_SOLID_MARGIN, PLAYER_RADIUS, SPUR_PAVED_REACH } from '../../core/constants';
import type { PortalBand } from '../tapSpacing';
import {
  SPOOKY_HOUSE_DOOR_HALF_WIDTH,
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

/**
 * How close to the door's boards she comes before the door takes her in:
 * 0.4 m short of touching them — she walks into the door, she does not have
 * to press her nose to it, and walking past the house a step out from its
 * front does not cross it.
 */
const DOOR_BAND_REACH = 0.4;

/**
 * **Walking into the door** — the band in front of it that, crossed, takes her
 * in (`minigames/stalls.ts`, by `tapSpacing.ts`'s `bandWalkedThrough`), the way
 * every building's door does (Jim, 17 Dec 2026: *"need to be able to enter it
 * by waking into the door"*). As wide as the door; from the walls out to
 * {@link DOOR_BAND_REACH} short of her body touching the boards
 * ({@link SPOOKY_HOUSE_FRONT_Z} plus {@link PLAYER_RADIUS}), so the doormat,
 * where she stands to press, lies well outside it.
 *
 * `x`, `z` and `facing` are the house's in plain world terms — the stall's
 * position and turn — exactly as its stand point is: the lean is what she sees,
 * not where she walks.
 */
export function spookyHouseDoorBand(x: number, z: number, facing: number, y: number): PortalBand {
  const inner = SPOOKY_HOUSE_HALF_DEPTH;
  const outer = SPOOKY_HOUSE_FRONT_Z + PLAYER_RADIUS + DOOR_BAND_REACH;
  const middle = (inner + outer) / 2;
  return {
    what: "the Spooky House's door",
    centreX: x + Math.sin(facing) * middle,
    centreZ: z + Math.cos(facing) * middle,
    halfAlong: (outer - inner) / 2,
    halfAcross: SPOOKY_HOUSE_DOOR_HALF_WIDTH,
    yaw: facing,
    y,
    ownZoneId: 'stall:spookyHouse',
  };
}
