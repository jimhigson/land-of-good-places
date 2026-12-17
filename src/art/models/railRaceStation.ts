import { BufferAttribute, Group, Matrix4, Mesh, type BufferGeometry } from 'three';
import { RAIL_RACE_STATION_GLB_BASE64 } from '../assets/railRaceStationGlb';
import { base64ToArrayBuffer, readGlbParts, type GlbPart } from '../style/glb';
import { addOutline, solid, toonMaterial } from '../style/materials';
import { PALETTE } from '../../core/palette';
import { STATION_RISER } from '../../world/railRace/stationDimensions';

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

const parts: Map<string, GlbPart> = readGlbParts(base64ToArrayBuffer(RAIL_RACE_STATION_GLB_BASE64));

interface PartStyle {
  readonly colour: number;
  readonly outline: number;
}

/**
 * One entry per node. A node with no entry throws rather than rendering grey.
 * Timber treads like the ride's own sleepers, posts in the boundary wall's pink
 * stone (the platform's legs stand in that wall), sky-blue rails, lemon balls.
 */
const STYLES: Record<string, PartStyle> = {
  'rail-race-station-steps': { colour: PALETTE.woodLight, outline: 0.02 },
  'rail-race-station-posts': { colour: PALETTE.stonePink, outline: 0.02 },
  'rail-race-station-railings': { colour: PALETTE.markerSky, outline: 0.012 },
  'rail-race-station-finials': { colour: PALETTE.markerLemon, outline: 0.016 },
  'rail-race-station-bridge': { colour: PALETTE.woodLight, outline: 0.02 },
  'rail-race-station-bridge-railings': { colour: PALETTE.markerSky, outline: 0.012 },
  'rail-race-station-platform': { colour: PALETTE.woodLight, outline: 0.02 },
  'rail-race-station-platform-railings': { colour: PALETTE.markerSky, outline: 0.012 },
  'rail-race-station-platform-legs': { colour: PALETTE.stonePink, outline: 0.02 },
};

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
 * blocks end, read off the steps node: the deepest vertex below the grass.
 * The bridge's fit only ever raises or lowers it, so its plan is the drawn one.
 */
export const RAIL_RACE_STATION_TOWER_REACH: number = (() => {
  const steps = part('rail-race-station-steps').geometry.getAttribute('position');
  let back = Infinity;
  for (let i = 0; i < steps.count; i += 1) if (steps.getY(i) < 0) back = Math.min(back, steps.getZ(i));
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
  const steps = part('rail-race-station-steps').geometry.getAttribute('position');
  let front = -Infinity;
  let sumX = 0;
  let count = 0;
  for (let i = 0; i < steps.count; i += 1) {
    front = Math.max(front, steps.getZ(i));
    if (Math.abs(steps.getY(i) - STATION_RISER) < 0.01) {
      sumX += steps.getX(i);
      count += 1;
    }
  }
  if (count === 0) throw new Error(`railRaceStation: no first tread ${STATION_RISER} m up in the steps`);
  return { x: sumX / count, z: front };
})();

/**
 * **The bridge and the platform, as drawn**, in the station's own frame,
 * measured off their nodes: the deck's top (`top`); the bridge from the top
 * landing's back edge (`bridgeFrom`) to the edge line (`edge`), where the
 * platform starts; and the platform's far end at the track (`end`) — so its
 * drawn reach past the edge line is `edge - end`. {@link createRailRaceStation}
 * fits these to a park's track; `world/railRace/station.ts` places them.
 */
export const RAIL_RACE_STATION_DECK: {
  readonly top: number;
  readonly bridgeFrom: number;
  readonly edge: number;
  readonly end: number;
  readonly halfWidth: number;
} = (() => {
  const bridge = part('rail-race-station-bridge').geometry;
  const platform = part('rail-race-station-platform').geometry;
  bridge.computeBoundingBox();
  platform.computeBoundingBox();
  const b = bridge.boundingBox!;
  const p = platform.boundingBox!;
  return { top: p.max.y, bridgeFrom: b.max.z, edge: p.max.z, end: p.min.z, halfWidth: p.max.x };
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
 * frame: the bridge's nodes ramp, `lift` at the edge line and nothing at the
 * top landing, every point lifted by how far along the bridge it is; the
 * platform's stretch out from the edge line to `reach` and stand `lift` up.
 * Everything else is as drawn (`null`). Exported so a measure can carry a
 * point of the drawing exactly where the game draws it.
 */
export function stationFitMatrix(name: string, fit: StationFit): Matrix4 | null {
  const { bridgeFrom, edge } = RAIL_RACE_STATION_DECK;
  if (BRIDGE_NODES.has(name)) {
    // y' = y + lift * (bridgeFrom - z) / (bridgeFrom - edge)
    const slope = fit.lift / (bridgeFrom - edge);
    return new Matrix4().set(1, 0, 0, 0, 0, 1, -slope, slope * bridgeFrom, 0, 0, 1, 0, 0, 0, 0, 1);
  }
  if (RAIL_RACE_STATION_PLATFORM_NODES.includes(name)) {
    // z' = edge + (z - edge) * stretch, y' = y + lift
    const stretch = fit.reach / AS_DRAWN.reach;
    return new Matrix4().set(1, 0, 0, 0, 0, 1, 0, fit.lift, 0, 0, stretch, edge * (1 - stretch), 0, 0, 0, 1);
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
  for (const [name, style] of Object.entries(STYLES)) {
    const matrix = stationFitMatrix(name, fit);
    const drawn = part(name).geometry;
    const fitted = matrix ? drawn.clone().applyMatrix4(matrix) : drawn;
    const mesh = new Mesh(mirror ? mirrored(fitted) : fitted, toonMaterial(style.colour));
    mesh.name = name;
    solid(mesh);
    addOutline(mesh, style.outline);
    root.add(mesh);
  }
  return root;
}
