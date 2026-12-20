import { RAIL_RACE_STATION_TOWER_REACH } from '../../art/models/railRaceStation';
import { GROUND_SPHERE_RADIUS } from '../../core/constants';
import { STATION_EDGE_REACH, STATION_LIFT_ACROSS, STATION_LIFT_ALONG } from './stationDimensions';
import { PLAYER_RADIUS } from '../../core/constants';
import { RIDE_LIFT_HALF_DEPTH, RIDE_LIFT_HALF_WIDTH, RIDE_LIFT_STAND_OUT } from '../lift/rideLiftDimensions';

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

/**
 * **How far round the planet the plot may stand**: 30 degrees.
 *
 * The tower stands {@link STATION_EDGE_REACH} *of planet* in from the edge, and
 * the further round the planet that is, the steeper the ground and the less
 * plan it covers ({@link STATION_PLAN_SHORTFALL}). The plot is sized for the
 * worst of that, so its distance from the edge is
 * `STATION_EDGE_REACH - shortfall - tower reach - 1.1`, and that has to stay
 * over `BOUNDARY_CLEARANCE` (2.5 m) or no plot can be placed anywhere — which
 * is exactly what happened on 19 December 2026 when the park grew by half again
 * on a smaller planet and this rim grew with the park (134.7 m on R = 198: a
 * 3.55 m shortfall, the plot 1.08-1.58 m off the edge, 200 restarts of seed 5
 * with no legal station anywhere).
 *
 * So the rim is an angle, not a park proportion. 30 degrees is what the
 * authored 110 m was on the 220 m planet (110 / 220 = sin 30), so the plot keeps
 * the 2.8 m it had off the edge whatever the planet's size.
 */
const STATION_BAND_ANGLE = Math.PI / 6;

/**
 * The furthest from the park's middle the plot may stand — its layout band's
 * rim, handed to the solver as is (`bandRimIsPlanet`).
 */
export const STATION_BAND_MAX = GROUND_SPHERE_RADIUS * Math.sin(STATION_BAND_ANGLE);

/**
 * **How much less plan than planet the bridge covers, at most**: at
 * {@link STATION_BAND_MAX} from the park's middle, the plan length of
 * {@link STATION_EDGE_REACH} of ground running straight out (the worst way it
 * can run). Ground at plan radius `r` is at angle `asin(r / R)` round the
 * planet, and plan radius is `R sin` of the angle.
 */
export const STATION_PLAN_SHORTFALL = (() => {
  const from = STATION_BAND_ANGLE;
  const to = from + STATION_EDGE_REACH / GROUND_SPHERE_RADIUS;
  return STATION_EDGE_REACH - GROUND_SPHERE_RADIUS * (Math.sin(to) - Math.sin(from));
})();

/**
 * How far the tower may sit from the plot's middle, metres: half the nearEdge
 * band, and half the range of the shortfall, since the band is centred on its
 * middle.
 */
export const STATION_SLIDE = 0.25 + STATION_PLAN_SHORTFALL / 2;

/**
 * **How far from the tower's middle its lift reaches** (`stationDimensions.ts`'s
 * {@link STATION_LIFT_ACROSS}): the shaft's far corners, roof and all, and
 * her standing at its bottom door — not drawn in the station's mesh, so not
 * in {@link RAIL_RACE_STATION_TOWER_REACH}, but ground the plot must keep
 * for it all the same.
 */
export const RAIL_RACE_LIFT_REACH = Math.max(
  Math.hypot(STATION_LIFT_ACROSS + RIDE_LIFT_HALF_DEPTH + 0.1, Math.abs(STATION_LIFT_ALONG) + RIDE_LIFT_HALF_WIDTH + 0.1),
  Math.hypot(STATION_LIFT_ACROSS + RIDE_LIFT_HALF_DEPTH + RIDE_LIFT_STAND_OUT + PLAYER_RADIUS, STATION_LIFT_ALONG),
);

export const STATION_FOOTPRINT_RADIUS = Math.max(RAIL_RACE_STATION_TOWER_REACH, RAIL_RACE_LIFT_REACH) + STATION_SLIDE + 0.1;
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
