import { modelBytes } from '../../core/modelFile';
import { BufferAttribute, Group, Matrix4, Mesh, Vector3, type BufferGeometry } from 'three';
import railRaceStationUrl from '../assets/railRaceStation.glb?url';
import { readGlbParts, type GlbPart } from '../style/glb';
import { addOutline, solid, toonMaterial } from '../style/materials';
import { boarded, BOARDS_X, BOARDS_Z, type BoardWay, planked } from '../style/planks';
import { PALETTE } from '../../core/palette';
import { STATION_EDGE_REACH, STATION_FLIGHT_COUNT, STATION_RISER, STATION_TREAD } from '../../world/railRace/stationDimensions';

/**
 * **The Rail Race station, as authored geometry** — a tower of five
 * back-and-forth flights, a bridge from its top landing to the park's edge
 * line, and a platform from there out over the boundary wall to the ride's
 * innermost track (`railRaceStation.glb`, built by
 * `art/blend/rail_race_station_build.py`). The bridge and the platform are
 * fitted to the track on each park ({@link createRailRaceStation}'s `fit`).
 *
 * Three owners, no copies, as for the gate arch (`gateArch.ts`):
 *
 * - **`world/railRace/stationDimensions.ts`** owns every dimension; the
 *   Blender script reads them and asserts its mesh against them.
 * - **The mesh** owns the plan the park reserves for the tower:
 *   {@link RAIL_RACE_STATION_TOWER_REACH} is measured off the shipped vertices.
 * - **This file** owns colour. The `.glb` carries none.
 *
 * Frame: origin on the ground at the middle of the tower, `+Z` into the park,
 * the bridge along `-Z`, the first flight on `+X`.
 */

const parts: Map<string, GlbPart> = readGlbParts(modelBytes(railRaceStationUrl));

interface PartStyle {
  readonly colour: number;
  /** Of boards, that run this way. */
  readonly boards?: BoardWay;
  readonly outline: number;
}

/**
 * One entry per node. A node with no entry throws rather than rendering grey.
 * Timber treads like the ride's own sleepers, posts in the boundary wall's pink
 * stone (the platform's legs stand in that wall), sky-blue rails, lemon balls.
 */
/** The levels, 1 to {@link STATION_FLIGHT_COUNT}: a flight, the landing it climbs to, and their railings. */
const LEVELS: readonly number[] = Array.from({ length: STATION_FLIGHT_COUNT }, (_, i) => i + 1);

const STYLES: Record<string, PartStyle> = {
  ...Object.fromEntries(LEVELS.map((k) => [`rail-race-station-flight-${k}`, { colour: PALETTE.woodLight, outline: 0.02, boards: BOARDS_X }])),
  ...Object.fromEntries(LEVELS.map((k) => [`rail-race-station-landing-${k}`, { colour: PALETTE.woodLight, outline: 0.02, boards: BOARDS_X }])),
  ...Object.fromEntries(LEVELS.map((k) => [`rail-race-station-railings-${k}`, { colour: PALETTE.markerSky, outline: 0.012 }])),
  'rail-race-station-posts': { colour: PALETTE.stonePink, outline: 0.02 },
  'rail-race-station-finials': { colour: PALETTE.markerLemon, outline: 0.016 },
  'rail-race-station-bridge': { colour: PALETTE.woodLight, outline: 0.02, boards: BOARDS_Z },
  'rail-race-station-bridge-railings': { colour: PALETTE.markerSky, outline: 0.012 },
  'rail-race-station-platform': { colour: PALETTE.woodLight, outline: 0.02, boards: BOARDS_X },
  'rail-race-station-platform-railings': { colour: PALETTE.markerSky, outline: 0.012 },
  'rail-race-station-platform-legs': { colour: PALETTE.stonePink, outline: 0.02 },
};

/**
 * **The station's parts that fade out of the camera's way apart**, by group
 * name: each level (its flight, the landing it climbs to, their railings), the
 * bridge, the platform, and the frame (the posts and their balls). The level
 * she stands on never fades while the ones in her way do
 * (`world/railRace/station.ts`'s `railRaceStationCarries`). Every node is in
 * exactly one.
 */
