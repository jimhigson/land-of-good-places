import { Vector3 } from 'three';
import {
  FLIGHTS,
  FLIGHTS_FOOT_Z,
  FLIGHTS_Z0,
  LANDING_Z1,
  SIDE_SIGN,
  STATION_AREAS,
  STATION_EXIT_FOOT,
  STATION_FOOT,
  STATION_LIFT_SHAFT,
  STATION_POSTS,
  STATION_SIDES,
  stationFromWorld,
  stationToWorld,
  type CruiserStationPose,
  type StationSide,
} from './cruiserStation';
import { STATION_FLIGHT_WIDTH, STATION_PLATFORM_HALF_LENGTH, STATION_PLATFORM_OUTER_X, STATION_POST_RADIUS } from './cruiserStationDimensions';
import { PATH_KERB_OVERHANG } from '../../core/constants';
import { StationFrame } from './stationFrame';

/** The node where the path from the Skyride's way out begins; the one to its way in ends at its `exit` node. */
export const SKYRIDE_WAY_OUT = 'out-skyCruiser';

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

/** Out in front of a side's stairs, her body clear of the flight, where its walk turns on to the park's grid: `more` further than the least. */
export function stairTurnOf(pose: CruiserStationPose, ground: StationGround, side: StationSide, kidRadius: number, more = 0): WalkPoint {
  return drawnAtBase(pose, ground, FEET[side].foot.x, FLIGHTS_FOOT_Z - 2 * kidRadius - more);
}

/** A side's first riser, middle of the flight, in the flat world: where the paving stops, at the drawn step. */
export function stairRiserOf(pose: CruiserStationPose, side: StationSide): WalkPoint {
  const { x, z } = stationToWorld(pose, FEET[side].riser.x, FEET[side].riser.z, { x: 0, z: 0 });
  return [x, z];
}

/**
 * **The station as it will stand, for her walks to it**: where the built
 * station draws its flat placement (`StationFrame`: leant with the planet and
 * bent about its middle), and the ground's height wherever she stands.
 */
export interface StationGround {
  readonly frame: StationFrame;
  /** The model origin's height: the deck's less the deck. */
  readonly base: number;
  readonly groundAt: (x: number, z: number) => number;
}

/** {@link StationGround} for a station whose model origin stands at `base` — the deck's height less the deck. */
export function stationGround(pose: CruiserStationPose, base: number, groundAt: (x: number, z: number) => number): StationGround {
  return { frame: new StationFrame(pose.x, base, pose.z), base, groundAt };
}

const _drawn = /* @__PURE__ */ new Vector3();
const _onGround = /* @__PURE__ */ new Vector3();

/**
 * **Where a child standing at (x, z) is, in the station's own frame** — the
 * station as it is drawn and solid, not its flat placement. The two differ by
 * the planet's lean across the station: the ramp's foot is drawn 0.21 m nearer
 * the middle than flat on seed 5 restart 2, 65 m out, and its far corners
 * 0.42 m (`StationFrame`). A walk judged flat walked into the first flight there.
 * Her body stands along the planet's up and so does every part of the bent
 * station, so all her height meets the station over this one point.
 */
function whereInStation(pose: CruiserStationPose, ground: StationGround, x: number, z: number, into: { x: number; z: number }): { x: number; z: number } {
  ground.frame.flat(_onGround.set(x, ground.groundAt(x, z), z), _drawn);
  return stationFromWorld(pose, _drawn.x, _drawn.z, into);
}

/** A station-frame point at the station's base, where it is drawn: on the ground beside the station, as the paving meets it. */
function drawnAtBase(pose: CruiserStationPose, ground: StationGround, x: number, z: number): WalkPoint {
  const flat = stationToWorld(pose, x, z, { x: 0, z: 0 });
  ground.frame.drawn(_onGround.set(flat.x, ground.base, flat.z), _drawn);
  return [_drawn.x, _drawn.z];
}

/**
 * **How closely {@link walkOffTheStation} agrees with the station's solids**,
 * kept on top of her radius. Mapped through `StationFrame`, the check and the
 * built station disagreed by under 5 mm wherever they disagreed, over 43,084
 * spots round each of four stations 26-65 m out (seeds 5 and 2, 18 Dec 2026):
 * she stands on the terrain's height, the solids on its drawn triangles. A
 * walk that grazes the stairs is a walk that is blocked.
 */
