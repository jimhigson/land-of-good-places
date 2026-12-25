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
 * **Two platforms, one each side of the track** — Jim, 17 Dec 2026: *"there
 * should be two platforms - one on each side of the track for entry and exit.
 * the exit should have a one-way gate that only opens when leaving the ride."*
 * The entry platform is on +X, the exit platform on −X, and each has its own
 * switchback staircase off its +Z end:
 *
 * ```
 *              exit (−X)               track (x = 0)              entry (+X)
 *   z=-3..3    platform x −6.4..−1.2          |          platform x 1.2..6.4, top at STATION_HEIGHT
 *   z=+3       one-way gate across the head of the exit's upper flight
 *   z=3..5.1   lower x −9.8..−6.4 | upper x −6.4..−3.0  |  upper x 3.0..6.4 | lower x 6.4..9.8
 *   z=5.1..6.7 landing x −9.8..−3.0                     |  landing x 3.0..9.8, at half height
 * ```
 *
 * The two are mirror images. The exit is as big as the entry for the track's
 * sake, not the riders': the loop may bend under the station (seed 5's swings
 * 0.35 m across the platforms and 1 m by the landings), and an upper flight
 * nearer the track than 3 m would have the cars brushing its railing.
 *
 * She climbs the entry's lower flight towards +Z from its foot at z = 3, turns
 * on the landing, and climbs the upper flight back towards −Z onto the entry
 * platform. Off the ride she is put down on the exit platform, goes out through
 * its gate and down its stairs the same way round.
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

/**
 * Each platform's edge nearest the track, before a pose centres the station
 * over a bend: the cars' half-width (0.75 m) and {@link STATION_CART_GAP} on
 * a straight, with 0.5 m between them to share out over a bend — the most a
 * loop's tightest turn (12 m) strays across the 6 m of platform is 0.375 m.
 */
export const STATION_PLATFORM_INNER_X = 1.2;
/**
 * **Each platform's far edge** — 5.2 m across, twice the 2.6 m the one deck
 * was, so twice the floor: Jim, 17 Dec 2026, *"make the waiting area about
 * twice its current size, it is too easy now to get stuck behind NPCs due to
 * it being too small of a space"*.
 */
export const STATION_PLATFORM_OUTER_X = 6.4;
/** Half the deck's length along the track: it runs z −3..3, the cart (2.2 m) stopping in its middle. */
export const STATION_PLATFORM_HALF_LENGTH = 3;

/** Risers from the ground to the deck, both flights together; each is `STATION_HEIGHT / 12` = 0.25 m. */
export const STATION_STAIR_RISERS = 12;
/** How deep each step is. */
export const STATION_STAIR_TREAD = 0.42;
/**
 * **How wide each flight is**, on both staircases — 3.4 m, twice the 1.7 m it
 * was: Jim, 17 Dec 2026, *"the stairs should also be twice as wide as they are
 * now to give more space to walk up on"*. She is 1.24 m across, and a railing
 * stands inside each side; the landings span both flights.
 */
export const STATION_FLIGHT_WIDTH = 3.4;
/** How deep the half-way landing is, along the track. */
export const STATION_LANDING_DEPTH = 1.6;

/** How tall the railings are above whatever they edge. */
export const STATION_RAIL_HEIGHT = 1;
/**
 * **The clear air the planner keeps over each deck**: the tallest child with
 * the tallest hat (`TALLEST_CHILD_HEIGHT`, 2.97 m) standing on it, and a hand.
 * It was the roof's underside; the roof went on 19 Dec 2026 (Jim: *"Take the
 * blue roof off the sky ride station, it obscures too much"*), and the air
 * over the deck stayed as tall as it was, so no park's accepted layout moved.
 */
export const STATION_HEADROOM = 3.1;

/**
 * **How far under the line of its treads' noses each flight's underside runs,
 * in risers.** A flight is a slab with treads on top and one smooth, sloped
 * underside (Jim, 17 Dec 2026: *"the bottom of stairs being step-shaped is
 * wasteful - they can be smooth"*), not a stack of columns to the ground. Two
 * risers is as deep as the upper flight can be and still clear the lower
 * flight's top tread beside it at the landing: there its underside comes down
 * exactly onto that tread's height.
 */
