import { BufferAttribute, Group, Mesh, type BufferGeometry } from 'three';
import { CRUISER_STATION_GLB_BASE64 } from '../assets/cruiserStationGlb';
import { base64ToArrayBuffer, readGlbParts, type GlbPart } from '../style/glb';
import { addOutline, markShared, solid, toonMaterial } from '../style/materials';
import { PALETTE } from '../../core/palette';
import {
  FLIGHTS,
  STATION_RISER,
  STATION_SIDES,
  STATION_SIGN_ARCH,
  stationFloorAt,
  type StationSide,
} from '../../world/coaster/cruiserStation';
import {
  STATION_SIGN_BEAM_Y,
  STATION_SIGN_BOARD_WIDTH,
  STATION_SIGN_BOARD_Y,
} from '../../world/coaster/cruiserStationDimensions';
import { TALLEST_CHILD_HEIGHT } from './kid';

/**
 * **The Sky Cruiser's station, as authored geometry** (`cruiserStation.glb`,
 * built by `art/blend/cruiser_station_build.py`).
 *
 * Jim, 16 December 2026: *"the sky cruiser should look like an actual roller
 * coaster start/end, modelled in blender … a raised platform with a staircase
 * that goes back-and-forth to get up to it"*. The booth he also asked for went
 * the next day — *"I don't think the sky cruiser needs a separate tickets booth
 * actually - just walking up the steps and onto the platform should provide a
 * 'ride it' option"* — so the ride is offered on the deck itself.
 *
 * Three owners, no copies, as for the Rail Race's station:
 *
 * - **`world/coaster/cruiserStationDimensions.ts`** owns every dimension; the
 *   Blender script reads them and asserts its staircase against them.
 * - **`world/coaster/cruiserStation.ts`** owns the shapes derived from them
 *   (the floor she walks, the way up, the posts) and where a station stands.
 * - **This file** owns colour. The `.glb` carries none.
 *
 * Every `cs-*` node is in the station's own frame: origin on the ground under
 * the track where the cart stops, +Z along the track to the stairs, +X away
 * from it.
 */

const parts: Map<string, GlbPart> = readGlbParts(base64ToArrayBuffer(CRUISER_STATION_GLB_BASE64));
for (const part of parts.values()) markShared(part.geometry);

/**
 * **The railings' posts are drawn without their bottoms.** Every post is sunk
 * 0.1 m into the tread, deck or ground it stands on (`Railings.finish` in
 * `art/blend/cruiser_station_build.py`), so its bottom face is inside
 * something solid and never seen. Where the ground or a path's kerb rises to
 * the first tread at a staircase's foot, the newel's bottom lay in its plane:
 * `check:coplanar`'s `terrain | cs-railings` and `path-kerb | cs-railings` on
 * the 198 m planet (20 December 2026: seed 0 restart 0, 9.5 mm; seed 3
 * restart 1, 6.8 mm — both a newel's 0.135 m square). `ART_DIRECTION.md`
 * §7: delete the hidden face, never offset a surface.
 *
 * A post's bottom is the one downward face that is square in plan; every
 * rail's underside is a slab metres long, so nothing else matches. Removed
 * from the index only: the vertices stay.
 */
function withoutPostBottoms(geometry: BufferGeometry): void {
  const index = geometry.getIndex();
  const position = geometry.getAttribute('position');
  if (!index) throw new Error('cruiserStation: cs-railings is expected to be indexed');
  const kept: number[] = [];
  let removed = 0;
  const corner = [0, 0, 0];
  for (let i = 0; i < index.count; i += 3) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const xs = ids.map((id) => position.getX(id));
    const ys = ids.map((id) => position.getY(id));
    const zs = ids.map((id) => position.getZ(id));
    corner[0] = (ys[1]! - ys[0]!) * (zs[2]! - zs[0]!) - (zs[1]! - zs[0]!) * (ys[2]! - ys[0]!);
    corner[1] = (zs[1]! - zs[0]!) * (xs[2]! - xs[0]!) - (xs[1]! - xs[0]!) * (zs[2]! - zs[0]!);
    corner[2] = (xs[1]! - xs[0]!) * (ys[2]! - ys[0]!) - (ys[1]! - ys[0]!) * (xs[2]! - xs[0]!);
    const facesDown = corner[1]! / Math.hypot(corner[0]!, corner[1]!, corner[2]!) < -0.999;
    const acrossX = Math.max(...xs) - Math.min(...xs);
    const acrossZ = Math.max(...zs) - Math.min(...zs);
    if (facesDown && Math.abs(acrossX - acrossZ) < 1e-3) {
      removed += 1;
      continue;
    }
    kept.push(ids[0]!, ids[1]!, ids[2]!);
  }
  if (removed === 0) throw new Error('cruiserStation: found no post bottom in cs-railings to remove — the model changed');
  geometry.setIndex(kept);
}
withoutPostBottoms(parts.get('cs-railings')!.geometry);

