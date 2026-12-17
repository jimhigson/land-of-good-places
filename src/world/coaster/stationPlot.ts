import { STATION_AREAS } from './cruiserStation';

/**
 * **The ground the park reserves for the Sky Cruiser's station** — read by the
 * park's manifest (`parkManifest.ts`), by the cruiser's start-pose search
 * (`procgen/world/coaster/route.ts`), and by the station's placer
 * (`procgen/world/coaster/station.ts`), so the plot the layout solves, the
 * track's stop beside it and the station stood on it are one decision.
 *
 * The Rail Race station's precedent (`railRace/stationPlot.ts`): an ordinary
 * manifest plot, so the layout solver backtracks on it like any plot, and
 * paths and scenery keep off it like any plot. The track's stop is derived
 * from it: the station's frame (`cruiserStation.ts`) is turned about the plot's
 * middle until a loop can be grown from the stop.
 *
 * The plot is the circle round everything the station stands on — deck,
 * flights, landing and the patch at the stairs' foot — centred on the middle
 * of their extent; the track's own stop is inside it, on the deck's open side.
 */
export const CRUISER_STATION_PLOT_ID = 'cruiserStation';

/** The ground-claims feature her walk from the booth to the stairs is committed under (`World`). */
export const CRUISER_WALK_FEATURE = 'cruiserStationWalk';

const X0 = Math.min(...STATION_AREAS.map((area) => area.x0));
const X1 = Math.max(...STATION_AREAS.map((area) => area.x1));
const Z0 = Math.min(...STATION_AREAS.map((area) => area.z0));
const Z1 = Math.max(...STATION_AREAS.map((area) => area.z1));

/** The plot's middle, in the station's own frame (origin on the track at the stop). */
export const STATION_PLOT_CENTRE = { x: (X0 + X1) / 2, z: (Z0 + Z1) / 2 } as const;

/** Everything the station stands on, round {@link STATION_PLOT_CENTRE}, and a little. */
export const STATION_EXTENT_RADIUS = Math.hypot((X1 - X0) / 2, (Z1 - Z0) / 2) + 0.2;

/**
 * **How far the station may slide about its plot** — so the cruiser's
 * start-pose search has more than one spot per heading to grow a loop from
 * (seed 5: 12-32 start poses a restart with none, and every loop grown from
 * them missed the castle). {@link STATION_PLOT_OFFSETS} are where it tries.
 */
export const STATION_PLOT_SLACK = 1.5;

/** The station's middle, offset from its plot's: the plot's own, then a ring at {@link STATION_PLOT_SLACK}. */
export const STATION_PLOT_OFFSETS: readonly { readonly x: number; readonly z: number }[] = [
  { x: 0, z: 0 },
  ...Array.from({ length: 8 }, (_, i) => ({
    x: Math.cos((i / 8) * 2 * Math.PI) * STATION_PLOT_SLACK,
    z: Math.sin((i / 8) * 2 * Math.PI) * STATION_PLOT_SLACK,
  })),
];

/** The plot: the station's extent, wherever in its slack it stands. */
export const STATION_PLOT_RADIUS = STATION_EXTENT_RADIUS + STATION_PLOT_SLACK;
export const STATION_PLOT_BOUNDING_RADIUS = STATION_PLOT_RADIUS + 0.6;

/**
 * **Where the booth stands: a short walk from the foot of the stairs** — its
 * middle this far from the plot's: just clear of the plot's footprint with its
 * own (2.6 m) and a little, so the walk from its counter to the first step is a
 * few strides, not a trek. A near-pair is exempt from the corridor gap, so the
 * two bounding circles may overlap, as the Rail Race's booth and tower do.
 */
export const BOOTH_NEAR_STATION = {
  min: STATION_PLOT_RADIUS + 2.9,
  max: STATION_PLOT_RADIUS + 5.4,
} as const;
