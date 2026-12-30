import { Box3, BoxGeometry, Group, Mesh, type BufferAttribute, type MeshToonMaterial } from 'three';
import { PALETTE } from '../../core/palette';
import { welcomeSignTexture } from '../../core/textures';
import type { Physics, Solid } from '../../physics/Physics';
import { solid, toonMaterial } from '../../art/style/materials';
import { buildDoorFrame, doorFrameSolid, type DoorFrame, type DoorFrameKit } from '../../art/models/doorFrames';
import { createLibraryRug } from '../../art/models/libraryRoomAssets';
import { createGlobe, createNightWindow, createWindowSeat } from '../../art/models/olderRoom';
import { GLOBE_MIDDLE, GLOBE_RADIUS, WINDOW_SEAT_DEPTH, WINDOW_SEAT_WIDTH } from '../../art/models/olderRoomPlan';
import {
  LIBRARY_HALF_X,
  LIBRARY_HALF_Z,
  LIBRARY_OLDER_DOOR_HALF,
  LIBRARY_OLDER_DOOR_Z,
  LIBRARY_OLDER_GLOBE,
  LIBRARY_OLDER_INNER,
  LIBRARY_OLDER_LIFT,
  LIBRARY_OLDER_WINDOW_X,
  LIBRARY_WALL_HALF,
  LIBRARY_WALL_HEIGHT,
} from './layout';
import type { LibraryProps } from './props';

/**
 * **The older readers' room, built** (`layout.ts` owns where it is, and why
 * there): its floor, its three walls, the framed doorway from the reading room
 * with its sign, and its own things — the rug, the window seat under a night
 * window, and the globe. Its bookcases, chairs and lamps are the reading
 * room's own kinds, listed in the layout and furnished with the rest
 * (`furnish.ts`). Everything is solid as it is drawn.
 *
 * Its fourth wall is the reading room's east one ({@link ReadingRoomShell.eastWall}):
 * hidden while she is in the reading room, as it always was, so the camera can
 * look in; shown while she is in here, so the den has four walls round her.
 */

/** What the sign over its doorway says. */
export const LIBRARY_OLDER_SIGN = 'Older readers';
const SIGN_WIDTH = 3.9;
const SIGN_HEIGHT = 0.95;
const SIGN_DEPTH = 0.12;

/** The reading room's floor slab reaches this far past its walls' middles, and this room's own slab starts there. */
const FLOOR_APRON = LIBRARY_WALL_HALF * 2;
const FLOOR_THICKNESS = 0.5;

export interface OlderRoomShell {
  readonly group: Group;
  readonly frame: DoorFrame;
  readonly frameSolid: Solid;
  readonly sign: Mesh;
  readonly walls: readonly Solid[];
}

function lifted(colour: number): MeshToonMaterial {
  return toonMaterial(colour, { emissive: colour, emissiveIntensity: LIBRARY_OLDER_LIFT });
}

/** The sign: one board, the words on its two broad faces; its thin edges read a corner of the same picture, which is bare wood. */
function createSign(): Mesh {
  const geometry = new BoxGeometry(SIGN_WIDTH, SIGN_HEIGHT, SIGN_DEPTH);
  const normal = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv') as BufferAttribute;
  for (let i = 0; i < uv.count; i += 1) if (Math.abs(normal.getZ(i)) < 0.5) uv.setXY(i, 0.01, 0.01);
  const map = welcomeSignTexture(LIBRARY_OLDER_SIGN, SIGN_WIDTH, SIGN_HEIGHT);
  // A little of its own light, so it can be read in the dark of the aisle.
  const sign = solid(new Mesh(geometry, toonMaterial(0xffffff, { map, glow: 0.35 })));
  sign.name = 'library.older.sign';
  return sign;
}