interface PartStyle {
  readonly colour: number;
  /** Outline width; omitted, none (the letters: an outline would fill their counters). */
  readonly outline?: number;
}

/**
 * One row per node, both ways round (`cruiser_station_export.py` asserts it
 * at export, and the loops below at load): a wooden coaster station open to
 * the sky — no roof since Jim, 19 Dec 2026: *"Take the blue roof off the sky
 * ride station, it obscures too much"* — cream rails and posts, lemon balls on
 * the newels.
 */
const STYLES: Readonly<Record<string, PartStyle>> = {
  'cs-deck': { colour: PALETTE.woodLight, outline: 0.02 },
  'cs-stairs': { colour: PALETTE.wood, outline: 0.02 },
  'cs-posts': { colour: PALETTE.buildingWall, outline: 0.015 },
  'cs-sign': { colour: PALETTE.signBoard, outline: 0.02 },
  'cs-letters': { colour: PALETTE.markerPink },
  'cs-railings': { colour: PALETTE.buildingWall, outline: 0.01 },
  'cs-finials': { colour: PALETTE.markerLemon, outline: 0.012 },
  'cs-gate': { colour: PALETTE.markerPink, outline: 0.012 },
  // ENTRANCE and EXIT over the stairs' feet: the arch the posts' cream, the
  // board the SKYRIDE sign's, the words green for the way in and red for the way out.
  'cs-arch': { colour: PALETTE.buildingWall, outline: 0.015 },
  'cs-arch-board': { colour: PALETTE.signBoard, outline: 0.02 },
  'cs-entrance-letters': { colour: PALETTE.leafDeep },
  'cs-exit-letters': { colour: PALETTE.flowerRed },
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

/**
 * She walks under each arch. Its beam, over the first tread, where the stairs'
 * ramp stands at most a riser higher (`stationBuild.ts`'s `stairRamps`, through
 * the nosings); and its board, over every tread it could be turned above — a
 * disc of half its width (and a hand for its depth and words) about the
 * arch's middle, which must stay over the lower flight. The tallest child
 * with the tallest hat stands on the ramp under each.
 */
const ARCH_BOARD_REACH = STATION_SIGN_BOARD_WIDTH / 2 + 0.1;
if (
  STATION_SIGN_ARCH.middleX - ARCH_BOARD_REACH < FLIGHTS.between ||
  STATION_SIGN_ARCH.middleX + ARCH_BOARD_REACH > FLIGHTS.lowerX1
) {
  throw new Error(`cruiserStation: the arch's board, turned, would reach past the lower flight`);
}
for (const [what, underside, z] of [
  ['beam', STATION_SIGN_BEAM_Y, STATION_SIGN_ARCH.z],
  ['board', STATION_SIGN_BOARD_Y, STATION_SIGN_ARCH.z + ARCH_BOARD_REACH],
] as const) {
  const head = stationFloorAt(STATION_SIGN_ARCH.middleX, z) + STATION_RISER + TALLEST_CHILD_HEIGHT;
  if (underside < head + 0.03) {
    throw new Error(`cruiserStation: the arch's ${what} at ${underside} m is not over the tallest child (${head.toFixed(2)} m)`);
  }
}

/** A node drawn, in its colour's shared material. */
function placed(name: string, geometry: BufferGeometry): Mesh {
  const style = STYLES[name]!;
  const mesh = new Mesh(geometry, paint(style.colour));
  mesh.name = name;
  solid(mesh);
  if (style.outline !== undefined) addOutline(mesh, style.outline);
  return mesh;
}

/** One platform with its stairs, posts, railings and the arch over its stairs' foot: drawn once per side. */
const SIDE_NODES = ['cs-deck', 'cs-stairs', 'cs-posts', 'cs-railings', 'cs-finials', 'cs-arch'] as const;
/** The board on each arch, about the arch's own upright — placed and turned to the camera by `stationBuild.ts`. */
const ARCH_BOARD = 'cs-arch-board';
/** Each side's word on its board, about the same upright. */
const ARCH_WORDS: Readonly<Record<StationSide, string>> = { entry: 'cs-entrance-letters', exit: 'cs-exit-letters' };
/** The SKYRIDE sign, on the entry platform's outer railing only. */
const SIGN_NODES = ['cs-sign', 'cs-letters'] as const;
/** The exit gate's leaf, about its own hinge — placed and swung by `stationBuild.ts`. */
export const GATE_NODE = 'cs-gate';

for (const name of parts.keys()) {
  if (![...SIDE_NODES, ...SIGN_NODES, ARCH_BOARD, ...Object.values(ARCH_WORDS), GATE_NODE].includes(name)) {
    throw new Error(`cruiserStation: '${name}' is in cruiserStation.glb but drawn nowhere`);
  }
}

/** The station, built. */
export interface CruiserStationModel {
  readonly root: Group;
  /**
   * Every node she can touch — both platforms, stairs, posts, railings, the
   * arches over the stairs, the sign's board. Not the SKYRIDE sign's words:
   * they stand on its board. (The arches' boards are `stationBuild.ts`'s.)
   */
  readonly solidParts: readonly Mesh[];
  /** Each side's staircase. */
  readonly stairs: Readonly<Record<StationSide, Mesh>>;
  /** Each side's platform. */
  readonly decks: Readonly<Record<StationSide, Mesh>>;
}

/**
 * The whole station at its own origin: the authored side once as the entry
 * (+X) and once mirrored across the track as the exit (−X). With `mirror`
 * (`CruiserStationPose.mirrored`) the whole of it is drawn mirrored across
 * its own `x = 0` — so the sides swap, which is the same as mirroring each
 * side the other way — except the sign's letters, which are turned half
 * round instead, so SKYRIDE still reads forwards from outside.
 */
export function createCruiserStation(mirror: boolean): CruiserStationModel {
  const root = new Group();
  root.name = 'skyCruiser:station';
  const solidParts: Mesh[] = [];
  const bySide = (name: (typeof SIDE_NODES)[number]): Record<StationSide, Mesh> => {
    const found = solidParts.filter((mesh) => mesh.name === name);
    return { entry: found[0]!, exit: found[1]! };
  };
  for (const side of STATION_SIDES) {
    // The exit is the entry mirrored, and a mirrored pose mirrors both.
    const mirrored = (side === 'exit') !== mirror;
    for (const name of SIDE_NODES) {
      const geometry = part(name).geometry;
      const mesh = placed(name, mirrored ? transformed(geometry, 'mirror') : geometry);
      mesh.userData['side'] = side;
      root.add(mesh);
      solidParts.push(mesh);
    }
  }
  for (const name of SIGN_NODES) {
    const geometry = part(name).geometry;
    const letters = name === 'cs-letters';
    const mesh = placed(name, mirror ? transformed(geometry, letters ? 'turn' : 'mirror') : geometry);
    root.add(mesh);
    if (!letters) solidParts.push(mesh);
  }
  return { root, solidParts, stairs: bySide('cs-stairs'), decks: bySide('cs-deck') };
}

/**
 * **One side's ENTRANCE or EXIT board**, about its arch's upright: the board
 * on its stub, facing +Z (solid, every part she could jump into), and its
 * word on its face (drawn only, as the SKYRIDE sign's). `stationBuild.ts` stands
 * it on that side's beam and turns it to face the camera. Never mirrored, so
 * the word reads the right way round on both sides.
 */
export function createCruiserArchSign(side: StationSide): { readonly board: Mesh; readonly word: Mesh } {
  const board = placed(ARCH_BOARD, part(ARCH_BOARD).geometry);
  const word = placed(ARCH_WORDS[side], part(ARCH_WORDS[side]).geometry);
  board.userData['side'] = side;
  word.userData['side'] = side;
  return { board, word };
}

/**
 * One leaf of the exit's one-way gate, about its hinge: it runs along +X from
 * the hinge to its tip. `stationBuild.ts` hangs one at each of
 * `STATION_GATE_HINGES`, turned to face across the flight.
 */
export function createCruiserGateLeaf(): Mesh {
  return placed(GATE_NODE, part(GATE_NODE).geometry);
}
