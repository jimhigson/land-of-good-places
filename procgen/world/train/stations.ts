import { type TrainRoute } from '../../../src/world/train/route';
import { type Vec2 } from '../../../src/world/rail/segments';
import { Vector3 } from 'three';
import { chosenCrossingCorridor, stationCrossingConflict } from '../../../src/world/train/crossingKeepOut';
import { clearOfPlots } from '../../../src/world/parkLayout';
import { COASTER_PLANS } from '../../../src/world/coaster/plan';
import { terrainHeight } from '../../../src/world/terrain';
import { stationSpread } from '../../../src/world/train/clearance';
import { STATION_SEEDS, STATION_SEED_RADIUS } from '../../../src/world/train/stationSeeds';
import { stationStand, type PlannedStation } from '../../../src/world/train/plan';
import { PARK_BOUNDARY } from '../../../src/world/boundary';
import { registerPlanCache } from '../../../src/boot/planCaches';

// The cruiser's low run, sampled once per decided cruiser; forgotten with it.
let cruiserLowXs: Float64Array | null = null;
let cruiserLowZs: Float64Array | null = null;
registerPlanCache(() => {
  cruiserLowXs = null;
  cruiserLowZs = null;
});
/**
 * **Where the railway's stations stand.** The game reads the stations from the
 * park file; this is build-time only.
 */

/** Ground between a platform's middle and the park's wall, metres: to where its path comes in, and the path. */
const ROOM_BEHIND = 8;

/** How finely the loop is searched for a stand, metres. */
const STATION_SEARCH_STEP = 2;

/** Somewhere along the loop a platform could stand. */
interface Stand {
  readonly distance: number;
  readonly x: number;
  readonly z: number;
  /** Clear of the plots and of the loop's own chosen crossing. */
  readonly clear: boolean;
  /** Clear of the crossing, whatever else is wrong with it. */
  readonly sparesTheCrossing: boolean;
  /** How poor a place it is, lowest best, before any station's own bearing is asked. */
  readonly score: number;
}

/** Every stand round the whole loop, scored. */
function standsRoundTheLoop(route: TrainRoute): readonly Stand[] {
  const tangent = new Vector3();
  const centre = new Vector3();
  // The loop was grown from a crossing where a bridge provably fits (#427), and
  // a station on it takes the bridge away: `crossingKeepOut.ts` owns the test.
  const crossingWindow: Vec2 = { x: 0, z: 0 };
  const corridor = chosenCrossingCorridor(
    route.flatPointAt(0, { x: 0, z: 0 }),
    route.tangentAt(0, new Vector3()),
  );
  const stands: Stand[] = [];
  for (let distance = 0; distance < route.length; distance += STATION_SEARCH_STEP) {
    const { standX, standZ } = stationStand(route, distance);
    route.tangentAt(distance, tangent);
    route.pointAt(distance, centre);

    // A platform either side of the track, each with room on it and out to where its path comes in.
    const across = (x: number, z: number): readonly [number, number] => [2 * centre.x - x, 2 * centre.z - z];
    const [farX, farZ] = across(standX, standZ);
    const blocked = [[standX, standZ], [farX, farZ]].some(([x, z]) => [-2.6, 0, 2.6].some((along) => {
      const [px, pz] = [x! + tangent.x * along, z! + tangent.z * along];
      return !clearOfPlots(px, pz, 1.7) || PARK_BOUNDARY.distanceToEdge(px, pz) < ROOM_BEHIND;
    }));
    // Where a track runs straight at the middle of the park, a platform beside
    // it walls off its own approach; along the rim it stands open to the park.
    const radius = Math.hypot(centre.x, centre.z) || 1;
    const radialDot = Math.abs((tangent.x * centre.x + tangent.z * centre.z) / radius);
    const off = Math.hypot(standX - centre.x, standZ - centre.z) || 1;
    const parkX = (standX - centre.x) / off;
    const parkZ = (standZ - centre.z) / off;
    const approachBlocked = [4, 7].some((reach) => !clearOfPlots(standX + parkX * reach, standZ + parkZ * reach, 2) || !clearOfPlots(farX - parkX * reach, farZ - parkZ * reach, 2));
    // Not under the Sky Cruiser's low run: real track over a platform (seed 11).
    const cruiserLow = nearCruiserLowCorridor(standX, standZ, 8) || nearCruiserLowCorridor(farX, farZ, 8);
    const conflict = stationCrossingConflict(distance, route.length, corridor, (d) =>
      route.flatPointAt(d, crossingWindow),
    );
    const sparesTheCrossing = !conflict.alongLoop && !conflict.inSpace;
    stands.push({
      distance,
      x: standX,
      z: standZ,
      clear: sparesTheCrossing && !blocked,
      sparesTheCrossing,
      score: (approachBlocked ? 120 : 0) + (cruiserLow ? 400 : 0) + radialDot * 30 + radius * 0.35,
    });
  }
  return stands;
}

/**
 * The Sky Cruiser's low-flying sample points, walked once and kept.
 *
 * {@link standsRoundTheLoop} asks {@link nearCruiserLowCorridor} for every
 * stand round the loop, and each call used
 * to re-walk the whole cruiser curve through `pointAt` (an arc-length lookup
 * per sample). The walk depends only on the cruiser's solved route, so it is
 * the same walk every time: same `d` sequence, same height test, same points
 * in the same order. Caching it changes when the points are computed, never
 * which points come back — the queries below compare against an identical
 * list and so return identical booleans.
 */