export function buildOlderReadersRoom(root: Group, props: LibraryProps, physics: Physics, frames: DoorFrameKit): OlderRoomShell {
  const t = LIBRARY_WALL_HALF;
  const { east, north, south } = LIBRARY_OLDER_INNER;
  const group = new Group();
  group.name = 'the-library-older-readers';
  root.add(group);

  // The floor, on from the reading room's apron, in warmer boards, so she sees where it begins.
  const fromX = LIBRARY_HALF_X + FLOOR_APRON;
  const toX = east + 2 * t;
  const fromZ = -LIBRARY_HALF_Z - FLOOR_APRON;
  const toZ = south + 2 * t;
  const floor = solid(new Mesh(new BoxGeometry(toX - fromX, FLOOR_THICKNESS, toZ - fromZ), lifted(PALETTE.wood)));
  floor.name = 'library.older.floor';
  floor.position.set((fromX + toX) / 2, -FLOOR_THICKNESS / 2, (fromZ + toZ) / 2);
  group.add(floor);
  props.drawn('older readers floor', floor, 'mesh');

  // Three walls. The south and east are the camera's near side: hidden, not shortened.
  const paint = lifted(PALETTE.spookyPurpleLight);
  const wallFrom = LIBRARY_HALF_X + t;
  const walls = [
    { side: 'north', x: (wallFrom + east + 2 * t) / 2, z: north - t, length: east + 2 * t - wallFrom, alongX: true, hidden: false },
    { side: 'south', x: (wallFrom + east + 2 * t) / 2, z: south + t, length: east + 2 * t - wallFrom, alongX: true, hidden: true },
    { side: 'east', x: east + t, z: (north + south) / 2, length: south - north, alongX: false, hidden: true },
  ].map(({ side, x, z, length, alongX, hidden }) => {
    const wall = solid(new Mesh(new BoxGeometry(alongX ? length : 2 * t, LIBRARY_WALL_HEIGHT, alongX ? 2 * t : length), paint));
    wall.name = `library.older.wall.${side}`;
    wall.position.set(x, LIBRARY_WALL_HEIGHT / 2, z);
    wall.visible = !hidden;
    group.add(wall);
    const half = length / 2;
    props.wall(`older readers wall (${side})`, { x: alongX ? x - half : x, z: alongX ? z : z - half }, { x: alongX ? x + half : x, z: alongX ? z : z + half }, t, LIBRARY_WALL_HEIGHT);
    return props.drawn(`older readers wall (${side})`, wall, 'box');
  });

  // The doorway: the library's frame of books, turned into the east wall, and the sign standing on it, facing the camera.
  const door = new Group();
  door.position.set(LIBRARY_HALF_X, 0, LIBRARY_OLDER_DOOR_Z);
  door.rotation.y = Math.PI / 2; // flat-ok: room-local yaw in the library's own flat space, off the sphere
  group.add(door);
  const frame = buildDoorFrame(frames, 'library', { minX: -LIBRARY_OLDER_DOOR_HALF, maxX: LIBRARY_OLDER_DOOR_HALF, z: 0, floorY: 0 });
  door.add(frame.group);
  const sign = createSign();
  sign.position.set(0, frame.lintelTop + SIGN_HEIGHT / 2, frame.crest.maxZ + SIGN_DEPTH / 2 + 0.01);
  door.add(sign);
  root.updateWorldMatrix(true, true);
  const frameSolid = doorFrameSolid(physics, frame);
  props.drawn('older readers sign', sign, 'box');

  // The rug between the chairs.
  const rug = createLibraryRug(6.4, 4, 'older').root;
  rug.position.set(LIBRARY_OLDER_WINDOW_X, 0, -5.4);
  group.add(rug);

  // The window seat under the night window, between the two bookcases.
  const seat = createWindowSeat();
  seat.position.set(LIBRARY_OLDER_WINDOW_X, 0, north);
  const { frame: windowFrame, sky } = createNightWindow();
  windowFrame.position.copy(seat.position);
  sky.position.copy(seat.position);
  group.add(seat, windowFrame, sky);
  props.box('window seat', { x: LIBRARY_OLDER_WINDOW_X, z: north + WINDOW_SEAT_DEPTH / 2, facing: 0, halfLength: WINDOW_SEAT_WIDTH / 2, halfDepth: WINDOW_SEAT_DEPTH / 2 }, new Box3().setFromObject(seat).max.y); // flat-ok: measured before the seat is hung in the room, over its own floor
  props.drawn('window seat', seat, 'mesh');
  props.drawn('night window', windowFrame, 'mesh');

  const globe = createGlobe();
  globe.position.set(LIBRARY_OLDER_GLOBE.x, 0, LIBRARY_OLDER_GLOBE.z);
  group.add(globe);
  props.disc('globe', LIBRARY_OLDER_GLOBE.x, LIBRARY_OLDER_GLOBE.z, GLOBE_RADIUS + 0.14, GLOBE_MIDDLE + GLOBE_RADIUS, 0.05);
  props.drawn('globe', globe, 'hull');

  return { group, frame, frameSolid, sign, walls };
}