export const RAIL_RACE_STATION_FADE_GROUPS: ReadonlyMap<string, readonly string[]> = new Map([
  ...LEVELS.map((k): [string, readonly string[]] => [
    `railRace:station:level-${k}`,
    [`rail-race-station-flight-${k}`, `rail-race-station-landing-${k}`, `rail-race-station-railings-${k}`],
  ]),
  ['railRace:station:bridge', ['rail-race-station-bridge', 'rail-race-station-bridge-railings']],
  ['railRace:station:platform', ['rail-race-station-platform', 'rail-race-station-platform-railings', 'rail-race-station-platform-legs']],
  ['railRace:station:frame', ['rail-race-station-posts', 'rail-race-station-finials']],
]);

/** The bridge's nodes: ramped by {@link StationFit.lift} from the top landing to the edge line. */
const BRIDGE_NODES: ReadonlySet<string> = new Set(['rail-race-station-bridge', 'rail-race-station-bridge-railings']);

/**
 * **The platform's nodes** — the deck out over the wall to the track, its
 * railings, and its legs in the wall: stretched to {@link StationFit.reach} and
 * lifted by {@link StationFit.lift}. They hang over the race ring's lanes, so
 * the ride hides them while a race is run on the big ring (`RailRace`).
 */
export const RAIL_RACE_STATION_PLATFORM_NODES: readonly string[] = [
  'rail-race-station-platform',
  'rail-race-station-platform-railings',
  'rail-race-station-platform-legs',
];

for (const name of parts.keys()) {
  if (!STYLES[name]) throw new Error(`railRaceStation: '${name}' is in railRaceStation.glb but has no style here`);
  if (![...RAIL_RACE_STATION_FADE_GROUPS.values()].some((names) => names.includes(name))) {
    throw new Error(`railRaceStation: '${name}' is in no fade group`);
  }
}

/** Every vertex of the tower's walking surfaces: the flights and the landings. */
function eachStepVertex(visit: (x: number, y: number, z: number) => void): void {
  for (const k of LEVELS) {
    for (const name of [`rail-race-station-flight-${k}`, `rail-race-station-landing-${k}`]) {
      const position = part(name).geometry.getAttribute('position');
      for (let i = 0; i < position.count; i += 1) visit(position.getX(i), position.getY(i), position.getZ(i));
    }
  }
}

function part(name: string): GlbPart {
  const found = parts.get(name);
  if (!found) {
    throw new Error(`railRaceStation: '${name}' is not a node in railRaceStation.glb (it has ${[...parts.keys()].join(', ')})`);
  }
  return found;
}

/**
 * **How far the tower reaches from its own middle, in plan** — every vertex
 * from the tower's back face forward, the bridge and the platform left out
 * (they are up in the air over the lane by the wall, and the platform's legs
 * stand in the wall). The tower's back face is where its ground-standing
 * blocks end, read off the flights and landings: the deepest vertex below the grass.
 * The bridge's fit only ever raises or lowers it, so its plan is the drawn one.
 */
export const RAIL_RACE_STATION_TOWER_REACH: number = (() => {
  let back = Infinity;
  eachStepVertex((_x, y, z) => {
    if (y < 0) back = Math.min(back, z);
  });
  let reach = 0;
  for (const name of parts.keys()) {
    const position = part(name).geometry.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) {
      const z = position.getZ(i);
      // The tower's own back posts and rails stand a hair behind its back face.
      if (z < back - 0.3) continue;
      reach = Math.max(reach, Math.hypot(position.getX(i), z));
    }
  }
  return reach;
})();

/**
 * **Where she walks in to the first flight**, in the station's own unmirrored
 * frame, measured off the steps: `x` is the middle of the first tread (the one
 * tread a single riser up, {@link STATION_RISER}), `z` the station's front —
 * the furthest forward the steps stand, the front landings she walks in
 * under. The path arrives in front of it (`world/railRace/station.ts`).
 */
export const RAIL_RACE_STATION_FOOT: { readonly x: number; readonly z: number } = (() => {
  let front = -Infinity;
  eachStepVertex((_x, _y, z) => {
    front = Math.max(front, z);
  });
  const first = part('rail-race-station-flight-1').geometry.getAttribute('position');
  let sumX = 0;
  let count = 0;
  for (let i = 0; i < first.count; i += 1) {
    if (Math.abs(first.getY(i) - STATION_RISER) < 0.01) {
      sumX += first.getX(i);
      count += 1;
    }
  }
  if (count === 0) throw new Error(`railRaceStation: no first tread ${STATION_RISER} m up in the first flight`);
  return { x: sumX / count, z: front };
})();

