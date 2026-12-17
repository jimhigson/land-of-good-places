/**
 * **The Sky Cruiser's station, as numbers** — the one owner.
 *
 * Jim, 16 December 2026: *"the sky cruiser should look like an actual roller
 * coaster start/end, modelled in blender … a raised platform with a staircase
 * that goes back-and-forth to get up to it … and a booth at the bottom."*
 *
 * A leaf importing nothing, for the reason `cruiserDimensions.ts` is: the
 * Blender scripts read these (`art/blend/cruiser_station_constants.py`, through
 * `blendkit.ts_const`), the game builds and boards from them, and the procgen
 * suite measures against them, and a static import of anything heavier into
 * `test/` would pin the park's seed before the harness sets it.
 *
 * ## The station's own frame
 *
 * Metres, origin on the ground directly under the track's centre line where
 * the cart stops; **+Z along the track towards the staircase end**; **+X away
 * from the track, towards the platform**; +Y up. The model is authored in this
 * frame and placed by a {@link CruiserStationPose} (`cruiserStation.ts`), which
 * may also mirror it so the staircase can sit at either end on either side.
 *
 * ```
 *        track (x = 0)
 *   z=-3 |  platform  x 1.0..3.6, top at STATION_HEIGHT
 *        |
 *   z=+3 |      upper flight x 1.9..3.6 | lower flight x 3.6..5.3  (z 3.0..5.1)
 *        |      landing x 1.9..5.3, z 5.1..6.7, at half height
 * ```
 *
 * She climbs the lower flight towards +Z from its foot at z = 3, turns on the
 * landing, and climbs the upper flight back towards −Z onto the platform.
 */

/**
 * **The platform's top, and the track's height at the station** — one number,
 * because the cart's floor is where she steps off the deck.
 *
 * It was 1.1 m, which on a child 2.12 m tall (`KID_HEIGHT`) is her hip: a
 * plank, not a raised platform, and two of her strides (she steps up 0.62 m)
 * rather than a staircase. 3 m is half as tall again as she is, so the
 * switchback is a real climb.
 */
export const STATION_HEIGHT = 3;

/** How thick the deck is drawn: the headroom under it is {@link STATION_HEIGHT} less this. */
export const STATION_DECK_THICKNESS = 0.3;

/** The deck's edge nearest the track, before a pose pushes it clear of a bend. */
export const STATION_PLATFORM_INNER_X = 1;
/** The deck's far edge. */
export const STATION_PLATFORM_OUTER_X = 3.6;
/** Half the deck's length along the track: it runs z −3..3, the cart (2.2 m) stopping in its middle. */
export const STATION_PLATFORM_HALF_LENGTH = 3;

/** Risers from the ground to the deck, both flights together; each is `STATION_HEIGHT / 12` = 0.25 m. */
export const STATION_STAIR_RISERS = 12;
/** How deep each step is. */
export const STATION_STAIR_TREAD = 0.42;
/** How wide each flight is — she is 1.24 m across, and a railing stands inside each side. */
export const STATION_FLIGHT_WIDTH = 1.7;
/** How deep the half-way landing is, along the track. */
export const STATION_LANDING_DEPTH = 1.6;

/** How tall the railings are above whatever they edge. */
export const STATION_RAIL_HEIGHT = 1;
/**
 * The roof's underside above the deck: the tallest child with the tallest hat
 * (`TALLEST_CHILD_HEIGHT`, 2.97 m) walks under it.
 */
export const STATION_ROOF_CLEARANCE = 3.1;

/** How far before the lower flight's first riser she stands to begin the climb. */
export const STATION_FOOT_APPROACH = 0.9;

/**
 * Least air between the cart's side and the deck's inner edge, anywhere along
 * the deck — the pose pushes the station out by however much a bend asks.
 */
export const STATION_CART_GAP = 0.2;

/** How far the roof's posts stand in from the deck's corners. */
export const STATION_POST_INSET = 0.25;
/** The roof posts' radius. */
export const STATION_POST_RADIUS = 0.16;

/**
 * Half the opening in the deck's track-side railing where she steps into the
 * cart: the cart is 2.2 m long (`CART_BODY_LENGTH`), so 1.4 m either side.
 */
export const STATION_BOARDING_GAP_HALF = 1.4;

/**
 * Where the deck's fourth post stands along the track: not at the outer
 * corner by the stairs, which is where she steps off the upper flight, but
 * pulled back along the outer edge out of her way.
 */
export const STATION_ARRIVAL_POST_Z = 1.6;
