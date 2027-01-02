import { PLAYER_RADIUS } from '../../../src/core/constants';
import { CART_ENVELOPE } from '../../../src/world/coaster/cart';
import { STATION_PLATFORM_HALF_LENGTH } from '../../../src/world/coaster/cruiserStationDimensions';
import { stationPoseAt, stationToWorld, type CruiserStationPose } from '../../../src/world/coaster/cruiserStation';
import type { PlannedCoaster } from '../../../src/world/coaster/planned';
import { CRUISER_STATION_PLOT_ID, STATION_PLOT_CENTRE } from '../../../src/world/coaster/stationPlot';
import { stairTurnOf, stationGround, stationWalks, walkOffTheStation, stairFootOf, type WalkPoint } from '../../../src/world/coaster/stationWalks';
import { EXIT_INSIDE_EDGE, PARK_BOUNDARY } from '../../../src/world/boundary';
import { PARK_LAYOUT, placedEntry } from '../../../src/world/parkLayout';
import { PLAZA } from '../../../src/world/paths';
import { terrainHeight } from '../../../src/world/terrain';
import { distanceToPlotEdge } from '../pathGround';
import { stairFootRefusal } from '../../../src/world/coaster/stationFrame';
import { STATION_FLAT } from '../../../src/world/coaster/route';
import { STATION_SHIFTS, walkClimbs } from './station';

/** How finely the way off the plot is stepped, metres. */
const STEP = 0.5;
/** Further than any plot is wide. */
const FURTHEST = 30;

/**
 * **Where the Skyride's station will stand, by its track alone**: the pose nearest its plot, chosen in the order
 * `planCruiserStation` chooses in. That one also asks the built park, and may have to take another.
 */
function likelyPose({ route, exitX, exitZ }: PlannedCoaster): CruiserStationPose | null {
  const plot = placedEntry(CRUISER_STATION_PLOT_ID);
  const at0 = route.stationDistance;
  const [pointAt, tangentAt] = [route.pointAt.bind(route), route.tangentAt.bind(route)];
  const p = pointAt(at0);
  const [px, pz] = [p.x, p.z];
  const t = tangentAt(at0);
  const near: 1 | -1 = (exitX - px) * t.z + (exitZ - pz) * -t.x >= 0 ? 1 : -1;
  let best: { pose: CruiserStationPose; off: number } | null = null;
  for (const side of [near, -near as 1 | -1]) for (const shift of STATION_SHIFTS) {
    if (Math.abs(shift) + STATION_PLATFORM_HALF_LENGTH > STATION_FLAT - 0.2) continue;
    for (const end of [1, -1] as const) {
      const pose = stationPoseAt(at0 + shift, side, end, CART_ENVELOPE.halfWidth, pointAt, tangentAt);
      if (!pose) continue;
      const middle = stationToWorld(pose, STATION_PLOT_CENTRE.x, STATION_PLOT_CENTRE.z, { x: 0, z: 0 });
      const off = Math.hypot(middle.x - plot.x, middle.z - plot.z); // flat-ok: a map of the park
      if (best && off >= best.off) continue;
      // The same the track's start was chosen by: stairs she can step on to, and a way to each from the path's end.
      const base = terrainHeight(pose.x, pose.z);
      if (stairFootRefusal(pose, base, terrainHeight)) continue;
      const walks = stationWalks(pose, stationGround(pose, base, terrainHeight), [exitX, exitZ], PLAYER_RADIUS, walkClimbs);
      if (typeof walks === 'string') continue;
      best = { pose, off };
    }
  }
  return best?.pose ?? null;
}

/**
 * **Where she walks away from the Skyride**: straight out from the foot of its way down, along x or z, as far as the
 * edge of the station's own ground, the way that is nearest the fountain. Jim, 2 January 2027: *"make all journeys from
 * the skyride use the way out, and all to it use the way in"*, so the paths are laid to both. To the centimetre. Null
 * if no way is clear: then both walks begin at the way in.
 */
export function skyrideWayOut(plan: PlannedCoaster): WalkPoint | null {
  if (!PARK_LAYOUT.entries.has(CRUISER_STATION_PLOT_ID)) return null;
  const pose = likelyPose(plan);
  if (!pose) return null;
  const plot = placedEntry(CRUISER_STATION_PLOT_ID);
  const ground = stationGround(pose, terrainHeight(pose.x, pose.z), terrainHeight);
  const [x, z] = stairTurnOf(pose, ground, 'exit', PLAYER_RADIUS);
  const foot = stairFootOf(pose, 'exit');
  let best: { at: WalkPoint; cost: number } | null = null;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    let out = STEP;
    while (out < FURTHEST && distanceToPlotEdge(plot, x + dx * out, z + dz * out) <= 0) out += STEP;
    const at: WalkPoint = [Math.round((x + dx * out) * 100) / 100, Math.round((z + dz * out) * 100) / 100];
    if (out >= FURTHEST || PARK_BOUNDARY.distanceToEdge(at[0], at[1]) < EXIT_INSIDE_EDGE) continue;
    if ([...PARK_LAYOUT.entries.values()].some((e) => e !== plot && distanceToPlotEdge(e, at[0], at[1]) < EXIT_INSIDE_EDGE)) continue;
    if (walkOffTheStation(pose, ground, [at, [x, z], foot], foot, PLAYER_RADIUS)) continue;
    const cost = out + Math.hypot(at[0] - PLAZA.x, at[1] - PLAZA.z); // flat-ok: a map of the park
    if (!best || cost < best.cost) best = { at, cost };
  }
  return best?.at ?? null;
}
