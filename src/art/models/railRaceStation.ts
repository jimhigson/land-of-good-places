import { BufferAttribute, Group, Mesh, type BufferGeometry } from 'three';
import { RAIL_RACE_STATION_GLB_BASE64 } from '../assets/railRaceStationGlb';
import { base64ToArrayBuffer, readGlbParts, type GlbPart } from '../style/glb';
import { addOutline, solid, toonMaterial } from '../style/materials';
import { PALETTE } from '../../core/palette';
import { STATION_PLATFORM_DEPTH, STATION_RISER } from '../../world/railRace/stationDimensions';

/**
 * **The Rail Race station, as authored geometry** — a tower of five
 * back-and-forth flights, and a bridge from its top landing out over the
 * boundary wall to a platform at the park's edge (`railRaceStation.glb`,
 * built by `art/blend/rail_race_station_build.py`).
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
};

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
 * **Where she stands on the platform over the wall**, in the station's own
 * unmirrored frame, measured off the steps: on the deck's top (`y`), across
 * the middle of the platform at the bridge's far end, {@link STATION_PLATFORM_DEPTH}
 * deep. The Rail Race's ride prompt is here, and she is set back down here
 * after a race (Jim, 17 Dec 2026).
 */
export const RAIL_RACE_STATION_PLATFORM: { readonly x: number; readonly y: number; readonly z: number } = (() => {
  const steps = part('rail-race-station-steps').geometry.getAttribute('position');
  let top = -Infinity;
  for (let i = 0; i < steps.count; i += 1) top = Math.max(top, steps.getY(i));
  let end = Infinity;
  for (let i = 0; i < steps.count; i += 1) if (steps.getY(i) > top - 0.01) end = Math.min(end, steps.getZ(i));
  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = 0; i < steps.count; i += 1) {
    if (steps.getY(i) > top - 0.01 && steps.getZ(i) < end + 0.01) {
      minX = Math.min(minX, steps.getX(i));
      maxX = Math.max(maxX, steps.getX(i));
    }
  }
  return { x: (minX + maxX) / 2, y: top, z: end + STATION_PLATFORM_DEPTH / 2 };
})();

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
 * on `-X` instead — the placer's choice of which side the booth is on; the
 * geometry is mirrored (and its triangles re-wound), never the node scaled,
 * so nothing downstream meets a negative determinant.
 */
export function createRailRaceStation(mirror: boolean): Group {
  const root = new Group();
  root.name = 'railRace:station';
  for (const [name, style] of Object.entries(STYLES)) {
    const geometry = part(name).geometry;
    const mesh = new Mesh(mirror ? mirrored(geometry) : geometry, toonMaterial(style.colour));
    mesh.name = name;
    solid(mesh);
    addOutline(mesh, style.outline);
    root.add(mesh);
  }
  return root;
}
