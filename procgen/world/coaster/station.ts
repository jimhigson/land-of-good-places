import {
  STATION_AREAS,
  STATION_FOOT,
  STATION_POSTS,
  stationPoseAt,
  stationToWorld,
  type CruiserStationPose,
  type StationRoute,
  type StationWorld,
} from '../../../src/world/coaster/cruiserStation';
import { PATH_GRADE_MOST, steepestAlong } from '../../../src/world/gentleGround';
import { STATION_APPROACH_WIDTH, stationGround, stationWalks, type StationWalks, type WalkPoint } from '../../../src/world/coaster/stationWalks';
import { LEADS_TO } from '../../../src/world/pathPurpose';
import { PATH_KERB_OVERHANG } from '../../../src/core/constants';
import { drawnSamplesFor } from '../../../src/world/pathGraph';
import { STATION_HEIGHT, STATION_PLATFORM_HALF_LENGTH, STATION_POST_RADIUS } from '../../../src/world/coaster/cruiserStationDimensions';
import { STATION_FLAT } from '../../../src/world/coaster/route';
import { STATION_PLOT_CENTRE } from '../../../src/world/coaster/stationPlot';
import { stairFootRefusal } from '../../../src/world/coaster/stationFrame';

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
 * station's flat the deck sits (the cart stops under its middle). The pose whose
 * middle comes nearest the plot the layout kept for it is taken. A candidate is
 * refused if any of it would stand in a solid, if the staircase or its foot
 * would stand on a path (a deck may span a path: there is 2.7 m under it), if a
 * deck post would stand in a path, if it covers the end of the path that brings
 * her to it (the ride's `exit` node, `paths.ts`), if it leaves the park, or if
 * her walk from that path's end to the foot would go through something. There is
 * no booth (Jim, 17 Dec 2026): she climbs the stairs herself and is offered the
 * ride on the deck. No candidate is a refusal the park's driver backtracks from — never
 * a station squeezed in anyway.
 */

export class NoRoomForCruiserStation extends Error {}

/** How far either way along the station's flat the deck may sit from where the loop stops. */
export const STATION_SHIFTS = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5] as const;
/** How finely the areas are sampled, and the radius each sample asks. */
const SAMPLE_STEP = 0.5;
const SAMPLE_RADIUS = 0.3;

export function planCruiserStation(
  route: StationRoute,
  /** Where the path that brings her here ends — the ride's `exit` node (`coaster/stationExit.ts`). */
  arrive: { readonly x: number; readonly z: number },
  cartHalfWidth: number,
  world: StationWorld,
  /**
   * The plot the layout kept for the station (`coaster/stationPlot.ts`): the
   * pose whose middle comes nearest it is wanted, rather than the shortest walk —
   * the loop's stop was derived from it, so one pose stands squarely on it.
   */
  plot?: { readonly x: number; readonly z: number },
  /** Where the path from its way out begins (`wayOut.ts`). */
  leave: { readonly x: number; readonly z: number } = arrive,
): CruiserStationPose {
  const at0 = route.stationDistance;
  const p0 = route.pointAt(at0);
  const t0 = route.tangentAt(at0);
  // The station's +X on side +1 is the track's (tz, −tx): which side does the path arrive on?
  const arriveSide: 1 | -1 = (arrive.x - p0.x) * t0.z + (arrive.z - p0.z) * -t0.x >= 0 ? 1 : -1;
  const refusals: string[] = [];
  // One choice across both sides when the plot decides; the path's side first otherwise.
  const pick: { best: { pose: CruiserStationPose; walk: number } | null } = { best: null };
  for (const side of [arriveSide, -arriveSide as 1 | -1]) {
    if (!plot) pick.best = null;
    for (const shift of STATION_SHIFTS) {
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
        if (!pose) {
          refusals.push(`side ${side} shift ${shift} end ${end}: the track bends too much between the two platforms there`);
          continue;
        }
        const why = refusal(pose, arrive, world, route.pointAt(pose.at).y - STATION_HEIGHT, route, cartHalfWidth, leave);
        if (typeof why === 'string') {
          refusals.push(`side ${side} shift ${shift} end ${end}: ${why}`);
          continue;
        }
        const foot = stationToWorld(pose, STATION_FOOT.x, STATION_FOOT.z, { x: 0, z: 0 });
        const middle = stationToWorld(pose, STATION_PLOT_CENTRE.x, STATION_PLOT_CENTRE.z, { x: 0, z: 0 });
        const walk = plot
          ? Math.hypot(middle.x - plot.x, middle.z - plot.z)
          : Math.hypot(foot.x - arrive.x, foot.z - arrive.z);
        if (!pick.best || walk < pick.best.walk) pick.best = { pose: { ...pose, walks: why }, walk };
      }
    }
    if (pick.best && !plot) return pick.best.pose;
  }
  if (pick.best) return pick.best.pose;
  throw new NoRoomForCruiserStation(
    `no room for the Sky Cruiser's station beside its track: ${refusals.length} poses refused (first: ${refusals.slice(0, 3).join('; ')})`,
  );
}

