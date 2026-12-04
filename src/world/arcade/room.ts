import { DirectionalLight, Group, HemisphereLight, type Light, type Object3D } from 'three';
import type { BoxCollider, CollisionWorld, WallCollider } from '../Collision';
import type { WalkSurfaces } from '../building/surfaces';
import { Plate } from '../hotel/place';
import { segmentsMinusGaps } from '../wallRuns';
import { PALETTE } from '../../core/palette';
import { createArcadeCabinets, createArcadeRoomShell } from '../../art/models/arcadeRoomAssets';
import {
  ARCADE_CABINET_HEIGHT,
  ARCADE_CABINET_SLOTS,
  ARCADE_DOOR_FRAME_HALF,
  ARCADE_DOOR_FRAME_PROUD,
  ARCADE_DOOR_HALF,
  ARCADE_ROOM_HALF_X,
  ARCADE_ROOM_HALF_Z,
  ARCADE_ROOM_WALL_HALF,
  ARCADE_ROOM_WALL_HEIGHT,
  type ArcadeCabinetSlot,
} from './dimensions';
import { ARCADE_CABINET_HALF_X, ARCADE_CABINET_HALF_Z, ARCADE_FLOOR_Y, ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z, slotYaw } from './layout';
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
 * The Artist's room (`arcadeRoom.glb`, drawn by `arcadeRoomAssets.ts`) and
 * its colliders, which are this file's, from the contract's statement of what
 * is solid: four walls minus the south doorway (the south and east walls are
 * not drawn — they stand between the camera and her — but they are walls all
 * the same), the way out's two door-frame posts, and the seven cabinets on
 * their slots, each a filled box over its whole footprint (control panel
 * included, as the contract says to collide). The room lights itself with a
 * fill and a key and no point light, so it spends no more lights than a
 * hotel room.
 *
 * **The claw machine (#825)** stands east of the room's middle line, so the
 * walk from the door up to Keeb-Kerb's cabinet stays clear (`layout.ts`'s
 * `ARCADE_CLAW_MACHINE`); its model and collider are `clawMachine.ts`'s.
 */

export interface ArcadeCabinetPlaced {
  readonly slot: ArcadeCabinetSlot;
  readonly collider: BoxCollider;
}

export interface ArcadeRoomContent {
  readonly walls: readonly WallCollider[];
  /** The way out's two door-frame posts. */
  readonly doorFramePosts: readonly BoxCollider[];
  readonly cabinets: readonly ArcadeCabinetPlaced[];
  /** Keeb-Kerb's cabinet, whole — what the rainbow outline is drawn round. */
  readonly keebCabinet: Object3D;
  /** The claw machine (#825): its model, placed, and its collider. */
  readonly clawMachine: ClawMachinePlaced;
  readonly lights: readonly Light[];
}

export interface ArcadeRoomDeps {
  readonly roomRoot: Group;
  readonly collision: CollisionWorld;
  readonly surfaces: WalkSurfaces;
}

/** How far the floor slab runs past the walls' centre lines: to their outer faces, so the threshold has floor under it. */
const FLOOR_APRON = ARCADE_ROOM_WALL_HALF;
/** How high the way out's door-frame posts are solid: past any jump, as the contract states for its posts. */
const DOOR_FRAME_POST_TOP = ARCADE_ROOM_WALL_HEIGHT;