export const STATION_SOFFIT_RISERS = 2;
/** How far before the lower flight's first riser she stands to begin the climb. */
export const STATION_FOOT_APPROACH = 0.9;

/**
 * Least air between the cart's side and the deck's inner edge, anywhere along
 * the deck — the pose pushes the station out by however much a bend asks.
 */
export const STATION_CART_GAP = 0.2;

/** How far the platform's posts stand in from the deck's corners: from the ground up into the deck. */
export const STATION_POST_INSET = 0.25;
/** The platform posts' radius. */
export const STATION_POST_RADIUS = 0.16;

/**
 * Where a platform's posts stand along the track at its stairs' end, where one
 * stands in the way of the upper flight: not at the corner, where she steps
 * on or off the flight (or, on the exit platform, where the gate swings), but
 * pulled back along the edge out of her way.
 */
export const STATION_ARRIVAL_POST_Z = 1.6;

/**
 * **The exit's one-way gate**: two leaves across the exit platform's stairs
 * end, hinged this far in from each side of its upper flight (inside the
 * flight's railings, so a leaf swung open lies along one clear of its posts).
 */
export const STATION_GATE_HINGE_IN = 0.24;
/** Between the two leaves' tips, closed. */
export const STATION_GATE_GAP = 0.04;
/** The hinge line, this far back onto the platform from its stairs' end: a closed leaf stands on the deck. */
export const STATION_GATE_SET_BACK = 0.06;
/** A leaf's height, from its foot just over the deck. */
export const STATION_GATE_HEIGHT = 1;
/** How far a leaf swings open, degrees — out, over the stairs, the way she leaves. */
export const STATION_GATE_OPEN_DEGREES = 90;

/**
 * **ENTRANCE and EXIT, over the foot of each staircase** (Jim, 18 Dec 2026:
 * *"needs to be more obvious one is an exit/entrance. Add signs there too"*).
 * Each is an arch: two posts standing on the lower flight's first tread, inside
 * its railings, a beam across them, and on the beam's middle a board carrying
 * the word — turned, as every sign in the park is, to face the one camera
 * (`CAMERA_FACING_YAW`), whichever way the station stands. Inside the
 * staircase's own footprint, so it keeps off the paths and the gate as the
 * stairs do, and leaves the flight {@link STATION_FLIGHT_WIDTH} less its posts
 * to climb.
 *
 * The beam's underside: over the first tread, above the stairs' ramp (never
 * more than a riser over a tread) by the tallest child with the tallest hat
 * (`kid.ts`'s `TALLEST_CHILD_HEIGHT`) and a hand to spare, so she walks under
 * it. The board's underside the same, over every tread it can turn above —
 * both asserted where the model is loaded (`art/models/cruiserStation.ts`).
 */
export const STATION_SIGN_BEAM_Y = 3.6;
/** The beam's depth, top to bottom. */
export const STATION_SIGN_BEAM_HEIGHT = 0.2;
/** The board's underside. */
export const STATION_SIGN_BOARD_Y = 4.3;
/** The board's height. */
export const STATION_SIGN_BOARD_HEIGHT = 0.7;
/** The board's width: a little less than the flight, so turned any way it stays over it. */
export const STATION_SIGN_BOARD_WIDTH = 2.8;
/** Each post's middle, this far in from its flight's edge: clear of the newel at the flight's foot. */
export const STATION_SIGN_POST_IN = 0.3;
/** The arch's middle, this far up the flight from its first riser: over the first tread. */
export const STATION_SIGN_Z_IN = 0.17;

/**
 * **The lift's middle across the track, each platform** (`lift/RideLift.ts`;
 * Jim, 19 Dec 2026: *"rides will need a lift up where they have stairs to get
 * in"*). It stands off the platform's far end, its top door opening onto the
 * deck through a gap in the far-end railing (`cruiser_station_build.py` reads
 * this and the lift's door width for the gap) and its bottom door facing away
 * along the track. Towards the track rather than the outer edge: the crowd's
 * two places to wait are by the outer railing (`cruiserRiders.ts`, x 5.8), and
 * she is stepped out of the lift 2.5 m clear of the nearer.
 */
export const STATION_LIFT_X = 3.3;
