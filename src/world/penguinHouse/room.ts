import { DirectionalLight, Group, HemisphereLight, type InstancedMesh } from 'three';
import { iceChairs, penguinRoomParts, type PenguinRoomParts } from '../../art/models/penguinHouseAssets';
import { CAMERA_FACING_YAW } from '../../core/constants';
import type { Physics } from '../../physics/Physics';
import { addCeiling } from '../ceilings';
import { CHAIRS, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, PENGUIN_ROOM_RADIUS, PENGUIN_WALL_HEIGHT } from './layout';

import { SnowMachine } from './snowMachine';
import { topsOf, type Tops } from './tops';

// What lives in the room rides in its lazy chunk.
export { Penguins } from './Penguins';
export { Feeding } from './feeding';
export { IceSlide } from './iceSlide';
export { HallWater, WATER_MIDDLE } from './water';
export { Drips } from './drips';
export { ZooKeeper } from './ZooKeeper';
export { PenguinStall } from './stall';
export { playFeedingBell, playPenguinSplash } from './sound';

/**
 * **The Penguin House's room, furnished** (`world/interiors.ts`'s
 * `PENGUIN_ROOM`): the snow and its pool, the hill of ice with the slide round
 * it, the wall between people and penguins, and the igloo over it all. The igloo
 * is drawn on its inside only, so the half nearest the camera is never in the way.
 */
export interface PenguinRoomContent {
  /** What is laid out in the picture's frame (`layout.ts`) hangs here. */
  readonly picture: Group;
  readonly parts: PenguinRoomParts;
  readonly chairs: InstancedMesh;
  readonly snow: SnowMachine;
  /** How high what stands in it is. */
  readonly tops: Tops;
}

/** Past the inner face of the wall, for the ceiling over it all, metres. */
const THICK = 0.3;

export function furnishPenguinRoom(deps: { readonly roomRoot: Group; readonly physics: Physics }): PenguinRoomContent {
  const { roomRoot, physics } = deps;
  const picture = new Group();
  picture.name = 'penguin-house-picture';
  picture.rotation.y = CAMERA_FACING_YAW;
  roomRoot.add(picture);
  const parts = penguinRoomParts();
  picture.add(...Object.values(parts));
  physics.solid(parts.floor, 'mesh', 'penguin house snow');
  // Smooth: on its bare triangles whoever slides caught on every seam, and came down at walking pace however little the ice rubbed.
  physics.solid(parts.hill, 'smooth', 'penguin house ice slide');
  physics.solid(parts.fence, 'mesh', 'penguin house ice fence');
  physics.solid(parts.door_frame, 'mesh', 'penguin house door frame');

  physics.solid(parts.blocks, 'mesh', 'penguin house wall');
  physics.solid(parts.dome, 'mesh', 'penguin house dome');
  const chairs = iceChairs(CHAIRS);
  picture.add(chairs);
  physics.solidInstances(chairs, 'mesh', 'penguin house ice chair');
  const tops = topsOf([parts.floor, parts.hill, parts.fence, chairs]);
  const snow = new SnowMachine(tops);
  picture.add(snow.root);
  snow.makeSolid(physics);

  const fill = new HemisphereLight(0xffffff, 0xc9e4fa, 2.0);
  const key = new DirectionalLight(0xffffff, 1.5);
  key.position.set(4, 34, 30);
  key.castShadow = false;
  roomRoot.add(fill, key, key.target);

  addCeiling(physics, {
    space: "the Penguin House's room",
    minX: PENGUIN_ORIGIN_X - PENGUIN_ROOM_RADIUS - THICK,
    maxX: PENGUIN_ORIGIN_X + PENGUIN_ROOM_RADIUS + THICK,
    minZ: PENGUIN_ORIGIN_Z - PENGUIN_ROOM_RADIUS - THICK,
    maxZ: PENGUIN_ORIGIN_Z + PENGUIN_ROOM_RADIUS + THICK,
    floorY: PENGUIN_FLOOR_Y,
    wallTop: PENGUIN_WALL_HEIGHT,
  });
  return { picture, parts, chairs, snow, tops };
}
