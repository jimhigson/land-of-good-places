import {
  FLIGHTS,
  FLIGHTS_Z0,
  LANDING_Z1,
  SIDE_SIGN,
  STATION_AREAS,
  STATION_EXIT_FOOT,
  STATION_FOOT,
  STATION_POSTS,
  STATION_SIDES,
  stationFromWorld,
  stationToWorld,
  type CruiserStationPose,
  type StationSide,
} from './cruiserStation';
import { STATION_PLATFORM_HALF_LENGTH, STATION_PLATFORM_OUTER_X, STATION_POST_RADIUS } from './cruiserStationDimensions';

/** A point on the flat world's ground, (x, z). */
export type WalkPoint = readonly [number, number];

/**
 * **Her two walks between the end of the path and the station's stairs**, in
 * the flat world: from the path's end (the ride's `exit` node,
 * `procgen/world/coaster/stationExit.ts`) to the first riser of the entry
 * stairs, and from the first riser of the exit stairs back to it. Jim, 17 Dec
 * 2026: *"the sky ride also needs a path right up to its entrance and exit"* —
 * so each is paved (`pathGraph.ts`'s `layStationApproaches`), a path the park's
 * network carries right up to each staircase.
 *
 * Decided with the station's pose (`procgen/world/coaster/station.ts`) and
 * kept in the park file with it, so the game lays exactly the paving the
 * planner proved clear.
 */
export interface StationWalks {
  readonly entry: readonly WalkPoint[];
  readonly exit: readonly WalkPoint[];
}

/** Each staircase's first riser and the patch before it, station frame: where a walk ends (entry) or starts (exit). */
const FEET: Readonly<Record<StationSide, { readonly foot: { readonly x: number; readonly z: number }; readonly riser: { readonly x: number; readonly z: number } }>> = {
  entry: { foot: STATION_FOOT, riser: { x: STATION_FOOT.x, z: FLIGHTS_Z0 } },
  exit: { foot: { x: STATION_EXIT_FOOT.x, z: STATION_FOOT.z }, riser: { x: STATION_EXIT_FOOT.x, z: FLIGHTS_Z0 } },
};

/** A side's stair foot, the patch she stands on before the first riser, in the flat world. */
export function stairFootOf(pose: CruiserStationPose, side: StationSide): WalkPoint {
  const { x, z } = stationToWorld(pose, FEET[side].foot.x, FEET[side].foot.z, { x: 0, z: 0 });
  return [x, z];
}

/** A side's first riser, middle of the flight, in the flat world: where the paving stops, at the drawn step. */
export function stairRiserOf(pose: CruiserStationPose, side: StationSide): WalkPoint {
  const { x, z } = stationToWorld(pose, FEET[side].riser.x, FEET[side].riser.z, { x: 0, z: 0 });
  return [x, z];
}

/**
 * **Does this walk keep off the station?** Her whole width, every 10 cm,
 * station frame: never within her radius of a staircase (flights, landing and
 * the newels), under a platform (its posts, the track between them), or of a
 * post — except within her radius of `foot`, where she steps onto (or off)
 * that staircase's bottom tread. Null when it does, else why not.
 */
export function walkOffTheStation(
  pose: CruiserStationPose,
  walk: readonly WalkPoint[],
  foot: WalkPoint,
  kidRadius: number,
): string | null {
  const pad = kidRadius;
  const local = { x: 0, z: 0 };
  for (let leg = 1; leg < walk.length; leg += 1) {
    const [ax, az] = walk[leg - 1]!;
    const [bx, bz] = walk[leg]!;
    const samples = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1));
    for (let i = 0; i <= samples; i += 1) {
      const wx = ax + ((bx - ax) * i) / samples;
      const wz = az + ((bz - az) * i) / samples;
      // Stepping onto (or off) the bottom tread: the stairs' own.
      if (Math.hypot(wx - foot[0], wz - foot[1]) < kidRadius) continue;
      const { x, z } = stationFromWorld(pose, wx, wz, local);
      for (const side of STATION_SIDES) {
        const across = x * SIDE_SIGN[side];
        if (across > FLIGHTS.upperX0 - pad && across < FLIGHTS.lowerX1 + pad && z > FLIGHTS_Z0 - pad && z < LANDING_Z1 + pad) {
          return `goes through the ${side} staircase`;
        }
      }
      if (x > -STATION_PLATFORM_OUTER_X - pad && x < STATION_PLATFORM_OUTER_X + pad && z > -STATION_PLATFORM_HALF_LENGTH - pad && z < FLIGHTS_Z0) {
        return 'goes under the platforms';
      }
      for (const post of STATION_POSTS) {
        if (Math.hypot(x - post.x, z - post.z) < STATION_POST_RADIUS + pad) return 'goes through a post';
      }
    }
  }
  return null;
}

