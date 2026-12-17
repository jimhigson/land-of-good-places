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
 * near its edge, and a bridge from its top landing out over the boundary wall
 * to a platform at the edge line, beside the ride. It is modelled in Blender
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
 * where the bridge goes. The first flight is on `+X`; the placer mirrors the
 * whole station when the booth stands on the other side, so the first step is
 * always on the booth's side.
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

/** Width of one lane of stairs, metres: room for her (1.24 m) and a rail each side. */
export const STATION_LANE_WIDTH = 1.8;

/** Depth of a landing at either end of the flights, metres. */
export const STATION_LANDING_DEPTH = 1.9;

/** Thickness of a landing, the bridge and the platform, metres. */
export const STATION_SLAB = 0.25;

/** Height of every railing over what she walks on, metres. */
export const STATION_RAIL_HEIGHT = 1.0;

/** Width of the bridge from the top landing to the platform, metres. */
export const STATION_BRIDGE_WIDTH = 2.4;

/** The platform at the bridge's end: along the wall, and out from the edge line. */
export const STATION_PLATFORM_WIDTH = 3.8;
export const STATION_PLATFORM_DEPTH = 2.2;

/**
 * **How far the platform's end is from the tower's middle**, metres along the
 * station's `-Z` (and so along the planet, once it is stood on it): the bridge
 * reaches exactly this far, and the placer stands the tower so the platform's
 * end comes down on the edge line, over the wall (`railRace/station.ts`).
 *
 * 9 m rather than the 8.2 the tower and the wall's lane need: a plan metre at
 * the park's rim is a little less than a metre of the planet, so the tower
 * stands up to a metre nearer the wall than this, and its plot has to allow
 * for that and still keep `BOUNDARY_CLEARANCE` (`railRace/stationPlot.ts`).
 */
export const STATION_EDGE_REACH = 9.0;
