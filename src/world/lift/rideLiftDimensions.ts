/**
 * **A ride's lift, as numbers** — the one owner, in a leaf that imports
 * nothing, so the Blender scripts of the stations it stands beside can read
 * the gap its doors need in their railings (`blendkit.ts_const`), and the
 * planners can reserve its ground, without dragging the game in.
 *
 * ## The lift's own frame
 *
 * Metres; origin in the middle of the shaft, on the **bottom stop's floor**;
 * `+Y` up; `+Z` out of the **top** door (onto the deck it serves) and `−Z` out
 * of the **bottom** door (onto the ground). The car is open at both ends — a
 * through car, as a real one beside a platform is — so she rolls in at one end
 * and out of the other without turning round.
 *
 * Every number is a plain literal so `ts_const` can read it.
 */

/**
 * **Half the shaft across the doors**, metres (x): the doorway, a jamb and a
 * post each side, and no more. The Skyride's track bends towards its entry
 * lift on some parks: 3 m wide, the shaft stood in the car's way on seeds 3, 6
 * and 10. At this the least gap to the car on the sixteen checked-in parks is
 * 0.27 m (seed 3), over the 0.2 m the deck itself keeps (`STATION_CART_GAP`).
 */
export const RIDE_LIFT_HALF_WIDTH = 1.1;

/** Half the shaft from door to door, metres (z). */
export const RIDE_LIFT_HALF_DEPTH = 1.3;

/**
 * **Half the clear doorway**, metres: 1.6 m wide. She is 1.24 m across
 * (`PLAYER_RADIUS` 0.62), in her chair or out of it — the chair is built
 * inside that radius (`feat/wheelchair`'s HANDOFF).
 */
export const RIDE_LIFT_DOOR_HALF_WIDTH = 0.8;

/** The doorway's height over the floor it opens on. */
export const RIDE_LIFT_DOOR_HEIGHT = 2.45;

/** Inside the car, floor to ceiling. */
export const RIDE_LIFT_CAR_HEIGHT = 2.55;

/** The car's floor slab and its ceiling's, each. */
export const RIDE_LIFT_CAR_SLAB = 0.12;

/** Air over the car's ceiling at the top stop, under the shaft's roof. */
export const RIDE_LIFT_HEADROOM = 0.33;

/** The roof slab over the shaft. */
export const RIDE_LIFT_ROOF = 0.18;

/** The lemon ball on the roof: its middle over the roof's top, and its radius. */
export const RIDE_LIFT_FINIAL_RISE = 0.16;
export const RIDE_LIFT_FINIAL_RADIUS = 0.22;

/**
 * **How far the lift's crown — the top of the ball on its roof — stands over
 * its top stop's floor**: what a ride going by must clear
 * (`procgen/world/coaster/station.ts`). Derived, so not one `ts_const` reads.
 */
export const RIDE_LIFT_CROWN_OVER_TOP =
  RIDE_LIFT_CAR_HEIGHT + RIDE_LIFT_CAR_SLAB + RIDE_LIFT_HEADROOM + RIDE_LIFT_ROOF + RIDE_LIFT_FINIAL_RISE + RIDE_LIFT_FINIAL_RADIUS;

/** Half the car across (x), inside its glass sides. */
export const RIDE_LIFT_CAR_HALF_WIDTH = 0.85;

/** Half the car door to door (z): its open ends stop just inside the shaft's leaves. */
export const RIDE_LIFT_CAR_HALF_DEPTH = 1.1;

/** How far below the bottom stop's floor the shaft's plinth reaches, for ground that falls away round it. */
export const RIDE_LIFT_BURY = 1.0;

/**
 * **How far the bottom stop's floor stands over the highest lawn under the
 * shaft** — a kerb's height, so the car's floor (and its doors' ink) never lies
 * in the lawn's plane. Flush with it, the car floor sat 7-8 mm over the grass
 * across 2.6 m² on seed 0, a seam `check:coplanar` rejected the park for.
 */
export const RIDE_LIFT_FLOOR_OVER_LAWN = 0.04;

/**
 * **How far out of a door she stands to call it, and is stepped out to** — from
 * the shaft's face to her middle: her radius (0.62 m) and room to spare, so
 * the put-down rule never has to move her off the shaft.
 */
export const RIDE_LIFT_STAND_OUT = 1.1;

/** How fast the car climbs or falls with her in it, metres a second. */
export const RIDE_LIFT_SPEED = 2.5;

/** How fast an empty car comes when called — never make a child wait. */
export const RIDE_LIFT_CALL_SPEED = 9;
