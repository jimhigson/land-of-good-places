import { DirectionalLight, Group, HemisphereLight } from 'three';
import { penguinRoomParts, type PenguinRoomParts } from '../../art/models/penguinHouseAssets';
import { CAMERA_FACING_YAW } from '../../core/constants';
import type { Physics } from '../../physics/Physics';
import { addCeiling } from '../ceilings';
import { PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, PENGUIN_ROOM_DOOR_HALF, PENGUIN_ROOM_RADIUS, PENGUIN_WALL_HEIGHT } from './layout';

// What lives in the room rides in its lazy chunk.
export { Penguins } from './Penguins';
export { Feeding } from './feeding';
export { IceSlide } from './iceSlide';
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
}

/** The wall's solid pieces: flat ones round the igloo, but for the doorway. */
const PIECES = 48;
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
  physics.solid(parts.hill, 'mesh', 'penguin house ice slide');
  physics.solid(parts.fence, 'mesh', 'penguin house ice wall');
  physics.solid(parts.door_frame, 'mesh', 'penguin house door frame');

  // The igloo is drawn as one skin, so its solid is a thick piece behind each stretch of it.
  const step = (Math.PI * 2) / PIECES;
  const door = Math.ceil(Math.asin(PENGUIN_ROOM_DOOR_HALF / PENGUIN_ROOM_RADIUS) / step - 1e-6);
  const flat = PENGUIN_ROOM_RADIUS * Math.cos(step / 2);
  const half = PENGUIN_ROOM_RADIUS * Math.sin(step / 2) + 0.02;
  for (let i = door; i < PIECES - door; i += 1) {
    const middle = (i + 0.5) * step;
    physics.addStatic(
      physics.R.ColliderDesc.cuboid(half, PENGUIN_WALL_HEIGHT / 2, THICK / 2)
        .setTranslation(PENGUIN_ORIGIN_X + Math.sin(middle) * (flat + THICK / 2), PENGUIN_FLOOR_Y + PENGUIN_WALL_HEIGHT / 2, PENGUIN_ORIGIN_Z + Math.cos(middle) * (flat + THICK / 2))
        .setRotation({ x: 0, y: Math.sin(middle / 2), z: 0, w: Math.cos(middle / 2) }),
      'penguin house wall',
      { drawn: [{ object: parts.dome }] },
    );
  }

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
    asHighAsAllowed: 'she climbs the ice hill in here, five metres up',
  });
  return { picture, parts };
}
