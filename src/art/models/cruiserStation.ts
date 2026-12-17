import { BufferAttribute, Group, Mesh, type BufferGeometry } from 'three';
import { CRUISER_STATION_GLB_BASE64 } from '../assets/cruiserStationGlb';
import { base64ToArrayBuffer, readGlbParts, type GlbPart } from '../style/glb';
import { addOutline, markShared, solid, toonMaterial } from '../style/materials';
import { PALETTE } from '../../core/palette';

/**
 * **The Sky Cruiser's station and its ticket booth, as authored geometry**
 * (`cruiserStation.glb`, built by `art/blend/cruiser_station_build.py`).
 *
 * Jim, 16 December 2026: *"the sky cruiser should look like an actual roller
 * coaster start/end, modelled in blender … a raised platform with a staircase
 * that goes back-and-forth to get up to it … and a booth at the bottom."*
 *
 * Three owners, no copies, as for the Rail Race's station:
 *
 * - **`world/coaster/cruiserStationDimensions.ts`** owns every dimension; the
 *   Blender script reads them and asserts its staircase against them.
 * - **`world/coaster/cruiserStation.ts`** owns the shapes derived from them
 *   (the floor she walks, the way up, the posts) and where a station stands.
 * - **This file** owns colour. The `.glb` carries none.
 *
 * Two frames in one file: the `cs-*` nodes are the station's own frame (origin
 * on the ground under the track where the cart stops, +Z along the track to the
 * stairs, +X away from it); the `cb-*` nodes are the mini-game booth's (origin
 * at the base, counter on +Z).
 */

const parts: Map<string, GlbPart> = readGlbParts(base64ToArrayBuffer(CRUISER_STATION_GLB_BASE64));
for (const part of parts.values()) markShared(part.geometry);

interface PartStyle {
  readonly colour: number;
  /** Outline width; omitted, none (the letters: an outline would fill their counters). */
  readonly outline?: number;
}

/**
 * One row per node, both ways round (`cruiser_station_export.py` asserts it
 * at export, and the loops below at load): a wooden coaster station with a
 * sky-blue roof — the ride's own colour, `markerSky` — cream rails and posts,
 * lemon balls on the newels.
 */
const STYLES: Readonly<Record<string, PartStyle>> = {
  'cs-deck': { colour: PALETTE.woodLight, outline: 0.02 },
  'cs-stairs': { colour: PALETTE.wood, outline: 0.02 },
  'cs-posts': { colour: PALETTE.buildingWall, outline: 0.015 },
  'cs-roof': { colour: PALETTE.markerSky, outline: 0.025 },
  'cs-sign': { colour: PALETTE.signBoard, outline: 0.02 },
  'cs-letters': { colour: PALETTE.markerPink },
  'cs-railings': { colour: PALETTE.buildingWall, outline: 0.01 },
  'cs-finials': { colour: PALETTE.markerLemon, outline: 0.012 },
  'cb-body': { colour: PALETTE.buildingWall, outline: 0.02 },
  'cb-counter': { colour: PALETTE.woodLight, outline: 0.015 },
  'cb-roof': { colour: PALETTE.markerSky, outline: 0.02 },
  'cb-sign': { colour: PALETTE.signBoard, outline: 0.015 },
  'cb-letters': { colour: PALETTE.markerPink },
};

for (const name of parts.keys()) {
  if (!STYLES[name]) throw new Error(`cruiserStation: '${name}' is in cruiserStation.glb but has no style here`);
}
for (const name of Object.keys(STYLES)) {
  if (!parts.has(name)) throw new Error(`cruiserStation: '${name}' has a style here but is not in cruiserStation.glb`);
}

function part(name: string): GlbPart {
  const found = parts.get(name);
  if (!found) throw new Error(`cruiserStation: no node '${name}' in cruiserStation.glb`);
  return found;
}

/** One material per colour, shared. */
const materials = new Map<number, ReturnType<typeof toonMaterial>>();
function paint(colour: number): ReturnType<typeof toonMaterial> {
  let material = materials.get(colour);
  if (!material) {
    material = toonMaterial(colour);
    markShared(material);
    materials.set(colour, material);
  }
  return material;
}

/**
 * A geometry turned about the station's own up, or mirrored across its
 * `x = 0` with its triangles re-wound so they still face out — the Rail
 * Race station's way: the geometry is changed, never the node scaled, so
 * nothing downstream meets a negative determinant.
 */
function transformed(geometry: BufferGeometry, how: 'mirror' | 'turn'): BufferGeometry {
  const copy = geometry.clone();
  if (how === 'turn') {
    copy.rotateY(Math.PI);
    return copy;
  }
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

function placed(name: string, geometry: BufferGeometry): Mesh {
  const style = STYLES[name]!;
  const mesh = new Mesh(geometry, paint(style.colour));
  mesh.name = name;
  solid(mesh);
  if (style.outline !== undefined) addOutline(mesh, style.outline);
  return mesh;
}

/** The station's nodes, in its own frame. */
const STATION_NODES = [...parts.keys()].filter((name) => name.startsWith('cs-'));
/** The booth's nodes, in the booth's frame. */
const BOOTH_NODES = [...parts.keys()].filter((name) => name.startsWith('cb-'));

/** The station, built. `letters` is apart from the rest: drawn, never solid (up on the roof's sign). */
export interface CruiserStationModel {
  readonly root: Group;
  /** Every node she can touch — deck, stairs, posts, roof, railings, the sign's board. */
  readonly solidParts: readonly Mesh[];
}

/**
 * The whole station at its own origin. With `mirror`, drawn mirrored across
 * its own `x = 0` (`CruiserStationPose.mirrored`) — except the sign's
 * letters, which are turned half round instead, so SKY CRUISER still reads
 * forwards from outside.
 */
export function createCruiserStation(mirror: boolean): CruiserStationModel {
  const root = new Group();
  root.name = 'skyCruiser:station';
  const solidParts: Mesh[] = [];
  for (const name of STATION_NODES) {
    const geometry = part(name).geometry;
    const letters = name === 'cs-letters';
    const mesh = placed(name, mirror ? transformed(geometry, letters ? 'turn' : 'mirror') : geometry);
    root.add(mesh);
    if (!letters) solidParts.push(mesh);
  }
  return { root, solidParts };
}

/** The ticket booth's nodes, by role, for the stall's solids. */
export interface CruiserTicketBooth {
  readonly root: Group;
  readonly body: Mesh;
  readonly counter: Mesh;
  readonly roof: Mesh;
  readonly sign: Mesh;
}

/** The ticket kiosk at the stairs' foot, in the mini-game booth's frame. */
export function createCruiserTicketBooth(): CruiserTicketBooth {
  const root = new Group();
  root.name = 'skyCruiser:ticketBooth';
  const meshes = new Map<string, Mesh>();
  for (const name of BOOTH_NODES) {
    const mesh = placed(name, part(name).geometry);
    meshes.set(name, mesh);
    root.add(mesh);
  }
  const get = (name: string): Mesh => {
    const mesh = meshes.get(name);
    if (!mesh) throw new Error(`cruiserStation: the booth has no '${name}'`);
    return mesh;
  };
  return { root, body: get('cb-body'), counter: get('cb-counter'), roof: get('cb-roof'), sign: get('cb-sign') };
}
