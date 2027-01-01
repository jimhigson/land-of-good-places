import type { PerspectiveCamera, Vector3 } from 'three';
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
  return aloftFor(host, camera === host.camera.camera);
}

/** {@link aloft}, for a camera that `follows` her on the ground or does not: every view's own follow camera is one that does. */
function aloftFor(host: RenderHost, follows: boolean): number {
  if (!follows) return 1;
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
  noteViewThrough(host, camera, host.pictureTall() ?? host.engine.height, true, camera === host.camera.camera);
  return camera;
}

/**
 * {@link noteView} for one picture of the frame: drawn through `camera`,
 * `tall` page pixels high. With more than one picture on the screen
 * (`game/views/`) every one of these choices is made again for each, just
 * before it is drawn, because each is a choice for one camera written into
 * the one scene.
 *
 * `first`: the frame's first picture, player one's. One thing here is the
 * simulation's and not a picture's, and is told by that one only: how finely
 * the ball pit is run. `follows`: `camera` is a follow camera, down on the
 * ground with her. `picture`: which of the screen's pictures (the crowd's
 * simulation goes by every one's camera). `around`: the child this picture
 * is of, who has the sun's shadows round herself; player one without it.
 * `ofPark`: false for one picture of several whose child is not in the park.
 */
export function noteViewThrough(host: RenderHost, camera: PerspectiveCamera, tall: number, first: boolean, follows: boolean, picture = 0, around?: Readonly<Vector3>, ofPark = true): void {
  const { world } = host;
  const { scene } = host.engine;
  camera.updateWorldMatrix(true, false);
  world.castleShow.shutInFor(camera, host.parkWarmup.ready && (!host.miniGames.hidesPark || host.booths.each));
  world.fireworks?.seenThrough(camera, tall);
  // Not for one picture of several that is of a room: the far ground is one
  // mesh, cut for one eye, and a camera six hundred metres off in the hotel
  // had it cut again for itself and again for the park's, every frame.
  if (ofPark) {
    chooseBridgeLevels(scene, camera);
    chooseFarScenery(scene, camera);
  }
  world.building.ballPit.chooseFor(camera, first);
  const high = aloftFor(host, follows);
  world.dayNight.fitFogTo(camera, high);
  // Two players: the sun's shadows lie over the ground this picture's camera sees, wherever either child is in it
  // (Jim, 1 Jan 2027: "near the camera's visible area, not dependent on the player at all"). Round a child, one
  // picture of both had shadows near player one only. One player: round her, as ever.
  const shared = host.views.split || host.views.joined;
  world.dayNight.fitShadowsTo(camera, shared ? 1 : high, around);
  cullCrowdsFor(scene, camera, world.dayNight.keyLight);
  // Every picture's camera: a child of the crowd is on screen if any of them has her.
  noteNpcViewCamera(camera, picture);
}
