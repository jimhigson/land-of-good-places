import { BoxGeometry, DirectionalLight, Group, HemisphereLight, Mesh, type Light, type Object3D } from 'three';
import type { BoxCollider, CollisionWorld, WallCollider } from '../Collision';
import type { WalkSurfaces } from '../building/surfaces';
import { Plate } from '../hotel/place';
import { cornerClosedSpans, segmentsMinusGaps } from '../wallRuns';
import { PALETTE } from '../../core/palette';
import { decal, solid } from '../../art/style/materials';
import { arcadeRoomPaint, createArcadeCabinet } from '../../art/models/arcadeRoomAssets';
import {
  ARCADE_CABINET_HEIGHT,
  ARCADE_CABINET_SLOTS,
  ARCADE_KEEB_SLOT_ID,
  ARCADE_ROOM_HALF_X,
  ARCADE_ROOM_HALF_Z,
  ARCADE_ROOM_WALL_HALF,
  ARCADE_ROOM_WALL_HEIGHT,
  type ArcadeCabinetSlot,
} from './dimensions';
import { ARCADE_CABINET_HALF_X, ARCADE_CABINET_HALF_Z, ARCADE_FLOOR_Y, ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z, slotYaw } from './layout';
import { arcadeDoorGap } from './shell';

/**
 * **The arcade's room, furnished (#791)** — a lazy chunk
 * (`world/interiors.ts`'s `ARCADE_ROOM`), fetched on the approach and built
 * behind the door's iris, the library's reading room's way.
 *
 * One floor plate, four walls minus the south doorway — the south and east
 * walls hidden, not shortened, so the fixed camera looks in from +X+Z — and
 * the seven cabinets on their slots, each a filled box collider over its
 * whole footprint (control panel included, as the contract says to collide).
 * The room lights itself with a fill and a key and no point light, so it
 * spends no more lights than a hotel room.
 */

export interface ArcadeCabinetPlaced {
  readonly slot: ArcadeCabinetSlot;
  readonly root: Object3D;
  readonly collider: BoxCollider;
}

export interface ArcadeRoomContent {
  readonly walls: readonly WallCollider[];
  readonly cabinets: readonly ArcadeCabinetPlaced[];
  /** Keeb-Kerb's cabinet, whole — what the rainbow outline is drawn round. */
  readonly keebCabinet: Object3D;
  readonly lights: readonly Light[];
}

export interface ArcadeRoomDeps {
  readonly roomRoot: Group;
  readonly collision: CollisionWorld;
  readonly surfaces: WalkSurfaces;
}

/** How far the floor slab runs past the walls' centre lines: to their outer faces, so the threshold has floor under it. */
const FLOOR_APRON = ARCADE_ROOM_WALL_HALF;
const FLOOR_THICKNESS = 0.2;

