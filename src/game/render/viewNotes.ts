import type { PerspectiveCamera } from 'three';
import { smoothstep } from '../../core/mathUtils';
import { cullCrowdsFor } from '../../entities/npc/InstancedCrowd';
import { noteNpcViewCamera } from '../../entities/npc/simLod';
import { chooseFarScenery } from '../../world/farScenery';
import { chooseBridgeLevels } from '../../world/train/bridgeLod';
import type { RenderHost } from './RenderHost';

/** Under her parachute the haze is pushed all the way out from this high up, metres ({@link aloft}). */
const PARACHUTE_HAZE_HEIGHT = 20;

/**
 * How far the haze is pushed out for `camera` (`DayNight.fitFogTo`): all the
 * way for a ride's own; not at all for the follow camera, whose view is from
 * the ground — except while it follows her down under her parachute, when it
 * is as high as she is and eases back to the ground's own as she lands.
 */
export function aloft(host: RenderHost, camera: PerspectiveCamera): number {
  if (camera !== host.camera.camera) return 1;
  return smoothstep(0, PARACHUTE_HAZE_HEIGHT, host.world.balloon?.parachute?.heightNow ?? 0);
}

/**
 * What drawing the park tells the simulation about the camera, before the
 * draw: only the children this camera can see are drawn (step 4 of
 * docs/perf/FRAME-DROPS-2026-11.md; `check:crowd-cull`) — the same call picks
 * each child's level of detail by how much of the picture she fills (step 16;
 * `core/instancedLod.ts`) — and the children it
 * cannot see are simulated in fewer, longer steps (step 11;
 * `entities/npc/simLod.ts`, `check:npc-sim-lod`) — same camera, after the
 * cull has brought its world matrix up to date. Each railway bridge's level
 * of detail is chosen the same way (`world/train/bridgeLod.ts`). Its own
 * function so a `?clock=` step, which draws nothing, tells it too.
 */
export function noteView(host: RenderHost): PerspectiveCamera {
  const camera = host.view();
  const { world } = host;
  const { scene } = host.engine;
  camera.updateWorldMatrix(true, false);
  world.castleShow.shutInFor(camera, host.parkWarmup.ready && !host.miniGames.hidesPark);
  world.fireworks?.seenThrough(camera, host.pictureTall() ?? host.engine.height);
  chooseBridgeLevels(scene, camera);
  chooseFarScenery(scene, camera);
  world.building.ballPit.chooseFor(camera);
  world.dayNight.fitFogTo(camera, aloft(host, camera));
  world.dayNight.fitShadowsTo(camera, aloft(host, camera));
  cullCrowdsFor(scene, camera, world.dayNight.keyLight);
  noteNpcViewCamera(camera);
  return camera;
}
