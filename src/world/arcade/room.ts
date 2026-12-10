import { DirectionalLight, Group, HemisphereLight, type Light, type Object3D } from 'three';
import type { Physics } from '../../physics/Physics';
import { segmentsMinusGaps } from '../wallRuns';
import { addTallWalls, rectangleRuns } from '../tallWalls';
import { PALETTE } from '../../core/palette';
import { createArcadeCabinets, createArcadeRoomShell } from '../../art/models/arcadeRoomAssets';
import { ARCADE_CABINET_SLOTS, ARCADE_ROOM_HALF_X, ARCADE_ROOM_HALF_Z, ARCADE_ROOM_WALL_HALF, ARCADE_ROOM_WALL_HEIGHT } from './dimensions';
import { ARCADE_FLOOR_Y, ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z, slotYaw } from './layout';
import { arcadeDoorGap } from './shell';
import { placeClawMachine, type ClawMachinePlaced } from './clawMachine';

// The claw machine's game, built by `Arcade` once this chunk is here — so it
// rides in the room's lazy chunk with everything it draws (#825).
export { ClawMachine } from './clawMachine';

/**
 * **The arcade's room, furnished (#791)** — a lazy chunk
 * (`world/interiors.ts`'s `ARCADE_ROOM`), fetched on the approach and built
 * behind the door's iris, the library's reading room's way.
 *
 * The Artist's room (`arcadeRoom.glb`, drawn by `arcadeRoomAssets.ts`),
 * solid as drawn: the floor, the north and west walls and the way out's frame,
 * and the seven cabinets on their slots. The south and east walls are not
 * drawn — they stand between the camera and her — but they are walls all the
 * same, so they are the room's two invisible ones. The room lights itself
 * with a fill and a key and no point light, so it spends no more lights than
 * a hotel room.
 *
 * **The claw machine (#825)** stands east of the room's middle line, so the
 * walk from the door up to Keeb-Kerb's cabinet stays clear (`layout.ts`'s
 * `ARCADE_CLAW_MACHINE`); its model and collider are `clawMachine.ts`'s.
 */

export interface ArcadeRoomContent {
  /** Keeb-Kerb's cabinet, whole — what the rainbow outline is drawn round. */
  readonly keebCabinet: Object3D;
  /** The claw machine (#825): its model, placed, and its solid. */
  readonly clawMachine: ClawMachinePlaced;
  readonly lights: readonly Light[];
}

export interface ArcadeRoomDeps {
  readonly roomRoot: Group;
  readonly physics: Physics;
}

export function furnishArcadeRoom(deps: ArcadeRoomDeps): ArcadeRoomContent {
  const { roomRoot, physics } = deps;
  const originX = ARCADE_ORIGIN_X;
  const originZ = ARCADE_ORIGIN_Z;

  // The drawn room: floor, confetti, the north and west walls, the way out's
  // frame, neon and lamps, in one bake.
  const shell = createArcadeRoomShell();
  roomRoot.add(shell);
  // Solid as drawn: the floor, the two drawn walls and the way out's frame,
  // as their own triangles (the neon's glow is light, not a body).
  physics.solid(
    shell.children.filter((part) => part.name === 'arcade-room-shell-body'),
    'mesh',
    'arcade room',
  );
  // **The two walls nobody draws**: the south and east walls are the
  // camera's side, left out of the bake (`CAMERA_SIDE_WALLS`) so the room can
  // be seen — and there is nothing drawn to make them from. So they are the
  // room's two invisible walls, on the walls' lines: the south one either
  // side of the doorway, each run to the room's corner, the east one corner
  // to corner.
  {
    const half = ARCADE_ROOM_WALL_HALF;
    const height = ARCADE_ROOM_WALL_HEIGHT / 2;
    for (const [a, b] of segmentsMinusGaps(-ARCADE_ROOM_HALF_X, ARCADE_ROOM_HALF_X, [arcadeDoorGap()])) {
      if (b - a < 0.05) continue;
      const from = a <= -ARCADE_ROOM_HALF_X + 1e-6 ? a - half : a;
      const to = b >= ARCADE_ROOM_HALF_X - 1e-6 ? b + half : b;
      physics.addStatic(
        physics.R.ColliderDesc.cuboid((to - from) / 2, height, half).setTranslation(originX + (from + to) / 2, ARCADE_FLOOR_Y + height, originZ + ARCADE_ROOM_HALF_Z),
        'arcade room wall (south, not drawn)',
      );
    }
    physics.addStatic(
      physics.R.ColliderDesc.cuboid(half, height, ARCADE_ROOM_HALF_Z + half).setTranslation(originX + ARCADE_ROOM_HALF_X, ARCADE_FLOOR_Y + height, originZ),
      'arcade room wall (east, not drawn)',
    );
  }

  // The cabinets, drawn by the kit.
  const drawn = createArcadeCabinets(ARCADE_CABINET_SLOTS.map((slot) => ({ id: slot.id, model: slot.model, x: slot.x, z: slot.z, yaw: slotYaw(slot) })));
  roomRoot.add(drawn.root);
  // Solid as drawn: every cabinet as its own triangles — the generic
  // ones are one merged body, so neither a box nor a hull could be one
  // cabinet — and Keeb-Kerb's, which is drawn on its own. Screens and
  // marquees are painted on their faces.
  const cabinetBodies: Object3D[] = [];
  drawn.root.traverse((part) => {
    if (part.name === 'arcade-cabinets-generic-body' || part.name === 'arcade-cabinet-keeb-body') cabinetBodies.push(part);
  });
  if (cabinetBodies.length !== 2) throw new Error(`Arcade: expected the generic and Keeb-Kerb cabinet bodies, found ${cabinetBodies.length}`);
  physics.solid(cabinetBodies, 'mesh', 'arcade cabinet');
  const keebCabinet: Object3D = drawn.keeb;
  // The claw machine (#825), east of the middle (`layout.ts`'s
  // ARCADE_CLAW_MACHINE says why), solid as drawn.
  const clawMachine = placeClawMachine(roomRoot, physics);

  // The light: a cheerful fill and a key over the camera's shoulder (+X+Z).
  const fill = new HemisphereLight(PALETTE.fairyWarm, PALETTE.markerLilac, 1.1);
  fill.name = 'arcade-fill';
  const key = new DirectionalLight(PALETTE.fairyWarm, 1.2);
  key.name = 'arcade-key';
  key.position.set(20, 40, 28);
  key.target.position.set(0, 0, 0);
  key.castShadow = false;
  roomRoot.add(fill, key, key.target);

  // **The room's walls go on up, unseen** (Jim, 10 Dec 2026): its four, each over the line it is built on — the two drawn walls', and the two
  // nobody draws, above — the doorway in the south one included, so the way out keeps its wall over it; the drawn room's own frame (the way out's,
  // and its neon) stands to 4.8 m, over the 4.2 m walls, and the walls go up through it.
  addTallWalls(physics, {
    space: "the arcade's room",
    runs: rectangleRuns(originX, originZ, ARCADE_ROOM_HALF_X, ARCADE_ROOM_HALF_Z, ARCADE_ROOM_WALL_HALF),
    floorY: ARCADE_FLOOR_Y,
    wallTop: ARCADE_ROOM_WALL_HEIGHT,
  });
  return { keebCabinet, clawMachine, lights: [fill, key] };
}