export function furnishArcadeRoom(deps: ArcadeRoomDeps): ArcadeRoomContent {
  const { roomRoot, collision, surfaces } = deps;
  const originX = ARCADE_ORIGIN_X;
  const originZ = ARCADE_ORIGIN_Z;

  // The drawn room: floor, confetti, the north and west walls, the way out's
  // frame, neon and lamps, in one bake.
  roomRoot.add(createArcadeRoomShell());
  surfaces.addPlatform(
    new Plate(
      ARCADE_FLOOR_Y,
      originX - ARCADE_ROOM_HALF_X - FLOOR_APRON,
      originX + ARCADE_ROOM_HALF_X + FLOOR_APRON,
      originZ - ARCADE_ROOM_HALF_Z - FLOOR_APRON,
      originZ + ARCADE_ROOM_HALF_Z + FLOOR_APRON,
    ),
  );

  // The walls' colliders, the doorway cut from the south one. Drawn or not,
  // every wall is a wall.
  const sides = [
    { side: 'n', x1: -ARCADE_ROOM_HALF_X, z1: -ARCADE_ROOM_HALF_Z, x2: ARCADE_ROOM_HALF_X, z2: -ARCADE_ROOM_HALF_Z },
    { side: 's', x1: -ARCADE_ROOM_HALF_X, z1: ARCADE_ROOM_HALF_Z, x2: ARCADE_ROOM_HALF_X, z2: ARCADE_ROOM_HALF_Z },
    { side: 'w', x1: -ARCADE_ROOM_HALF_X, z1: -ARCADE_ROOM_HALF_Z, x2: -ARCADE_ROOM_HALF_X, z2: ARCADE_ROOM_HALF_Z },
    { side: 'e', x1: ARCADE_ROOM_HALF_X, z1: -ARCADE_ROOM_HALF_Z, x2: ARCADE_ROOM_HALF_X, z2: ARCADE_ROOM_HALF_Z },
  ] as const;
  const walls: WallCollider[] = [];
  for (const { side, x1, z1, x2, z2 } of sides) {
    const along = side === 'n' || side === 's' ? 'x' : 'z';
    const from = along === 'x' ? x1 : z1;
    const to = along === 'x' ? x2 : z2;
    for (const [a, b] of segmentsMinusGaps(from, to, side === 's' ? [arcadeDoorGap()] : [])) {
      if (b - a < 0.05) continue;
      walls.push(
        collision.kinded('arcade room wall', () =>
          collision.addWall(
            originX + (along === 'x' ? a : x1),
            originZ + (along === 'x' ? z1 : a),
            originX + (along === 'x' ? b : x1),
            originZ + (along === 'x' ? z1 : b),
            ARCADE_ROOM_WALL_HALF,
            ARCADE_ROOM_WALL_HEIGHT,
            false,
            true,
          ),
        ),
      );
    }
  }

  // The way out's door frame: two posts standing proud of the south wall's
  // inner face, x ±[1.5, 2.1] (the doorway's own width untouched), filled.
  const postHalfX = (ARCADE_DOOR_FRAME_HALF - ARCADE_DOOR_HALF) / 2;
  const postZ = ARCADE_ROOM_HALF_Z - ARCADE_ROOM_WALL_HALF - ARCADE_DOOR_FRAME_PROUD / 2;
  const doorFramePosts = collision.kinded('arcade room door frame', () =>
    [-1, 1].map((side) =>
      collision.addBox(
        originX + side * (ARCADE_DOOR_HALF + postHalfX),
        originZ + postZ,
        postHalfX,
        ARCADE_DOOR_FRAME_PROUD / 2,
        0,
        0,
        ARCADE_FLOOR_Y + DOOR_FRAME_POST_TOP,
        false,
        true,
      ),
    ),
  );

  // The cabinets, drawn by the kit and each a filled box over its footprint
  // to its marquee's top.
  const drawn = createArcadeCabinets(ARCADE_CABINET_SLOTS.map((slot) => ({ id: slot.id, model: slot.model, x: slot.x, z: slot.z, yaw: slotYaw(slot) })));
  roomRoot.add(drawn.root);
  const cabinets: ArcadeCabinetPlaced[] = [];
  const keebCabinet: Object3D = drawn.keeb;
  collision.kinded('arcade cabinet', () => {
    for (const slot of ARCADE_CABINET_SLOTS) {
      const yaw = slotYaw(slot);
      // `addBox` turns by the angle of the box's local +X from world +X as
      // `atan2(z, x)` measures it; a cabinet turned by `yaw` about +Y carries
      // its +X to (cos yaw, -sin yaw).
      const collider = collision.addBox(
        ARCADE_ORIGIN_X + slot.x,
        ARCADE_ORIGIN_Z + slot.z,
        ARCADE_CABINET_HALF_X,
        ARCADE_CABINET_HALF_Z,
        Math.atan2(-Math.sin(yaw), Math.cos(yaw)),
        0,
        ARCADE_FLOOR_Y + ARCADE_CABINET_HEIGHT,
        false,
        true,
      );
      cabinets.push({ slot, collider });
    }
  });

  // The claw machine (#825), east of the middle (`layout.ts`'s
  // ARCADE_CLAW_MACHINE says why), solid over its whole footprint.
  const clawMachine = placeClawMachine(roomRoot, collision);

  // The light: a cheerful fill and a key over the camera's shoulder (+X+Z).
  const fill = new HemisphereLight(PALETTE.fairyWarm, PALETTE.markerLilac, 1.1);
  fill.name = 'arcade-fill';
  const key = new DirectionalLight(PALETTE.fairyWarm, 1.2);
  key.name = 'arcade-key';
  key.position.set(20, 40, 28);
  key.target.position.set(0, 0, 0);
  key.castShadow = false;
  roomRoot.add(fill, key, key.target);

  return { walls, doorFramePosts, cabinets, keebCabinet, clawMachine, lights: [fill, key] };
}
