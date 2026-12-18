import { CRUISER_STATION_PLOT_ID } from '../../../src/world/coaster/stationPlot';
import { clearOfPlots, placedEntry } from '../../../src/world/parkLayout';
// One owner of "far enough inside the edge to stand", shared with every ride's
// exit — see `solve.ts`'s note on why it lives on the boundary.
import { EXIT_INSIDE_EDGE, PARK_BOUNDARY } from '../../../src/world/boundary';

/** Clear of every plot by this much — the margin every ride's exit keeps (`railRace/plan.ts`). */
const EXIT_PLOT_MARGIN = 2.6;
/** How far past the plot's reach the search may go before it gives up. */
const SEARCH_REACH = 14;

/**
 * **Where the path brings her to the Sky Cruiser** — the station's doormat,
 * and the ride's `exit` node in the walk network (`paths.ts` spurs to it).
 *
 * Jim, 17 December 2026: *"I don't think the sky cruiser needs a separate
 * tickets booth actually - just walking up the steps and onto the platform
 * should provide a 'ride it' option."* With no booth to walk from, the path
 * ends here, beside the station's plot, and she walks the last few metres to
 * the foot of the stairs and climbs them herself.
 *
 * **Decided from the plot alone, before the loop.** Three things must agree on
 * it, and they come in this order: the loop's start-pose search keeps only
 * stops whose stairs face it (`route.ts`'s `stationSpots`), the paths run to it,
 * and the station's planner, which comes after the paths, keeps only poses whose
 * foot she can walk to from it (`station.ts`). A point derived from the loop or
 * the station could not be known to the first of those.
 *
 * Out from the plot towards the castle first — the loop is woven round it, and
 * it is where she comes from — fanning either side at every distance until the
 * ground is clear of every plot and a lane inside the park's edge. Deterministic
 * in the layout, so the game and every check ask it and get the same point.
 */
export function cruiserStationExit(): { exitX: number; exitZ: number } {
  const plot = placedEntry(CRUISER_STATION_PLOT_ID);
  const castle = placedEntry('building');
  const towards = Math.atan2(castle.z - plot.z, castle.x - plot.x);
  const bearings: number[] = [0];
  for (let step = 1; step <= 12; step += 1) bearings.push((step * Math.PI) / 12, (-step * Math.PI) / 12);
  const start = plot.boundingRadius + EXIT_PLOT_MARGIN;
  for (let distance = start; distance <= start + SEARCH_REACH; distance += 0.5) {
    for (const offset of bearings) {
      const x = plot.x + Math.cos(towards + offset) * distance;
      const z = plot.z + Math.sin(towards + offset) * distance;
      if (!clearOfPlots(x, z, EXIT_PLOT_MARGIN)) continue;
      if (PARK_BOUNDARY.distanceToEdge(x, z) < EXIT_INSIDE_EDGE) continue;
      return { exitX: x, exitZ: z };
    }
  }
  // A layout whose station plot has no clear ground round it at all. Loud,
  // never a point already measured to be inside something: the park's driver
  // backtracks from a throw like any other refusal.
  throw new Error(
    `no clear ground for the Sky Cruiser's path to end at, within ${SEARCH_REACH} m of its station's plot at (${plot.x.toFixed(1)}, ${plot.z.toFixed(1)})`,
  );
}
