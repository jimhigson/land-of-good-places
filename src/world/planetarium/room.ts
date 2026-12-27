import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  DirectionalLight,
  Color,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  type Object3D,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  type Light,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { KID_HIP_HEIGHT } from '../../art/models/kid';
import { GLOW, toonMaterial } from '../../art/style/materials';
import { PALETTE } from '../../core/palette';
import type { Physics } from '../../physics/Physics';
import { addCeiling } from '../ceilings';
import {
  PLANETARIUM_ROOM_DOOR_HALF,
  PLANETARIUM_ROOM_RADIUS,
  PLANETARIUM_WALL_HEIGHT,
  PROJECTOR_HEIGHT,
  PROJECTOR_RADIUS,
  SEAT_BACK_TOP,
  SEAT_HALF_DEPTH,
  SEAT_HALF_WIDTH,
} from './dimensions';
import { skylineShape } from './skyline';
import { PLANETARIUM_FLOOR_Y, PLANETARIUM_ORIGIN_X, PLANETARIUM_ORIGIN_Z, PLANETARIUM_SEATS, PLANETARIUM_SPACES, wallPieces } from './layout';

// The show and its words ride in the room's lazy chunk.
export { StarShow } from './show';
export { ShowHud } from './showHud';
export { WhereFrom } from './whereFrom';
export { Audience } from './Audience';
export { isSkyPlaceId, SKY_PLACES, whereSheIs } from './skyPlaces';

/**
 * **The planetarium's room, furnished** (`world/interiors.ts`'s
 * `PLANETARIUM_ROOM`): a round room under a dome, two rings of seats round the
 * star projector, two spaces among them for wheelchairs, and the way out to the south.
 *
 * The wall and the dome are drawn on their insides only, so the half nearest the
 * camera is never in its way.
 */
export interface PlanetariumRoomContent {
  /** The star projector: what she presses. */
  readonly projector: Object3D;
  /** The house lights, up (1) or down (0) or between. */
  setLights(level: number): void;
  /** The skyline and the dome's edge, all the way up (1), or gone below the edge of the dome (0). */
  raiseSkyline(level: number): void;
}

const WALL = 0x5a5f9e;
const DOME = 0x2c3570;
const FLOOR = 0x474c8c;
const SKYLINE = 0x161c44;
/** A wheelchair's space on the floor: the chairs' pink, laid over the floor's blue. */
const SPACE = new Color(FLOOR).lerp(new Color(PALETTE.markerPink), 0.45).getHex();
const SPACE_HALF = 0.72;
const LAMPS = 14;
/** How much light is left with the house lights down. */
const LIGHTS_DOWN = 0.07;

const piece = (geometry: BufferGeometry, colour: number, x = 0, y = 0, z = 0): BufferGeometry => {
  const whole = geometry.index ? geometry.toNonIndexed() : geometry;
  whole.deleteAttribute('uv');
  const paint = new Float32Array(whole.getAttribute('position').count * 3);
  const mixed = new Color(colour);
  for (let i = 0; i < paint.length; i += 3) mixed.toArray(paint, i);
  whole.setAttribute('color', new BufferAttribute(paint, 3));
  return whole.translate(x, y, z);
};

function joined(pieces: BufferGeometry[], what: string, material = toonMaterial(0xffffff, { vertexColors: true })): Mesh {
  const whole = mergeGeometries(pieces);
  if (!whole) throw new Error(`planetarium: its ${what} would not merge`);
  const mesh = new Mesh(whole, material);
  mesh.name = `planetarium-${what}`;
  return mesh;
}

