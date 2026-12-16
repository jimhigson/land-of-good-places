import { RAIL_RACE_STATION_TOWER_REACH } from '../../art/models/railRaceStation';
import { STATION_EDGE_REACH } from './stationDimensions';

/**
 * **The ground the park reserves for the Rail Race station, and where its
 * booth stands** — read by the park's manifest (`parkManifest.ts`) and by the
 * station's placer (`railRace/station.ts`), so the plot the layout solves and
 * the tower stood on it are one decision.
 *
 * The tower stands {@link STATION_EDGE_REACH} in from the park's edge, so the
 * bridge from its top lands its platform on the edge line, over the wall. The
 * plot is the circle round the tower (`RAIL_RACE_STATION_TOWER_REACH`, measured
 * off the shipped mesh) with {@link STATION_SLIDE} of room for the tower to sit
 * that exact distance from a curved edge, wherever in its band the plot lands.
 */
export const RAIL_RACE_STATION_PLOT_ID = 'railRaceStation';

/** How far the tower may sit from the plot's middle, metres: half the nearEdge band. */
export const STATION_SLIDE = 0.25;

export const STATION_FOOTPRINT_RADIUS = RAIL_RACE_STATION_TOWER_REACH + STATION_SLIDE + 0.1;
export const STATION_BOUNDING_RADIUS = STATION_FOOTPRINT_RADIUS + 0.8;

/**
 * The plot's bounding circle's distance from the edge: the band that puts the
 * plot's middle within {@link STATION_SLIDE} of {@link STATION_EDGE_REACH}.
 * Its floor is over `BOUNDARY_CLEARANCE` (2.5 m), so the lane along the inside
 * of the wall survives, under the bridge.
 */
export const STATION_NEAR_EDGE = {
  min: STATION_EDGE_REACH - STATION_BOUNDING_RADIUS - STATION_SLIDE,
  max: STATION_EDGE_REACH - STATION_BOUNDING_RADIUS + STATION_SLIDE,
} as const;

/**
 * **Where the booth stands: at the foot of the stairs.** Its middle this far
 * from the station's — just clear of the tower, the booth's own corner
 * (2.75 m from its middle, `MINI_GAME_BOOTH_BOX`) included — and no nearer the
 * wall than the tower is ({@link BOOTH_NEAR_EDGE_MIN}), so it stands on the
 * stairs' open side, and the placer turns the station so the first flight
 * starts on the booth's side.
 */
export const BOOTH_NEAR_STATION = {
  min: RAIL_RACE_STATION_TOWER_REACH + 2.8,
  max: RAIL_RACE_STATION_TOWER_REACH + 3.8,
} as const;

/** The booth's bounding circle (3.4 m) no nearer the edge than the tower's middle is. */
export const BOOTH_NEAR_EDGE_MIN = STATION_EDGE_REACH - 3.4;