/**
 * **How high the track must be over her walk where it passes under it**, metres
 * over the ground: a child's height and a car's underside with room between.
 */
const HEADROOM = 2.4;
/**
 * How finely an approach's drawn paving is asked between its drawn samples
 * (`pathDivisions`: about 0.8 m apart). A column the ribbon's half-width and
 * kerb round (2.125 m) at each point then misses at most 15 mm at the kerb's
 * outer edge between two — inside half the finished park's 0.15 m paving
 * cell, which is what `noDrawnPavingUnderASolid` lets through. Asked along
 * the centre, the columns cover the ribbon's straight edges too: each edge
 * point lies within the half-width of its centre point, sample to sample.
 */
const PAVING_ASK_STEP = 0.5;

/**
 * **Would this walk's paving lie under something already standing?** Her walks
 * are paved the flight's width (`pavedWalk`), and laid after the station is
 * chosen (`World.ts`), so nothing placed before then — the slide's legs, which
 * keep 2.8 m off the paving there was when they stood — has kept off them: a
 * leg stood 0.34 m inside one (seed 5 restart 5) and another's foot under the
 * other's kerb (restart 3). Asked of the drawn ribbon and its kerb, as drawn
 * (`drawnSamplesFor`), against the world as it stands — the question
 * `noDrawnPavingUnderASolid` asks the finished park. Null when clear.
 */
function approachPavingRefusal(paving: readonly WalkPoint[], side: string, world: StationWorld): string | null {
  const drawn = drawnSamplesFor([{ name: `approach-screen-${side}`, width: STATION_APPROACH_WIDTH, closed: false, points: paving }]);
  for (let i = 0; i < drawn.length; i += 1) {
    const here = drawn[i]!;
    const next = drawn[i + 1]?.run === here.run ? drawn[i + 1]! : here;
    const steps = Math.max(1, Math.ceil(Math.hypot(next.x - here.x, next.z - here.z) / PAVING_ASK_STEP));
    const reach = Math.max(here.halfWidth, next.halfWidth) + PATH_KERB_OVERHANG;
    for (let k = 0; k < steps; k += 1) {
      const x = here.x + ((next.x - here.x) * k) / steps;
      const z = here.z + ((next.z - here.z) * k) / steps;
      const solid = world.solidUnder(x, z, reach, world.kidHeight);
      if (solid) return `its ${side} approach's paving would lie under ${solid} at (${x.toFixed(1)}, ${z.toFixed(1)})`;
    }
  }
  return null;
}

/** How far either way along the loop from the stop the track is asked about, for {@link HEADROOM}. */
const TRACK_NEAR = 60;