/** One seat, its back to -Z, its cushion's top at a child's hips. */
function seatShape(): BufferGeometry {
  const cushion = 0.2;
  const back = piece(new RoundedBoxGeometry(SEAT_HALF_WIDTH * 2, SEAT_BACK_TOP - KID_HIP_HEIGHT + 0.1, 0.2, 1, 0.08), PALETTE.markerPink);
  back.rotateX(-0.24).translate(0, (SEAT_BACK_TOP + KID_HIP_HEIGHT) / 2 - 0.04, -SEAT_HALF_DEPTH + 0.16);
  const whole = mergeGeometries([
    piece(new CylinderGeometry(0.2, 0.3, KID_HIP_HEIGHT - cushion + 0.02, 8, 1, true), PALETTE.stoneGrey, 0, (KID_HIP_HEIGHT - cushion) / 2, 0.02),
    piece(new RoundedBoxGeometry(SEAT_HALF_WIDTH * 2, cushion, SEAT_HALF_DEPTH * 2 - 0.1, 1, 0.07), PALETTE.markerPink, 0, KID_HIP_HEIGHT - cushion / 2, 0.05),
    back,
  ]);
  if (!whole) throw new Error('planetarium: a seat would not merge');
  return whole;
}

/** Half a round of lamplight on the floor, its flat side to the wall (+Z), fading into the floor's own colour. */
function lampPool(): BufferGeometry {
  const pool = piece(new CircleGeometry(1.5, 14, 0, Math.PI).rotateX(-Math.PI / 2), FLOOR); // flat-ok: the room is its own flat space, off the sphere
  const at = pool.getAttribute('position');
  const colour = pool.getAttribute('color');
  const warm = new Color(FLOOR).lerp(new Color(PALETTE.fairyWarm), 0.5);
  for (let i = 0; i < at.count; i += 1) if (Math.hypot(at.getX(i), at.getZ(i)) < 0.01) colour.setXYZ(i, warm.r, warm.g, warm.b);
  return pool;
}

/** The star projector: a ball of lenses on a column. */
function projectorPieces(): { readonly body: BufferGeometry[]; readonly lenses: BufferGeometry[] } {
  const ball = PROJECTOR_HEIGHT - 0.62;
  const lenses: BufferGeometry[] = [];
  for (let ring = 0; ring < 3; ring += 1) {
    const up = [-0.45, 0.25, 0.9][ring] as number;
    const count = [8, 8, 4][ring] as number;
    for (let i = 0; i < count; i += 1) {
      const round = ((i + ring / 2) / count) * Math.PI * 2;
      const at = { x: Math.cos(up) * Math.sin(round), y: Math.sin(up), z: Math.cos(up) * Math.cos(round) };
      lenses.push(piece(new SphereGeometry(0.09, 8, 6), PALETTE.fairyWarm, at.x * 0.58, ball + at.y * 0.58, at.z * 0.58));
    }
  }
  return {
    body: [
      piece(new CylinderGeometry(PROJECTOR_RADIUS - 0.12, PROJECTOR_RADIUS, 0.3, 24), PALETTE.stoneGrey, 0, 0.15, 0),
      piece(new CylinderGeometry(0.22, 0.4, ball - 0.6, 16), PALETTE.markerLilac, 0, (ball - 0.6) / 2 + 0.3, 0),
      piece(new SphereGeometry(0.6, 24, 16), PALETTE.skyNightTop, 0, ball, 0),
      piece(new TorusGeometry(0.61, 0.05, 6, 28).rotateX(Math.PI / 2), PALETTE.markerLilac, 0, ball, 0), // flat-ok: a band round the projector, in its own frame
    ],
    lenses,
  };
}