export function furnishArcadeRoom(deps: ArcadeRoomDeps): ArcadeRoomContent {
  const { roomRoot, collision, surfaces } = deps;
  const originX = ARCADE_ORIGIN_X;
  const originZ = ARCADE_ORIGIN_Z;

  // The floor: the carpet's base colour, one slab to the walls' outer faces.
  const floor = solid(
    new Mesh(new BoxGeometry(ARCADE_ROOM_HALF_X * 2 + FLOOR_APRON * 2, FLOOR_THICKNESS, ARCADE_ROOM_HALF_Z * 2 + FLOOR_APRON * 2), arcadeRoomPaint('room-floor')),
  );
  floor.name = 'room-floor';
  floor.position.set(0, -FLOOR_THICKNESS / 2, 0);
  floor.receiveShadow = true;
  roomRoot.add(floor);
  surfaces.addPlatform(
    new Plate(
      ARCADE_FLOOR_Y,
      originX - ARCADE_ROOM_HALF_X - FLOOR_APRON,
      originX + ARCADE_ROOM_HALF_X + FLOOR_APRON,
      originZ - ARCADE_ROOM_HALF_Z - FLOOR_APRON,
      originZ + ARCADE_ROOM_HALF_Z + FLOOR_APRON,
    ),
  );

  // The walls, each its own node (`room-wall-n/e/s/w`). North and south take
  // the corners; east and west stop short of them by the wall's depth, so no
  // two boxes share a corner column (`check:coplanar`'s lesson).
  const sides = [
    { side: 'n', x1: -ARCADE_ROOM_HALF_X, z1: -ARCADE_ROOM_HALF_Z, x2: ARCADE_ROOM_HALF_X, z2: -ARCADE_ROOM_HALF_Z, hidden: false },
    { side: 's', x1: -ARCADE_ROOM_HALF_X, z1: ARCADE_ROOM_HALF_Z, x2: ARCADE_ROOM_HALF_X, z2: ARCADE_ROOM_HALF_Z, hidden: true },
    { side: 'w', x1: -ARCADE_ROOM_HALF_X, z1: -ARCADE_ROOM_HALF_Z, x2: -ARCADE_ROOM_HALF_X, z2: ARCADE_ROOM_HALF_Z, hidden: false },
    { side: 'e', x1: ARCADE_ROOM_HALF_X, z1: -ARCADE_ROOM_HALF_Z, x2: ARCADE_ROOM_HALF_X, z2: ARCADE_ROOM_HALF_Z, hidden: true },
  ] as const;
  const walls: WallCollider[] = [];
  for (const { side, x1, z1, x2, z2, hidden } of sides) {
    const along = side === 'n' || side === 's' ? 'x' : 'z';
    const from = along === 'x' ? x1 : z1;
    const to = along === 'x' ? x2 : z2;
    const spans = segmentsMinusGaps(from, to, side === 's' ? [arcadeDoorGap()] : []);
    const drawn =
      along === 'x'
        ? cornerClosedSpans(spans, from, to, ARCADE_ROOM_WALL_HALF)
        : spans.map(([a, b]): [number, number] => [a <= from + 1e-6 ? a + ARCADE_ROOM_WALL_HALF : a, b >= to - 1e-6 ? b - ARCADE_ROOM_WALL_HALF : b]);
    const wall = new Group();
    wall.name = `room-wall-${side}`;
    roomRoot.add(wall);
    for (const [index, [a, b]] of spans.entries()) {
      if (b - a < 0.05) continue;
      const [drawnA, drawnB] = drawn[index] ?? [a, b];
      const length = drawnB - drawnA;
      const mid = (drawnA + drawnB) / 2;
      const box = solid(
        new Mesh(
          along === 'x'
            ? new BoxGeometry(length, ARCADE_ROOM_WALL_HEIGHT, ARCADE_ROOM_WALL_HALF * 2)
            : new BoxGeometry(ARCADE_ROOM_WALL_HALF * 2, ARCADE_ROOM_WALL_HEIGHT, length),
          arcadeRoomPaint(`room-wall-${side}`),
        ),
      );
      box.name = `room-wall-${side}`;
      box.position.set(along === 'x' ? mid : x1, ARCADE_ROOM_WALL_HEIGHT / 2, along === 'x' ? z1 : mid);
      // Hidden, not shortened: the collider below is the same either way.
      if (hidden) box.visible = false;
      wall.add(box);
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

  // Neon stripes along the two drawn walls, just proud of their inner faces.
  const inner = ARCADE_ROOM_HALF_Z - ARCADE_ROOM_WALL_HALF;
  const innerX = ARCADE_ROOM_HALF_X - ARCADE_ROOM_WALL_HALF;
  const neonNorth = decal(new Mesh(new BoxGeometry(innerX * 2, 0.12, 0.04), arcadeRoomPaint('room-neon-pink')));
  neonNorth.name = 'room-neon-pink';
  neonNorth.position.set(0, 3.6, -inner + 0.03);
  const neonWest = decal(new Mesh(new BoxGeometry(0.04, 0.12, inner * 2), arcadeRoomPaint('room-neon-blue')));
  neonWest.name = 'room-neon-blue';
  neonWest.position.set(-innerX + 0.03, 3.6, 0);
  roomRoot.add(neonNorth, neonWest);

  // The doormat inside the way out: lit, so the door reads from across the room.
  const doormat = decal(new Mesh(new BoxGeometry(3, 0.02, 1.2), arcadeRoomPaint('room-lamp-glow')));
  doormat.name = 'room-doormat';
  doormat.position.set(0, 0.011, inner - 0.6);
  roomRoot.add(doormat);

  // The cabinets, each a filled box over its footprint to its marquee's top.
  const cabinets: ArcadeCabinetPlaced[] = [];
  let keebCabinet: Object3D | null = null;
  collision.kinded('arcade cabinet', () => {
    for (const slot of ARCADE_CABINET_SLOTS) {
      const root = createArcadeCabinet(slot.model, slot.id);
      const yaw = slotYaw(slot);
      root.position.set(slot.x, 0, slot.z);
      root.rotation.y = yaw;
      roomRoot.add(root);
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
      cabinets.push({ slot, root, collider });
      if (slot.id === ARCADE_KEEB_SLOT_ID) keebCabinet = root;
    }
  });
  if (!keebCabinet) throw new Error(`arcade room: no cabinet in slot '${ARCADE_KEEB_SLOT_ID}'`);

  // The light: a cheerful fill and a key over the camera's shoulder (+X+Z).
  const fill = new HemisphereLight(PALETTE.fairyWarm, PALETTE.markerLilac, 1.1);
  fill.name = 'arcade-fill';
  const key = new DirectionalLight(PALETTE.fairyWarm, 1.2);
  key.name = 'arcade-key';
  key.position.set(20, 40, 28);
  key.target.position.set(0, 0, 0);
  key.castShadow = false;
  roomRoot.add(fill, key, key.target);

  return { walls, cabinets, keebCabinet, lights: [fill, key] };
}