const DRAWN_AGREEMENT = 0.02;

/** How wide her walks are paved: the flight's width, so the paving meets the whole bottom step. */
export const STATION_APPROACH_WIDTH = STATION_FLIGHT_WIDTH;

/**
 * **Her walk, as it is paved** (`Coaster.stationApproaches`): its points on the
 * park's flat ground as they are, and its last step — the foot and the first
 * riser — where the station draws them (`StationFrame`: it leans with the
 * planet), so the paving meets the drawn riser. `walk` runs the way she
 * walks it: the entry's from the path's end to its riser, the exit's from its
 * riser to the path's end.
 */
export function pavedWalk(walk: readonly WalkPoint[], side: StationSide, ground: StationGround): WalkPoint[] {
  const stations = side === 'entry' ? (i: number): boolean => i >= walk.length - 2 : (i: number): boolean => i < 2;
  return walk.map((point, i) => {
    if (!stations(i)) return [point[0], point[1]] as const;
    ground.frame.drawn(_onGround.set(point[0], ground.base, point[1]), _drawn);
    return [_drawn.x, _drawn.z] as const;
  });
}

/** The furthest anything {@link walkOffTheStation} keeps off is from the station's middle, its own frame. */
const STATION_REACH = Math.max(
  Math.hypot(FLIGHTS.lowerX1, LANDING_Z1),
  Math.hypot(STATION_LIFT_SHAFT.x1, STATION_LIFT_SHAFT.z0),
  Math.hypot(STATION_PLATFORM_OUTER_X, STATION_PLATFORM_HALF_LENGTH),
  ...STATION_POSTS.map((post) => Math.hypot(post.x, post.z) + STATION_POST_RADIUS),
);

/**
 * **Does this walk keep off the station?** Her whole width, every 10 cm, the
 * station as drawn ({@link whereInStation}): never within her radius (and
 * {@link DRAWN_AGREEMENT}) of a
 * staircase (flights from a tread out in front of them, {@link FLIGHTS_FOOT_Z}; landing;
 * the newels), under a platform (its posts, the track between them), or of a
 * post — except within her radius of `foot`, where she steps onto (or off)
 * that staircase's bottom tread. Null when it does, else why not.
 */
export function walkOffTheStation(
  pose: CruiserStationPose,
  ground: StationGround,
  walk: readonly WalkPoint[],
  foot: WalkPoint,
  kidRadius: number,
): string | null {
  const pad = kidRadius + DRAWN_AGREEMENT;
  const local = { x: 0, z: 0 };
  // From the station's end back: where a walk meets the station is near it, so
  // a refused way is refused before its long legs out in the park are walked.
  // The verdict is the same either way; the start-pose search asks this of
  // every way to every stop it might offer.
  for (let leg = walk.length - 1; leg >= 1; leg -= 1) {
    const [ax, az] = walk[leg - 1]!;
    const [bx, bz] = walk[leg]!;
    const samples = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1));
    for (let i = samples; i >= 0; i -= 1) {
      const wx = ax + ((bx - ax) * i) / samples;
      const wz = az + ((bz - az) * i) / samples;
      // Stepping onto (or off) the bottom tread: the stairs' own.
      if (Math.hypot(wx - foot[0], wz - foot[1]) < kidRadius) continue;
      // Far off either way: drawn and flat differ by far less than the
      // station's own size, so twice its reach is never near it.
      stationFromWorld(pose, wx, wz, local);
      if (Math.hypot(local.x, local.z) > 2 * STATION_REACH + pad) continue;
      const { x, z } = whereInStation(pose, ground, wx, wz, local);
      for (const side of STATION_SIDES) {
        const across = x * SIDE_SIGN[side];
        if (across > FLIGHTS.upperX0 - pad && across < FLIGHTS.lowerX1 + pad && z > FLIGHTS_FOOT_Z - pad && z < LANDING_Z1 + pad) {
          return `goes through the ${side} staircase`;
        }
      }
      if (x > -STATION_PLATFORM_OUTER_X - pad && x < STATION_PLATFORM_OUTER_X + pad && z > -STATION_PLATFORM_HALF_LENGTH - pad && z < FLIGHTS_Z0) {
        return 'goes under the platforms';
      }
      for (const post of STATION_POSTS) {
        if (Math.hypot(x - post.x, z - post.z) < STATION_POST_RADIUS + pad) return 'goes through a post';
      }
      // Each platform's lift, by the whole width of the walk's paving and its
      // kerb: the lift stands beside the path, not in it.
      const off = STATION_APPROACH_WIDTH / 2 + PATH_KERB_OVERHANG + DRAWN_AGREEMENT;
      const across = Math.abs(x);
      if (across > STATION_LIFT_SHAFT.x0 - off && across < STATION_LIFT_SHAFT.x1 + off && z > STATION_LIFT_SHAFT.z0 - off && z < STATION_LIFT_SHAFT.z1) {
        return "goes through a platform's lift";
      }
    }
  }
  return null;
}

