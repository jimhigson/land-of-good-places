/**
 * **The Rail Race station's numbers — the one owner, in a module that imports
 * nothing.**
 *
 * Jim, 16 Dec 2026: *"like the sky cruiser, the rail race needs a platform and
 * stairs leading up to it (over the park wall) modelled in blender, probably
 * with 50% or 100% more stairs this time, and with the entrance stall at the
 * bottom of the stairs."*
 *
 * The station is a tower of back-and-forth flights standing inside the park
 * near its edge, a bridge from its top landing to the edge line, and from there
 * a platform out over the boundary wall that runs right up to the ride's
 * innermost track (Jim, 17 Dec 2026: *"the stairs need to lead to a platform
 * that actually joins onto the track with no gap, like the sky ride"*). It is
 * modelled in Blender
 * (`art/blend/rail_race_station_build.py`), which reads every number here with
 * `ts_const` and asserts the mesh it emits against them; the game measures the
 * mesh's plan off the shipped `.glb` (`art/models/railRaceStation.ts`) for the
 * plot the park solves. So each number is written exactly once.
 *
 * Every number is a plain literal so `ts_const` can read it, and so this
 * module can be a leaf (`railRace/dimensions.ts` says why that matters).
 *
 * ## The frame
 *
 * Origin on the ground at the middle of the tower; `+Y` up; `+Z` into the
 * park (the stairs' open face, where she walks in); `-Z` out towards the wall,
 * where the bridge and the platform go. The first flight is on `+X`; the
 * placer mirrors the whole station so the first flight is on the side the
 * camera looks from.
 */

/**
 * How many flights the stairs climb, back and forth. Five: the top landing is
 * at the back, where the bridge leaves for the wall. Ten risers a flight, so
 * fifty steps in all.
 */
export const STATION_FLIGHT_COUNT = 5;

/** Risers in one flight: nine treads, then the landing is the tenth. */
export const STATION_RISERS_PER_FLIGHT = 10;

/**
 * One riser, metres. Ten of them make a flight of 1.7 m, and two flights is
 * the headroom between a flight and the one over it in the same lane — 3.4 m
 * less the slab, over the tallest child in the tallest hat (2.97 m,
 * `TALLEST_CHILD_HEIGHT`). The build asserts it.
 */
export const STATION_RISER = 0.17;

/** One tread, front to back, metres. */
export const STATION_TREAD = 0.32;

/**
 * Width of one lane of stairs, metres — and so of the landings, which span both
 * lanes. Doubled from 1.8 (Jim, 17 Dec 2026: *"the stairs are also too narrow
 * for this player model which makes them difficult to walk up, make wider by
 * double"*): she is 1.24 m across, so 1.8 left her 0.28 m a side to the rails.
 */
export const STATION_LANE_WIDTH = 3.6;

/**
 * Depth of a landing at either end of the flights, metres — the turnarounds
 * between flights, and the top one the bridge leaves from (they stand in one
 * stack, so they are one depth). Doubled from 1.9 (Jim, 17 Dec 2026: *"the
 * small landings between flights need to be about twice as deep too"*), once
 * the lanes were doubled and she had room to climb but not to turn.
 */
export const STATION_LANDING_DEPTH = 3.8;

/** Thickness of a landing, the bridge and the platform, metres. */
export const STATION_SLAB = 0.25;

/** Height of every railing over what she walks on, metres. */
export const STATION_RAIL_HEIGHT = 1.0;

/** Width of the bridge from the top landing to the platform, metres. */
export const STATION_BRIDGE_WIDTH = 2.4;

/** The platform's width, along the wall and the track. */
export const STATION_PLATFORM_WIDTH = 3.8;

/**
 * **How far the edge line is from the tower's middle**, metres along the
 * station's `-Z` (and so along the planet, once it is stood on it): the bridge
 * reaches exactly this far, the platform starts here, and the placer stands
 * the tower so this line comes down on the park's edge line, over the wall
 * (`railRace/station.ts`). The platform's legs stand in the wall here.
 *
 * 12.3 m: the tower's plot is the circle round its corners
 * (`railRace/stationPlot.ts`), and that circle has to keep
 * `BOUNDARY_CLEARANCE` (2.5 m) from the edge with the tower slid up to a
 * metre nearer the wall than this (a plan metre at the park's rim is a little
 * less than a metre of the planet). With the stairs doubled in width and the
 * landings in depth (17 Dec 2026) the circle is 8.2 m round, so the band it
 * may stand in is 2.81-3.31 m from the edge. It grew with the tower each time
 * (9 m, then 10.5 m): too short, and the band falls under the clearance and no
 * layout can place the station at all — at 10.5 m with these landings it was
 * 1.30-1.80 m.
 *
 * The shipped mesh's bridge is drawn 15.1 m out (19 Dec 2026, when the lift
 * had ground of its own in the plot); the game fits it to this
 * (`art/models/railRaceStation.ts`'s `stationFitMatrix`), as it fits the
 * platform to the track.
 */
export const STATION_EDGE_REACH = 12.3;

/**
 * **How far the platform runs past the edge line, out to the ride**, metres,
 * as drawn (`railRaceStation.glb`): from the edge line over the wall to the
 * walk-past ring's innermost track, which stands 4-5 m outside the edge.
 *
 * The ring's distance from the edge line, seen from the tower, varies a little
 * with how far from the park's middle the station stands (the ride leans out
 * with the planet more than the tower does), and the track's height varies
 * with its hills. So the game fits the drawn platform to the track it stands
 * beside on each park — stretched out to it, lifted level with its rails, the
 * bridge ramping up or down to meet it (`railRace/station.ts`'s
 * `railRaceStationPier`) — within the limits below, which the park's plan
 * holds the station to.
 */
export const STATION_TRACK_REACH = 4.5;

/** The least and most the platform may be stretched to on a park, metres. */
export const STATION_TRACK_REACH_MIN = 3.6;
export const STATION_TRACK_REACH_MAX = 5.8;

/**
 * Air between the platform's far end and the side of a cart going by on the
 * innermost track, metres: the platform's edge is right against the track, as
 * the Sky Cruiser's deck is against its cart.
 */
export const STATION_CART_GAP = 0.2;

/**
 * The most the bridge may climb or fall from the top landing to bring the
 * platform level with the innermost rail, metres: about one in six over the
 * bridge.
 */
export const STATION_TRACK_RISE_MAX = 1.0;

/**
 * **The lift beside the stairs** (`lift/RideLift.ts`; Jim, 19 Dec 2026:
 * *"rides will need a lift up where they have stairs to get in"*): its shaft's
 * middle in the station's frame, on the first flight's side (`+X`, the side
 * the camera looks from, so the car is seen climbing) beside the top landing.
 * Its top door opens towards the tower, onto the top landing through a gap in
 * its side railing (`rail_race_station_build.py` reads these); its bottom
 * door faces out, away from the tower.
 *
 * Across: the corner posts' outer faces (3.83 m) and a 12 cm gap, then the
 * shaft's half depth (1.3 m, `rideLiftDimensions.ts`). Along: the middle of
 * the top landing, half way between the tower's back face and where the last
 * flight meets it.
 */
export const STATION_LIFT_ACROSS = 5.25;
export const STATION_LIFT_ALONG = -3.34;
