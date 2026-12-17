import { RAIL_RACE_STATION_TOWER_REACH } from '../../art/models/railRaceStation';
import { GROUND_SPHERE_RADIUS } from '../../core/constants';
import { STATION_EDGE_REACH } from './stationDimensions';

/**
 * **The ground the park reserves for the Rail Race station, and where its
 * booth stands** — read by the park's manifest (`parkManifest.ts`) and by the
 * station's placer (`railRace/station.ts`), so the plot the layout solves and
 * the tower stood on it are one decision.
 *
 * The tower stands so the bridge from its top lands its platform on the edge
 * line, over the wall: {@link STATION_EDGE_REACH} of planet in from the edge,
 * which is a little less of the park's plan — {@link STATION_PLAN_SHORTFALL}
 * at most, out at the band's rim. The plot is the circle round the tower
 * (`RAIL_RACE_STATION_TOWER_REACH`, measured off the shipped mesh) with
 * {@link STATION_SLIDE} of room for the tower to sit wherever that puts it,
 * wherever in its band the plot lands.
 */
export const RAIL_RACE_STATION_PLOT_ID = 'railRaceStation';

/** The furthest from the park's middle the plot may stand — its layout band's rim. */
export const STATION_BAND_MAX = 110;

/**
 * **How much less plan than planet the bridge covers, at most**: at
 * {@link STATION_BAND_MAX} from the park's middle, the plan length of
 * {@link STATION_EDGE_REACH} of ground running straight out (the worst way it
 * can run). Ground at plan radius `r` is at angle `asin(r / R)` round the
 * planet, and plan radius is `R sin` of the angle.
 */
export const STATION_PLAN_SHORTFALL = (() => {
  const from = Math.asin(STATION_BAND_MAX / GROUND_SPHERE_RADIUS);
  const to = from + STATION_EDGE_REACH / GROUND_SPHERE_RADIUS;
  return STATION_EDGE_REACH - GROUND_SPHERE_RADIUS * (Math.sin(to) - Math.sin(from));
})();

/**
 * How far the tower may sit from the plot's middle, metres: half the nearEdge
 * band, and half the range of the shortfall, since the band is centred on its
 * middle.
 */
export const STATION_SLIDE = 0.25 + STATION_PLAN_SHORTFALL / 2;

export const STATION_FOOTPRINT_RADIUS = RAIL_RACE_STATION_TOWER_REACH + STATION_SLIDE + 0.1;
export const STATION_BOUNDING_RADIUS = STATION_FOOTPRINT_RADIUS + 0.5;

/**
 * The plot's bounding circle's distance from the edge: the band that puts the
 * plot's middle within 0.25 m of the middle of where the tower can come to
 * stand. Its floor is over `BOUNDARY_CLEARANCE` (2.5 m), so the lane along the
 * inside of the wall survives, under the bridge.
 */
export const STATION_NEAR_EDGE = {
  min: STATION_EDGE_REACH - STATION_PLAN_SHORTFALL / 2 - STATION_BOUNDING_RADIUS - 0.25,
  max: STATION_EDGE_REACH - STATION_PLAN_SHORTFALL / 2 - STATION_BOUNDING_RADIUS + 0.25,
} as const;

/** The Rail Race booth's plot: its circle round `MINI_GAME_BOOTH_BOX` (corners 2.5 m out). */
export const RAIL_RACE_BOOTH_FOOTPRINT_RADIUS = 2.6;

/**
 * **How far round from straight in front of the stairs the booth may stand**,
 * in degrees about the station plot's middle. Jim, 16 Dec 2026: *"with the
 * entrance stall at the bottom of the stairs"* — the stairs open along the
 * edge's inward normal, so the booth stands on that normal: at the ring's far
 * side (8.8 m out) 10 degrees is 1.5 m to one side, inside the booth's own
 * half-width, so the first step is always behind the booth rather than off to
 * one side of it. The placer turns the station so the first flight starts on
 * whichever side the booth leans to.
 */
export const BOOTH_INWARD_WITHIN_DEGREES = 10;

/**
 * **Where the booth stands: squarely in front of the first step.** Its plot's
 * middle this far from the station plot's — the two plots touching, give or
 * take a metre — on the station's inward normal ({@link BOOTH_INWARD_WITHIN_DEGREES}).
 */
export const BOOTH_NEAR_STATION = {
  min: STATION_FOOTPRINT_RADIUS + RAIL_RACE_BOOTH_FOOTPRINT_RADIUS + 0.2,
  max: STATION_FOOTPRINT_RADIUS + RAIL_RACE_BOOTH_FOOTPRINT_RADIUS + 1.2,
  inwardWithin: BOOTH_INWARD_WITHIN_DEGREES,
} as const;