/** The wall's inside, facing in: flat pieces, but for the doorway. */
function wallShape(): BufferGeometry {
  const r = PLANETARIUM_ROOM_RADIUS;
  const h = PLANETARIUM_WALL_HEIGHT;
  const position: number[] = [];
  for (const { from, to } of wallPieces()) {
    const a = [Math.sin(from) * r, Math.cos(from) * r] as const;
    const b = [Math.sin(to) * r, Math.cos(to) * r] as const;
    position.push(a[0], 0, a[1], a[0], h, a[1], b[0], 0, b[1], b[0], 0, b[1], a[0], h, a[1], b[0], h, b[1]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  // Smooth round the wall: every corner faces the middle.
  const normal = new Float32Array(position.length);
  for (let i = 0; i < position.length; i += 3) {
    normal[i] = -(position[i] as number) / r;
    normal[i + 2] = -(position[i + 2] as number) / r;
  }
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  return geometry;
}

export function furnishPlanetariumRoom(deps: { readonly roomRoot: Group; readonly physics: Physics }): PlanetariumRoomContent {
  const { roomRoot, physics } = deps;
  const R = PLANETARIUM_ROOM_RADIUS;
  const H = PLANETARIUM_WALL_HEIGHT;
  const doorHalf = PLANETARIUM_ROOM_DOOR_HALF;

  // The floor, its rings, the doorway's step out and its frame.
  const floor = joined(
    [
      piece(new CylinderGeometry(R + 0.35, R + 0.35, 0.3, 64), FLOOR, 0, -0.15, 0),
      piece(new BoxGeometry(doorHalf * 2 + 0.6, 0.3, 2), FLOOR, 0, -0.151, R + 0.6),
    ],
    'floor',
  );
  floor.receiveShadow = true;
  const rings = joined(
    [[1.1, 1.3], [5.25, 5.45]].map(([inner, outer]) => piece(new RingGeometry(inner, outer, 64).rotateX(-Math.PI / 2), PALETTE.markerLilac, 0, 0.012, 0)), // flat-ok: the room is its own flat space, off the sphere
    'floor-rings',
  );
  // Where a chair is left out of a row: the same piece of floor, in the chairs' colour.
  const spaces = joined(
    PLANETARIUM_SPACES.map(({ x, z }) => {
      const round = Math.atan2(x, z);
      const out = Math.hypot(x, z);
      return piece(new RingGeometry(out - SPACE_HALF, out + SPACE_HALF, 10, 1, round - Math.PI / 2 - SPACE_HALF / out, (2 * SPACE_HALF) / out).rotateX(-Math.PI / 2), SPACE, 0, 0.012, 0); // flat-ok: the room is its own flat space, off the sphere
    }),
    'floor-spaces',
  );
  const frame = joined(
    [
      ...[-1, 1].map((side) => piece(new BoxGeometry(0.4, H, 0.5), PALETTE.markerLilac, side * (doorHalf + 0.2), H / 2, R - 0.02)),
      piece(new BoxGeometry(doorHalf * 2 + 0.8, 0.35, 0.5), PALETTE.markerLilac, 0, H - 0.175, R - 0.02),
    ],
    'door-frame',
  );
  const wall = new Mesh(wallShape(), toonMaterial(WALL));
  wall.name = 'planetarium-wall';
  const dome = new Mesh(new SphereGeometry(R, 48, 12, 0, Math.PI * 2, 0, Math.PI / 2), toonMaterial(DOME, { side: BackSide }));
  dome.name = 'planetarium-dome';
  dome.position.y = H;
  const rim = joined([piece(new TorusGeometry(R - 0.04, 0.09, 6, 64).rotateX(Math.PI / 2), PALETTE.markerLilac, 0, H, 0)], 'dome-rim'); // flat-ok: the room is its own flat space, off the sphere

  const skyline = new Mesh(skylineShape(), toonMaterial(SKYLINE));
  skyline.name = 'planetarium-skyline';
  skyline.position.y = H;

  // Soft lamps along the foot of the wall, each with its pool of light on the floor.
  const lampAt = Array.from({ length: LAMPS }, (_, i) => ((i + 0.5) / LAMPS) * Math.PI * 2).filter((round) => Math.abs(Math.sin(round / 2)) * R > doorHalf);
  const pools = joined(
    lampAt.map((round) => lampPool().rotateY(round).translate(Math.sin(round) * (R - 0.05), 0.012, Math.cos(round) * (R - 0.05))),
    'lamp-pools',
  );
  const lamps = joined(
    lampAt.map((round) => piece(new SphereGeometry(0.16, 10, 6).scale(1.5, 1, 0.5), PALETTE.fairyWarm).rotateY(round).translate(Math.sin(round) * (R - 0.02), 0.3, Math.cos(round) * (R - 0.02))),
    'lamps',
    toonMaterial(0xffffff, { vertexColors: true, glow: GLOW }),
  );

  const projector = projectorPieces();
  const machine = joined(projector.body, 'projector');
  const lenses = joined(projector.lenses, 'projector-lenses', toonMaterial(0xffffff, { vertexColors: true, glow: GLOW }));

  const projectorRoot = new Group();
  projectorRoot.name = 'planetarium-star-projector';
  projectorRoot.add(machine, lenses);

  const seats = new InstancedMesh(seatShape(), toonMaterial(0xffffff, { vertexColors: true }), PLANETARIUM_SEATS.length);
  seats.name = 'planetarium-seats';
  PLANETARIUM_SEATS.forEach((seat, i) => seats.setMatrixAt(i, new Matrix4().makeRotationY(seat.yaw).setPosition(seat.x, 0, seat.z)));

  roomRoot.add(floor, rings, spaces, frame, wall, dome, rim, skyline, pools, lamps, projectorRoot, seats);
  physics.solid(floor, 'mesh', 'planetarium floor');
  physics.solid(frame, 'mesh', 'planetarium door frame');
  physics.solid(machine, 'mesh', 'planetarium projector');
  physics.solidInstances(seats, 'hull', 'planetarium seat');
  // The wall is drawn as one skin, so its solid is a thick piece behind each flat of it.
  const THICK = 0.25;
  for (const { from, to } of wallPieces()) {
    const middle = (from + to) / 2;
    const flat = R * Math.cos((to - from) / 2);
    const half = R * Math.sin((to - from) / 2) + 0.02;
    physics.addStatic(
      physics.R.ColliderDesc.cuboid(half, H / 2, THICK / 2)
        .setTranslation(PLANETARIUM_ORIGIN_X + Math.sin(middle) * (flat + THICK / 2), PLANETARIUM_FLOOR_Y + H / 2, PLANETARIUM_ORIGIN_Z + Math.cos(middle) * (flat + THICK / 2))
        .setRotation({ x: 0, y: Math.sin(middle / 2), z: 0, w: Math.cos(middle / 2) }),
      'planetarium wall',
      { drawn: [{ object: wall }] },
    );
  }

  const fill = new HemisphereLight(0xd9dcff, PALETTE.markerLilac, 1.15);
  const key = new DirectionalLight(PALETTE.fairyWarm, 1.1);
  key.position.set(20, 40, 28);
  key.castShadow = false;
  roomRoot.add(fill, key, key.target);
  const lights: readonly (readonly [Light, number])[] = [[fill, fill.intensity], [key, key.intensity]];

  addCeiling(physics, {
    space: "the planetarium's room",
    minX: PLANETARIUM_ORIGIN_X - R - THICK,
    maxX: PLANETARIUM_ORIGIN_X + R + THICK,
    minZ: PLANETARIUM_ORIGIN_Z - R - THICK,
    maxZ: PLANETARIUM_ORIGIN_Z + R + THICK,
    floorY: PLANETARIUM_FLOOR_Y,
    wallTop: H,
  });
  return {
    projector: projectorRoot,
    raiseSkyline: (level) => {
      skyline.visible = level > 0.01;
      rim.visible = level > 0.5;
      skyline.scale.y = Math.max(0.01, level);
    },
    setLights: (level) => {
      for (const [light, full] of lights) light.intensity = full * (LIGHTS_DOWN + (1 - LIGHTS_DOWN) * level);
    },
  };
}
