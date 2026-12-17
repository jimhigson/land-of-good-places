import {
  STATION_AREAS,
  STATION_FOOT,
  STATION_FOOT_ABOVE,
  STATION_FOOT_BELOW,
  STATION_POSTS,
  stationFromWorld,
  stationPoseAt,
  stationToWorld,
  walkToTheStairsRefusal,
  type CruiserStationPose,
  type StationRoute,
  type StationWorld,
} from '../../../src/world/coaster/cruiserStation';
import { STATION_HEIGHT, STATION_PLATFORM_HALF_LENGTH, STATION_POST_RADIUS } from '../../../src/world/coaster/cruiserStationDimensions';
import { STATION_FLAT } from '../../../src/world/coaster/route';
import { STATION_PLOT_CENTRE } from '../../../src/world/coaster/stationPlot';
import { roundTheBooth, type BoothAt } from '../../../src/world/coaster/boothDetour';

/**
 * How far the track may stray from the deck's height anywhere along the deck:
 * the deck is level, and she steps off it into the cart.
 */
const LEVEL_TOLERANCE = 0.05;

/**
 * **Where the Sky Cruiser's station stands** — searched in build tooling, read
 * from the park file in the game (`built.cruiserStation`).
 *
 * The station is a deck beside the track where the cart stops, a switchback
 * staircase off one end of it, and the patch at the staircase's foot where she
 * starts to climb (`cruiserStation.ts`'s {@link STATION_AREAS}). Asked of the
 * physics world **as it stands** when the ride is built, the way its pylons
 * are — so in a fresh solve every scenery placer that comes after (trees,
 * bushes, lamps, fairy-light poles, desire streets) asks the same world and
 * keeps off the station's solids, rather than this knowing their names.
 *
 * ### The decisions, and backtracking
 *
 * Which side of the track; which end the staircase goes; and how far along the
 * station's flat the deck sits (the cart stops under its middle). Tried in
 * order: the booth's side first, then by how near the staircase's foot comes to
 * the booth's counter — she walks from one to the other to board. A candidate
 * is refused if any of it would stand in a solid, if the staircase or its foot
 * would stand on a path (a deck may span a path: there is 2.7 m under it), if a
 * deck post would stand in a path, if it covers the booth's stand spot, if it
 * leaves the park, or if her walk from the counter to the foot would go through
 * something. No candidate is a refusal the park's driver backtracks from — never
 * a station squeezed in anyway.
 */

export class NoRoomForCruiserStation extends Error {}

/** How far either way along the station's flat the deck may sit from where the loop stops. */
const SHIFTS = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5] as const;
/** How finely the areas are sampled, and the radius each sample asks. */
const SAMPLE_STEP = 0.5;
const SAMPLE_RADIUS = 0.3;

export function planCruiserStation(
  route: StationRoute,
  stall: { readonly x: number; readonly z: number; readonly standX: number; readonly standZ: number; readonly booth: BoothAt },
  cartHalfWidth: number,
  world: StationWorld,
  /**
   * The plot the layout kept for the station (`coaster/stationPlot.ts`): the
   * pose whose middle comes nearest it is wanted, rather than the shortest walk —
   * the loop's stop was derived from it, so one pose stands squarely on it.
   */
  plot?: { readonly x: number; readonly z: number },
): CruiserStationPose {
  const at0 = route.stationDistance;
  const p0 = route.pointAt(at0);
  const t0 = route.tangentAt(at0);
  // The station's +X on side +1 is the track's (tz, −tx): which side is the booth on?
  const stallSide: 1 | -1 = (stall.x - p0.x) * t0.z + (stall.z - p0.z) * -t0.x >= 0 ? 1 : -1;
  const refusals: string[] = [];
  // One choice across both sides when the plot decides; the booth's side first otherwise.
  const pick: { best: { pose: CruiserStationPose; walk: number } | null } = { best: null };
  for (const side of [stallSide, -stallSide as 1 | -1]) {
    if (!plot) pick.best = null;
    for (const shift of SHIFTS) {
      // The deck must ride the flat; the staircase may reach past it (it is beside the track, below it).
      if (Math.abs(shift) + STATION_PLATFORM_HALF_LENGTH > STATION_FLAT - 0.2) continue;
      // The track must be level with the deck all along it. Off the station
      // carve's own flat — where the castle's level run reaches it (#804) — it
      // is not, and no deck can be.
      let level = true;
      for (let along = -STATION_PLATFORM_HALF_LENGTH; along <= STATION_PLATFORM_HALF_LENGTH; along += 0.5) {
        if (Math.abs(route.clearanceAt(at0 + shift + along) - STATION_HEIGHT) > LEVEL_TOLERANCE) level = false;
      }
      if (!level) {
        refusals.push(`side ${side} shift ${shift}: the track is not level with the deck there`);
        continue;
      }
      for (const end of [1, -1] as const) {
        const pose = stationPoseAt(at0 + shift, side, end, cartHalfWidth, route.pointAt.bind(route), route.tangentAt.bind(route));
        const why = refusal(pose, stall, world, route.pointAt(pose.at).y - STATION_HEIGHT);
        if (why) {
          refusals.push(`side ${side} shift ${shift} end ${end}: ${why}`);
          continue;
        }
        const foot = stationToWorld(pose, STATION_FOOT.x, STATION_FOOT.z, { x: 0, z: 0 });
        const middle = stationToWorld(pose, STATION_PLOT_CENTRE.x, STATION_PLOT_CENTRE.z, { x: 0, z: 0 });
        const walk = plot
          ? Math.hypot(middle.x - plot.x, middle.z - plot.z)
          : Math.hypot(foot.x - stall.standX, foot.z - stall.standZ);
        if (!pick.best || walk < pick.best.walk) pick.best = { pose, walk };
      }
    }
    if (pick.best && !plot) return pick.best.pose;
  }
  if (pick.best) return pick.best.pose;
  throw new NoRoomForCruiserStation(
    `no room for the Sky Cruiser's station beside its track: ${refusals.length} poses refused (first: ${refusals.slice(0, 3).join('; ')})`,
  );
}