function cruiserLowPoints(): { readonly xs: Float64Array; readonly zs: Float64Array } {
  if (!cruiserLowXs || !cruiserLowZs) {
    const cruiser = COASTER_PLANS.cruiser.route;
    const probe = new Vector3();
    const xs: number[] = [];
    const zs: number[] = [];
    for (let d = 0; d < cruiser.length; d += 3) {
      cruiser.pointAt(d, probe);
      if (probe.y - terrainHeight(probe.x, probe.z) >= 5.9) continue;
      xs.push(probe.x);
      zs.push(probe.z);
    }
    cruiserLowXs = Float64Array.from(xs);
    cruiserLowZs = Float64Array.from(zs);
  }
  return { xs: cruiserLowXs, zs: cruiserLowZs };
}


/** Is (x, z) within `reach` of anywhere the Sky Cruiser flies low? */
function nearCruiserLowCorridor(x: number, z: number, reach: number): boolean {
  const { xs, zs } = cruiserLowPoints();
  for (let i = 0; i < xs.length; i += 1) {
    if (Math.hypot((xs[i] ?? 0) - x, (zs[i] ?? 0) - z) < reach) return true;
  }
  return false;
}


/** A stand for each station, and how well they are spread: 1 or more keeps the minimum. */
interface Arrangement {
  readonly stands: readonly Stand[];
  readonly spread: number;
}

/**
 * **One stand for every station, chosen together**: the best places that keep
 * the stations the minimum apart (`clearance.ts`'s {@link stationSpread}), or
 * where no places do, the ones furthest apart.
 *
 * Together, over the whole loop, because each station on its own bearing is
 * not enough: a loop that does not go round the middle of the park has one
 * stretch nearest to both bearings, and both stations went there (park 5: 19 m
 * apart on a loop of 235 m; Jim, 26 December 2026).
 */
function arrange(route: TrainRoute, stands: readonly Stand[]): Arrangement | null {
  const targets = STATION_SEEDS.map((seed) =>
    route.distanceNear(seed.bearingX * STATION_SEED_RADIUS, seed.bearingZ * STATION_SEED_RADIUS),
  );
  let best: readonly Stand[] | null = null;
  let bestSpread = 0;
  let bestScore = Infinity;
  const chosen: Stand[] = [];
  const place = (index: number, spread: number, score: number): void => {
    // Past the minimum, further apart is no better: then the places decide.
    const kept = Math.min(1, spread);
    if (kept < bestSpread || (kept === bestSpread && score >= bestScore)) return;
    if (index === targets.length) {
      best = [...chosen];
      bestSpread = kept;
      bestScore = score;
      return;
    }
    for (const stand of stands) {
      let here = spread;
      for (const other of chosen) here = Math.min(here, stationSpread(stand, other, route.length, targets.length));
      if (here <= 0) continue;
      chosen.push(stand);
      const off = route.forwardGap(targets[index] as number, stand.distance);
      place(index + 1, here, score + stand.score + Math.min(off, route.length - off) * 0.2);
      chosen.pop();
    }
  };
  place(0, Infinity, 0);
  return best && { stands: best, spread: bestSpread };
}

/**
 * **Has this loop room for its stations, the minimum apart, all on clear
 * ground?** Asked of each loop as it closes (`route.ts`), so a loop without is
 * passed over there and {@link planStations} is not left to make do.
 */
export function stationsHaveRoom(route: TrainRoute): boolean {
  const found = arrange(route, standsRoundTheLoop(route).filter((stand) => stand.clear));
  return found !== null && found.spread >= 1;
}

export function planStations(route: TrainRoute): readonly PlannedStation[] {
  const all = standsRoundTheLoop(route);
  // Clear ground first; failing that, anywhere but on the crossing, because a
  // park with no bridge is no park (#414); failing that, anywhere.
  const found =
    arrange(route, all.filter((stand) => stand.clear)) ??
    arrange(route, all.filter((stand) => stand.sparesTheCrossing)) ??
    arrange(route, all);
  if (!found) throw new Error(`planStations: a loop of ${route.length.toFixed(1)} m holds no ${STATION_SEEDS.length} stations`);
  if (found.spread < 1) {
    // eslint-disable-next-line no-console
    console.warn(
      `planStations: no places keep the stations the minimum apart; took the furthest apart, ${(found.spread * 100).toFixed(0)}% of it`,
    );
  }
  return stationsAt(route, found.stands.map((stand) => stand.distance));
}

/** The stations as planned, standing at these distances along the loop. */
export function stationsAt(route: TrainRoute, distances: readonly number[]): readonly PlannedStation[] {
  return STATION_SEEDS.map((seed, index) => {
    const distance = distances[index] as number;
    const { standX, standZ } = stationStand(route, distance);
    const tangent = route.tangentAt(distance, new Vector3());
    // Away from the track, through the stand — the platform's park side.
    const centre = route.pointAt(distance, new Vector3());
    const off = Math.hypot(standX - centre.x, standZ - centre.z) || 1;
    const parkX = (standX - centre.x) / off;
    const parkZ = (standZ - centre.z) / off;
    return {
      index,
      name: seed.name,
      accent: seed.accent,
      distance,
      standX,
      standZ,
      approachX: standX + tangent.x * 3.5,
      approachZ: standZ + tangent.z * 3.5,
      // Straight out into the park from the platform's centre. From here the
      // remaining legs run lead -> approach -> stand entirely in the
      // platform's furniture-free (+tangent) half-plane: in platform
      // coordinates the lead is (along 0, park 6) and the approach
      // (along 3.5, park 0), so the connecting segment never enters the
      // negative-along half where the canopy posts stand — measured 2.8 m
      // clear of the nearest post, against the graph's 0.7 m requirement. A
      // lead past the platform's far END was tried first and made things
      // worse: a spur arriving from anywhere in the park then had to sweep
      // the whole frontage to get there, 0.3 m from the posts.
      leadX: standX + parkX * 6,
      leadZ: standZ + parkZ * 6,
    };
  });
}