/** The tower's walking surfaces in plan, in its own frame: how far its flights and landings reach either way. */
export const RAIL_RACE_STATION_TOWER_PLAN: { readonly halfX: number; readonly minZ: number; readonly maxZ: number } = (() => {
  let halfX = 0;
  let minZ = Infinity;
  let maxZ = -Infinity;
  eachStepVertex((x, _y, z) => {
    halfX = Math.max(halfX, Math.abs(x));
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  });
  return { halfX, minZ, maxZ };
})();

/**
 * **Each flight as the ramp her body walks up** (`physics/stairRamp.ts`), in
 * the station's own unmirrored frame, measured off the drawn treads: `foot`,
 * the floor line one tread out in front of the first riser, and `top`, the
 * nose of the landing the flight climbs to — both across the lane's width, so
 * the ramp runs over every tread's nose and meets the floor below and the
 * landing above with no step at either end. `level`'s floor and top are the
 * heights she walks between on it, for the fade (`station.ts`).
 */
export const RAIL_RACE_STATION_FLIGHTS: readonly {
  readonly name: string;
  readonly level: number;
  readonly foot: readonly [Vector3, Vector3];
  readonly top: readonly [Vector3, Vector3];
}[] = LEVELS.map((level) => {
  const name = `rail-race-station-flight-${level}`;
  const position = part(name).geometry.getAttribute('position');
  let x0 = Infinity;
  let x1 = -Infinity;
  let highest = -Infinity;
  for (let i = 0; i < position.count; i += 1) {
    x0 = Math.min(x0, position.getX(i));
    x1 = Math.max(x1, position.getX(i));
    highest = Math.max(highest, position.getY(i));
  }
  // The top tread's z-range, and the z-extent of the whole run: the flight
  // climbs towards the end its top tread is at.
  let topZ0 = Infinity;
  let topZ1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (let i = 0; i < position.count; i += 1) {
    const z = position.getZ(i);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
    if (Math.abs(position.getY(i) - highest) < 1e-4) {
      topZ0 = Math.min(topZ0, z);
      topZ1 = Math.max(topZ1, z);
    }
  }
  const climbsTowardsMinusZ = topZ0 - z0 < z1 - topZ1;
  const going = climbsTowardsMinusZ ? -1 : 1;
  const startZ = climbsTowardsMinusZ ? z1 : z0; // the first riser's face
  const endZ = climbsTowardsMinusZ ? z0 : z1; // the last tread's back, under the landing's nose
  const risers = Math.round((endZ - startZ) / going / STATION_TREAD) + 1;
  const floor = highest - (risers - 1) * STATION_RISER;
  const top = highest + STATION_RISER;
  const footZ = startZ - going * STATION_TREAD;
  return {
    name,
    level,
    foot: [new Vector3(x0, floor, footZ), new Vector3(x1, floor, footZ)],
    top: [new Vector3(x0, top, endZ), new Vector3(x1, top, endZ)],
  };
});

/**
 * **The bridge and the platform**, in the station's own frame, measured off
 * their nodes: the deck's top (`top`); the bridge from the top landing's back
 * edge (`bridgeFrom`) to the edge line (`edge`, {@link STATION_EDGE_REACH}
 * out), where the platform starts; and the platform's far end at the track
 * (`end`) — so its drawn reach past the edge line is `edge - end`.
 * `drawnEdge` is where the mesh has that line: the bridge is drawn longer than
 * it stands ({@link stationFitMatrix} brings it in). {@link createRailRaceStation}
 * fits these to a park's track; `world/railRace/station.ts` places them.
 */
export const RAIL_RACE_STATION_DECK: {
  readonly top: number;
  readonly bridgeFrom: number;
  readonly edge: number;
  readonly drawnEdge: number;
  readonly end: number;
  readonly halfWidth: number;
} = (() => {
  const bridge = part('rail-race-station-bridge').geometry;
  const platform = part('rail-race-station-platform').geometry;
  bridge.computeBoundingBox();
  platform.computeBoundingBox();
  const b = bridge.boundingBox!;
  const p = platform.boundingBox!;
  // flat-ok: the GLB's own authored frame, before `warpToSphere` bends it onto the park — the deck is level there by construction
  return { top: p.max.y, bridgeFrom: b.max.z, edge: -STATION_EDGE_REACH, drawnEdge: p.max.z, end: -STATION_EDGE_REACH - (p.max.z - p.min.z), halfWidth: p.max.x };
})();

/**
 * **How the bridge and platform are fitted to the track on a park** —
 * `world/railRace/station.ts`'s `railRaceStationPier` decides it.
 */