function refusal(
  pose: CruiserStationPose,
  stall: { readonly standX: number; readonly standZ: number; readonly booth: BoothAt },
  world: StationWorld,
  base: number,
): string | null {
  const spot = { x: 0, z: 0 };
  stationToWorld(pose, STATION_FOOT.x, STATION_FOOT.z, spot);
  const footGround = world.groundAt(spot.x, spot.z) - base;
  if (footGround < -STATION_FOOT_BELOW || footGround > STATION_FOOT_ABOVE) return `the ground at the stairs' foot is ${footGround.toFixed(2)} m from the station's base`;
  for (const area of STATION_AREAS) {
    for (let x = area.x0 + SAMPLE_RADIUS; x <= area.x1 - SAMPLE_RADIUS + 1e-6; x += SAMPLE_STEP) {
      for (let z = area.z0 + SAMPLE_RADIUS; z <= area.z1 - SAMPLE_RADIUS + 1e-6; z += SAMPLE_STEP) {
        stationToWorld(pose, x, z, spot);
        if (!world.inPark(spot.x, spot.z)) return 'leaves the park';
        if (!world.isClear(spot.x, spot.z, SAMPLE_RADIUS, area.height)) {
          return `a solid at (${spot.x.toFixed(1)}, ${spot.z.toFixed(1)}): ${world.blockerAt(spot.x, spot.z, SAMPLE_RADIUS, area.height)}`;
        }
        if (!area.overPaths && world.onPath(spot.x, spot.z, SAMPLE_RADIUS)) return 'steps on a path';
      }
    }
  }
  for (const post of STATION_POSTS) {
    stationToWorld(pose, post.x, post.z, spot);
    if (world.onPath(spot.x, spot.z, STATION_POST_RADIUS)) return 'a post on a path';
  }
  // The booth's counter must still have somewhere to stand, and her walk from
  // it round the booth (`boothDetour.ts`) to the foot of the stairs keep off the
  // station (one owner, shared with the start-pose search) — and be clear of
  // everything else.
  const stand = { x: stall.standX, z: stall.standZ };
  const foot = stationToWorld(pose, STATION_FOOT.x, STATION_FOOT.z, { x: 0, z: 0 });
  const via = roundTheBooth(stand, foot, stall.booth);
  const walkRefused = walkToTheStairsRefusal(
    stationFromWorld(pose, stand.x, stand.z, { x: 0, z: 0 }),
    via.map((point) => stationFromWorld(pose, point.x, point.z, { x: 0, z: 0 })),
    world.kidRadius,
  );
  if (walkRefused) return walkRefused;
  const legs = [stand, ...via, foot];
  for (let leg = 1; leg < legs.length; leg += 1) {
    const a = legs[leg - 1]!;
    const b = legs[leg]!;
    const samples = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / SAMPLE_STEP));
    for (let i = 0; i <= samples; i += 1) {
      const x = a.x + ((b.x - a.x) * i) / samples;
      const z = a.z + ((b.z - a.z) * i) / samples;
      if (!world.inPark(x, z)) return `her walk to the stairs leaves the park at (${x.toFixed(1)}, ${z.toFixed(1)})`;
      // Her whole width: the station is not built yet, so nothing here is its
      // own stairs, and what `skyCruiserBoardsFromItsStation` measures on the
      // built park is a child her full radius round.
      if (!world.isClear(x, z, world.kidRadius, world.kidHeight)) {
        return `her walk to the stairs is blocked at (${x.toFixed(1)}, ${z.toFixed(1)}) by ${world.blockerAt(x, z, world.kidRadius, world.kidHeight)}`;
      }
    }
  }
  return null;
}
