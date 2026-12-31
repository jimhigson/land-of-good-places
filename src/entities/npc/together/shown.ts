import { CAMERA_FACING_YAW, CAMERA_PITCH_DEGREES, PLAYER_RADIUS } from '../../../core/constants';
import { KID_HEIGHT } from '../../../art/models/kidHeight';
import { SPACE_GARDEN } from '../../../world/spaces';
import { terrainHeight } from '../../../world/terrain';
import { outdoorAttraction, type Attraction } from '../attractions';
import type { JourneyPlanner } from '../journey';
import { APART, VISITORS_FLY_CEILING } from './numbers';
import { OpenSky } from './openSky';
import type { Outings } from './outings';

/** How far in front of her `/jetpacks` and `/together` put two of them, metres. */
const SHOWN_FROM = 4.5;
/** …and how far round them she is from the camera's side, radians. */
const SHOWN_ROUND = Math.PI + 0.7;

/** {@link NpcSystem.showTogether}, now. Whether there was room. */
export function showTogether(outings: Outings, planner: JourneyPlanner, byAir: boolean, stand: (x: number, z: number, facing: number) => void): boolean {
  const { air, physics, grid, children } = outings;
  const two = children.filter((one) => one.jetpack === byAir && one.free()).slice(0, 2);
  const [first, other] = two;
  if (!air || !first || !other) return false;
  air.beginFrame(Infinity);
  const sky = new OpenSky(air, physics, grid, VISITORS_FLY_CEILING);
  const toX = Math.sin(CAMERA_FACING_YAW);
  const toZ = Math.cos(CAMERA_FACING_YAW);
  // Behind them from the camera, and to one side: they go up past her on the screen, and she hides neither.
  const herX = Math.sin(CAMERA_FACING_YAW + SHOWN_ROUND) * SHOWN_FROM;
  const herZ = Math.cos(CAMERA_FACING_YAW + SHOWN_ROUND) * SHOWN_FROM;
  const places = planner.destinationsIn(SPACE_GARDEN).filter((place) => place.space === SPACE_GARDEN);
  // Where the least stands between them and the camera, and her with them.
  let best: { readonly x: number; readonly z: number; readonly facingX: number; readonly facingZ: number; readonly near: Attraction } | null = null;
  let least = Infinity;
  for (const near of places) {
    for (const beyond of [0, 9, 18]) {
      sky.look(near.x, near.z, 2, CAMERA_FACING_YAW, beyond);
      while (sky.state === 'looking') sky.step();
      if (sky.state !== 'ready' || !physics.groundClear(sky.x + herX, sky.z + herZ, PLAYER_RADIUS, KID_HEIGHT)) continue;
      let hides = 0;
      for (let out = 0; out < 24; out += 2) hides = Math.max(hides, (air.topNear(sky.x + toX * out, sky.z + toZ * out, 1) ?? 0) - Math.max(0, out - SHOWN_FROM) * Math.tan((CAMERA_PITCH_DEGREES * Math.PI) / 180));
      if (hides >= least) continue;
      least = hides;
      best = { x: sky.x, z: sky.z, facingX: sky.facingX, facingZ: sky.facingZ, near };
    }
  }
  if (!best) return false;
  const { x, z, facingX, facingZ, near } = best;
  stand(x + herX, z + herZ, CAMERA_FACING_YAW + SHOWN_ROUND + Math.PI);
  for (const [i, one] of two.entries()) {
    const side = APART * (i - 0.5);
    const atX = x + facingZ * side;
    const atZ = z - facingX * side;
    one.character.setDown(atX, terrainHeight(atX, atZ), atZ);
  }
  const goal = byAir ? outdoorAttraction('jetpack:sky', x, z, terrainHeight(x, z)) : places.find((to) => to !== near && !outings.nearerOnFoot(first.character.position, to));
  if (!goal) return false;
  outings.begin(two, goal, byAir, byAir);
  return true;
}