export interface StationFit {
  /** How far the platform runs past the edge line, metres (drawn: `edge - end`). */
  readonly reach: number;
  /** How far the platform stands over (or under) the top landing, metres: the bridge ramps between them. */
  readonly lift: number;
}

/** The fit that leaves the drawing as it was drawn. */
export const AS_DRAWN: StationFit = { reach: RAIL_RACE_STATION_DECK.edge - RAIL_RACE_STATION_DECK.end, lift: 0 };

/**
 * **The one map a node of the station is fitted by**, in the station's own
 * frame: the bridge's nodes are brought in from where they are drawn to the
 * edge line, each from its own end at the top landing, and ramp, `lift` at the edge line and nothing at the
 * top landing, every point lifted by how far along the bridge it is; the
 * platform's stretch out from the edge line to `reach` and stand `lift` up.
 * Everything else is as drawn (`null`). Exported so a measure can carry a
 * point of the drawing exactly where the game draws it.
 */
export function stationFitMatrix(name: string, fit: StationFit): Matrix4 | null {
  const { bridgeFrom, edge, drawnEdge } = RAIL_RACE_STATION_DECK;
  if (BRIDGE_NODES.has(name)) {
    // z' = edge + (z - drawnEdge) * along, then y' = y + lift * (bridgeFrom - z') / (bridgeFrom - edge)
    const { geometry } = part(name);
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const from = geometry.boundingBox!.max.z;
    const along = (from - edge) / (from - drawnEdge);
    const shift = edge - drawnEdge * along;
    const slope = fit.lift / (bridgeFrom - edge);
    return new Matrix4().set(1, 0, 0, 0, 0, 1, -slope * along, slope * (bridgeFrom - shift), 0, 0, along, shift, 0, 0, 0, 1);
  }
  if (RAIL_RACE_STATION_PLATFORM_NODES.includes(name)) {
    // z' = edge + (z - drawnEdge) * stretch, y' = y + lift
    const stretch = fit.reach / AS_DRAWN.reach;
    return new Matrix4().set(1, 0, 0, 0, 0, 1, 0, fit.lift, 0, 0, stretch, edge - drawnEdge * stretch, 0, 0, 0, 1);
  }
  return null;
}

/** The station's geometry mirrored across its own `x = 0`, winding kept outward. */
function mirrored(geometry: BufferGeometry): BufferGeometry {
  const copy = geometry.clone();
  copy.scale(-1, 1, 1);
  const index = copy.getIndex();
  if (index) {
    const swapped = index.array.slice();
    for (let i = 0; i < swapped.length; i += 3) {
      const b = swapped[i + 1]!;
      swapped[i + 1] = swapped[i + 2]!;
      swapped[i + 2] = b;
    }
    copy.setIndex(new BufferAttribute(swapped, 1));
  }
  copy.computeBoundingSphere();
  return copy;
}

/**
 * The whole station, at the origin. With `mirror`, the first flight climbs
 * on `-X` instead — the placer's choice of which side the camera sees; the
 * geometry is mirrored (and its triangles re-wound), never the node scaled,
 * so nothing downstream meets a negative determinant. `fit` brings the
 * platform to the park's track ({@link stationFitMatrix}), baked into the
 * nodes' own geometry before anything bends it onto the planet.
 */
export function createRailRaceStation(mirror: boolean, fit: StationFit = AS_DRAWN): Group {
  const root = new Group();
  root.name = 'railRace:station';
  // A group a fade group, at the identity: what fades apart is held apart.
  const groupOf = new Map<string, Group>();
  for (const [groupName, names] of RAIL_RACE_STATION_FADE_GROUPS) {
    const group = new Group();
    group.name = groupName;
    root.add(group);
    for (const name of names) groupOf.set(name, group);
  }
  for (const [name, style] of Object.entries(STYLES)) {
    const matrix = stationFitMatrix(name, fit);
    const drawn = part(name).geometry;
    const fitted = matrix ? drawn.clone().applyMatrix4(matrix) : drawn;
    const shape = mirror ? mirrored(fitted) : fitted;
    if (style.boards) boarded(shape, style.boards);
    const mesh = new Mesh(shape, style.boards ? planked(toonMaterial(style.colour)) : toonMaterial(style.colour));
    mesh.name = name;
    solid(mesh);
    addOutline(mesh, style.outline);
    groupOf.get(name)!.add(mesh);
  }
  return root;
}