/** Is the path's end itself clear of the station's ground? Null when it is. */
export function arriveOffTheStation(pose: CruiserStationPose, arrive: WalkPoint, kidRadius: number): string | null {
  const { x, z } = stationFromWorld(pose, arrive[0], arrive[1], { x: 0, z: 0 });
  const margin = kidRadius + 0.3;
  for (const area of STATION_AREAS) {
    if (x > area.x0 - margin && x < area.x1 + margin && z > area.z0 - margin && z < area.z1 + margin) {
      return 'covers the end of the path that brings her here';
    }
  }
  return null;
}

/** How far a walk may swing wide of its two ends, metres, round the station. */
const WIDE = 14;
/** How finely the swing wide is tried. */
const WIDE_STEP = 0.5;
/** A leg this far off a grid axis is a diagonal: only a short one is drawn straight. */
const MAX_STRAIGHT_DIAGONAL = 4;

/**
 * **Every way from `from` to `to` on the park's grid** — a straight leg if
 * they are nearly in line, else one corner (two ways round), else two corners
 * swinging wide either way up to {@link WIDE} — shortest first. The paving
 * runs on grid axes (`pathsRunOnGridAxes`); the station stands at whatever
 * angle its track does, so only the last step onto its stairs is the
 * station's own (`stationWalks`).
 */
function gridWays(from: WalkPoint, to: WalkPoint): WalkPoint[][] {
  const [ax, az] = from;
  const [bx, bz] = to;
  const ways: WalkPoint[][] = [];
  const dx = Math.abs(bx - ax);
  const dz = Math.abs(bz - az);
  if (Math.min(dx, dz) < 0.15 * Math.hypot(dx, dz) || Math.hypot(dx, dz) < MAX_STRAIGHT_DIAGONAL) ways.push([from, to]);
  ways.push([from, [bx, az], to], [from, [ax, bz], to]);
  for (let m = Math.min(az, bz) - WIDE; m <= Math.max(az, bz) + WIDE + 1e-9; m += WIDE_STEP) {
    ways.push([from, [ax, m], [bx, m], to]);
  }
  for (let m = Math.min(ax, bx) - WIDE; m <= Math.max(ax, bx) + WIDE + 1e-9; m += WIDE_STEP) {
    ways.push([from, [m, az], [m, bz], to]);
  }
  const length = (way: readonly WalkPoint[]): number => {
    let total = 0;
    for (let i = 1; i < way.length; i += 1) total += Math.hypot(way[i]![0] - way[i - 1]![0], way[i]![1] - way[i - 1]![1]);
    return total;
  };
  // Stable: equal lengths keep the order above, so the choice is the same on every machine.
  return ways
    .map((way, index) => ({ way: way.filter((point, i) => i === 0 || Math.hypot(point[0] - way[i - 1]![0], point[1] - way[i - 1]![1]) > 1e-6), index }))
    .sort((a, b) => length(a.way) - length(b.way) || a.index - b.index)
    .map(({ way }) => way);
}

/**
 * **Her two walks, or why there are none**: for each staircase the shortest
 * way on the park's grid between the path's end and its foot that keeps off
 * the station ({@link walkOffTheStation}) and that `clear` passes — the
 * world's say (solids, the park's edge, headroom under the track), asked by
 * the planner; omitted, the station's own geometry alone decides, as the
 * loop's start-pose search asks before there is a world. Each then runs on
 * from the foot to the first riser, square to the step.
 */
export function stationWalks(
  pose: CruiserStationPose,
  arrive: WalkPoint,
  kidRadius: number,
  clear: (walk: readonly WalkPoint[]) => string | null = () => null,
): StationWalks | string {
  const arriveRefused = arriveOffTheStation(pose, arrive, kidRadius);
  if (arriveRefused) return arriveRefused;
  const walks: Partial<Record<StationSide, WalkPoint[]>> = {};
  for (const side of STATION_SIDES) {
    const foot = stairFootOf(pose, side);
    const riser = stairRiserOf(pose, side);
    let why = '';
    for (const way of gridWays(arrive, foot)) {
      const refused = walkOffTheStation(pose, way, foot, kidRadius) ?? clear(way);
      if (refused) {
        why ||= refused;
        continue;
      }
      walks[side] = [...way, riser];
      break;
    }
    if (!walks[side]) return `no way to the ${side} stairs' foot from the end of the path (the shortest ${why})`;
  }
  return { entry: walks.entry!, exit: [...walks.exit!].reverse() };
}

/** Every leg of both walks, for anything that keeps off them (pylons, scenery). */
export function walkLegs(walks: StationWalks): readonly (readonly [WalkPoint, WalkPoint])[] {
  const legs: [WalkPoint, WalkPoint][] = [];
  for (const walk of [walks.entry, walks.exit]) {
    for (let i = 1; i < walk.length; i += 1) legs.push([walk[i - 1]!, walk[i]!]);
  }
  return legs;
}