/** Is the path's end itself clear of the station's ground, as drawn? Null when it is. */
export function arriveOffTheStation(pose: CruiserStationPose, ground: StationGround, arrive: WalkPoint, kidRadius: number): string | null {
  const { x, z } = whereInStation(pose, ground, arrive[0], arrive[1], { x: 0, z: 0 });
  const margin = kidRadius + 0.3;
  for (const area of STATION_AREAS) {
    if (x > area.x0 - margin && x < area.x1 + margin && z > area.z0 - margin && z < area.z1 + margin) {
      return 'covers the end of the path that brings her here';
    }
  }
  return null;
}

/**
 * **How much further out than the least her run-in to a staircase reaches**,
 * tried in turn. The least stands her body a whole radius clear of the
 * flight's foot ({@link FLIGHTS_FOOT_Z}) where she turns onto the grid, so the
 * grid's last corner is never beside the flight: on seed 5 restart 2 the walk
 * came along the grid at the station's 18° and ran across the front of the
 * first flight into its ramp. Longer when no way on the grid reaches the
 * shorter.
 */
const RUN_IN_MORE = [0, 0.5, 1, 2, 3] as const;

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
 * **Her two walks, or why there are none**: for each staircase, a straight
 * run-in square to the flight into its foot — from a point out in front of it
 * (her body a radius off the flight, {@link RUN_IN_MORE}) — and the shortest
 * way on the park's grid from the path's end to that point; the whole keeping
 * off the station as it is drawn ({@link walkOffTheStation}) and passing
 * `clear` — the world's say (solids, the park's edge, headroom under the
 * track), asked by the planner; omitted, the station's own geometry alone
 * decides, as the loop's start-pose search asks before there is a world. Each
 * then runs on from the foot to the first riser, square to the step — and its
 * paving ({@link pavedWalk}, the flight's width) must pass `paved`, the world's
 * say about the ground it would be laid on, asked by the planner. None is the
 * pose's refusal: the planner tries the next pose there and then.
 */
export function stationWalks(
  pose: CruiserStationPose,
  ground: StationGround,
  arrive: WalkPoint,
  kidRadius: number,
  clear: (walk: readonly WalkPoint[]) => string | null = () => null,
  paved: (paving: readonly WalkPoint[], side: StationSide) => string | null = () => null,
  /** Where the path from its way out begins, if not where the one to it ends. */
  leave: WalkPoint = arrive,
): StationWalks | string {
  const arriveRefused = arriveOffTheStation(pose, ground, arrive, kidRadius) ?? arriveOffTheStation(pose, ground, leave, kidRadius);
  if (arriveRefused) return arriveRefused;
  const walks: Partial<Record<StationSide, WalkPoint[]>> = {};
  for (const side of STATION_SIDES) {
    const foot = stairFootOf(pose, side);
    const riser = stairRiserOf(pose, side);
    let why = '';
    for (const more of RUN_IN_MORE) {
      const turn = stairTurnOf(pose, ground, side, kidRadius, more);
      for (const way of gridWays(side === 'entry' ? arrive : leave, turn)) {
        const walk = [...way, foot];
        const refused =
          walkOffTheStation(pose, ground, walk, foot, kidRadius) ??
          clear(walk) ??
          paved(pavedWalk(side === 'entry' ? [...walk, riser] : [riser, ...[...walk].reverse()], side, ground), side);
        if (refused) {
          why ||= refused;
          continue;
        }
        walks[side] = [...walk, riser];
        break;
      }
      if (walks[side]) break;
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
