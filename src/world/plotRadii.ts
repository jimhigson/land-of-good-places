import { CASTLE_PLOT_REACH } from '../core/constants';
import { RAIL_RACE_STATION_TOWER_REACH } from '../art/models/railRaceStation';
import { ARCADE_BOUNDING_RADIUS } from './arcade/dimensions';
import { BALL_PIT_REACH } from './building/ballPitSize';
import { STATION_PLOT_BOUNDING_RADIUS as CRUISER_STATION_BOUNDING_RADIUS } from './coaster/stationPlot';
import { FAST_BOUNDING_RADIUS } from './fastCoaster/plot';
import { FLUME_BOUNDING_RADIUS } from './flume/plot';
import { LIBRARY_BOUNDING_RADIUS } from './library/layout';
import { PLANETARIUM_BOUNDING_RADIUS } from './planetarium/dimensions';
import { REPTILE_BOUNDING_RADIUS } from './reptileHouse/layout';
import { SPOOKY_HOUSE_BOUNDING_RADIUS } from './spookyHouse/layout';

/**
 * **The ground each attraction claims: the radius of the circle round its
 * plot, metres.** The one owner. The manifest spaces the plots by these
 * (`parkManifest.ts`) and the park's size is worked out from them
 * (`parkSize.ts`), so an attraction cannot be in the park without the park
 * being big enough for it.
 *
 * Nothing here may read the park's or the planet's size: they are read from
 * this. The Rail Race station's plot does need the planet, for a few
 * centimetres of slack, so what stands here is the ground its tower takes and
 * the manifest takes the exact plot from `railRace/stationPlot.ts`.
 */
export const PLOT_RADII = {
  fountain: 10.5,
  building: CASTLE_PLOT_REACH,
  waterFight: 19,
  dodgems: 19,
  ferrisWheel: 13,
  ballPit: BALL_PIT_REACH + 2.45,
  hotel: 9,
  reptileHouse: REPTILE_BOUNDING_RADIUS,
  library: LIBRARY_BOUNDING_RADIUS,
  arcade: ARCADE_BOUNDING_RADIUS,
  planetarium: PLANETARIUM_BOUNDING_RADIUS,
  railRaceStation: RAIL_RACE_STATION_TOWER_REACH + 1,
  'stall.spookyHouse': SPOOKY_HOUSE_BOUNDING_RADIUS,
  cruiserStation: CRUISER_STATION_BOUNDING_RADIUS,
  'stall.facePaint': 3.6,
  'stall.keychain': 3.4,
  fastCoaster: FAST_BOUNDING_RADIUS,
  logFlume: FLUME_BOUNDING_RADIUS,
} as const satisfies Readonly<Record<string, number>>;

/** Every plot in the park. A manifest entry must be one of these. */
export type PlotId = keyof typeof PLOT_RADII;

/** The plots the Dodgems' and the Water Fight's booths had, m², before each stood beside its ride (`ticketBooth/spots.ts`). */
const OLD_BOOTH_GROUND = 2 * Math.PI * 3.4 * 3.4;

/**
 * All the ground the attractions claim, m² — but for the planetarium's, which
 * was added to the park already solved (`scripts/add-planetarium.mts`), and
 * with {@link OLD_BOOTH_GROUND} still counted: it sizes the park and the
 * planet, and with any other total nothing in that park would stand where it
 * was put.
 */
export const CLAIMED_GROUND = Object.entries(PLOT_RADII)
  .filter(([id]) => id !== 'planetarium')
  .reduce((sum, [, r]) => sum + Math.PI * r * r, OLD_BOOTH_GROUND);