function refusal(
  pose: CruiserStationPose,
  arrive: { readonly x: number; readonly z: number },
  world: StationWorld,
  base: number,
  route: StationRoute,
  cartHalfWidth: number,
  leave: { readonly x: number; readonly z: number },
): string | StationWalks {
  const spot = { x: 0, z: 0 };
  const footRefused = stairFootRefusal(pose, base, world.groundAt);
  if (footRefused) return footRefused;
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
  // The track near the station, once: where a walk passes under it, it must be high enough.
  const track: { readonly x: number; readonly z: number; readonly y: number }[] = [];
  for (let along = -TRACK_NEAR; along <= TRACK_NEAR; along += 0.5) {
    const p = route.pointAt(pose.at + along);
    track.push({ x: p.x, z: p.z, y: p.y });
  }
  const under = cartHalfWidth + world.kidRadius;
  // Her walks from the path's end to each staircase's foot, on the park's grid
  // and off the station (one owner, shared with the start-pose search) — and
  // clear of everything else: the park's edge, every solid, and the track
  // overhead. The first way that passes is the one paved.
  const walks = stationWalks(pose, stationGround(pose, base, world.groundAt), [arrive.x, arrive.z], world.kidRadius, (way) => {
    for (let leg = 1; leg < way.length; leg += 1) {
      const [ax, az] = way[leg - 1]!;
      const [bx, bz] = way[leg]!;
      const samples = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / SAMPLE_STEP));
      for (let i = 0; i <= samples; i += 1) {
        const x = ax + ((bx - ax) * i) / samples;
        const z = az + ((bz - az) * i) / samples;
        if (!world.inPark(x, z)) return `leaves the park at (${x.toFixed(1)}, ${z.toFixed(1)})`;
        // Her whole width: the station is not built yet, so nothing here is its
        // own stairs, and what `skyCruiserBoardsFromItsStation` measures on the
        // built park is a child her full radius round.
        if (!world.isClear(x, z, world.kidRadius, world.kidHeight)) {
          return `is blocked at (${x.toFixed(1)}, ${z.toFixed(1)}) by ${world.blockerAt(x, z, world.kidRadius, world.kidHeight)}`;
        }
        for (const p of track) {
          if (Math.hypot(p.x - x, p.z - z) < under && p.y - world.groundAt(x, z) < HEADROOM) {
            return `passes under the track at (${x.toFixed(1)}, ${z.toFixed(1)}), only ${(p.y - world.groundAt(x, z)).toFixed(1)} m up`;
          }
        }
      }
    }
    return walkClimbs(way);
  }, (paving, side) => approachPavingRefusal(paving, side, world), [leave.x, leave.z]);
  return typeof walks === 'string' || leave !== arrive ? walks : (pathEndLeftBehind(walks, arrive, world) ?? walks);
}

/**
 * **Would both walks go back down the path that brought her**, and leave its end
 * leading to nothing? The path was laid to `arrive` before the station was
 * chosen, so where both staircases are back the way it came, its last few
 * metres stop in the grass (restart 0 of seed 5, 31 Dec 2026: 3 m of them).
 * Not where a staircase's foot is near enough to be what the end leads to.
 */
function pathEndLeftBehind(walks: StationWalks, arrive: { readonly x: number; readonly z: number }, world: StationWorld): string | null {
  const [a, b] = [walks.entry, [...walks.exit].reverse()].map((walk) => {
    const next = walk.find(([x, z]) => Math.hypot(x - arrive.x, z - arrive.z) > world.kidRadius) ?? walk[walk.length - 1]!;
    const long = Math.hypot(next[0] - arrive.x, next[1] - arrive.z) || 1;
    return { x: (next[0] - arrive.x) / long, z: (next[1] - arrive.z) / long, foot: walk[walk.length - 2]! };
  }) as [{ x: number; z: number; foot: WalkPoint }, { x: number; z: number; foot: WalkPoint }];
  if (a.x * b.x + a.z * b.z < 0.9) return null;
  if ([a, b].some(({ foot }) => Math.hypot(foot[0] - arrive.x, foot[1] - arrive.z) <= LEADS_TO)) return null;
  const back = LEADS_TO / 2;
  if (!world.onPath(arrive.x + a.x * back, arrive.z + a.z * back, 0)) return null;
  return 'both walks go back down the path to it, whose end would lead to nothing';
}

/** Whether her walk to the station goes up or down a bank no path may, said, or null. */
export function walkClimbs(way: readonly WalkPoint[]): string | null {
  const { grade, x, z } = steepestAlong(way);
  return grade > PATH_GRADE_MOST ? `climbs ${(grade * 100).toFixed(1)}% at (${x.toFixed(1)}, ${z.toFixed(1)})` : null;
}
