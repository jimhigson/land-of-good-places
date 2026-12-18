import { BufferAttribute, Group, Mesh, type BufferGeometry } from 'three';
import { CRUISER_STATION_GLB_BASE64 } from '../assets/cruiserStationGlb';
import { base64ToArrayBuffer, readGlbParts, type GlbPart } from '../style/glb';
import { addOutline, markShared, solid, toonMaterial } from '../style/materials';
import { PALETTE } from '../../core/palette';
import {
  STATION_RISER,
  STATION_SIDES,
  STATION_SIGN_ARCH,
  stationFloorAt,
  type StationSide,
} from '../../world/coaster/cruiserStation';
import { STATION_SIGN_BOARD_Y } from '../../world/coaster/cruiserStationDimensions';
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
  'cs-gate': { colour: PALETTE.markerPink, outline: 0.012 },
  // ENTRANCE and EXIT over the stairs' feet: the board the roof sign's cream,
  // the words green for the way in and red for the way out.
  'cs-arch': { colour: PALETTE.signBoard, outline: 0.02 },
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
 * A word built over the entry's flight, moved to the other side's: across the
 * track by twice the arch's middle. Facing along the track, it still faces
 * the same way and reads the same way round, which a mirror would not.
 */
function slid(geometry: BufferGeometry): BufferGeometry {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const middle = (box.min.x + box.max.x) / 2;
  // The words are centred on their board: one owner of where that is.
  if (Math.abs(middle - STATION_SIGN_ARCH.middleX) > 0.01) {
    throw new Error(`cruiserStation: an arch's word is centred at x ${middle.toFixed(3)}, not its arch's ${STATION_SIGN_ARCH.middleX}`);
  }
  const copy = geometry.clone();
  copy.translate(-2 * STATION_SIGN_ARCH.middleX, 0, 0);
  copy.computeBoundingSphere();
  return copy;
}

/**
 * She walks under an arch's board: over its tread, the stairs' ramp stands at
 * most a riser higher (`stationBuild.ts`'s `stairRamps`, through the nosings),
 * and the tallest child with the tallest hat stands on that.
 */
const ARCH_RAMP_TOP = stationFloorAt(STATION_SIGN_ARCH.middleX, STATION_SIGN_ARCH.z) + STATION_RISER;
if (STATION_SIGN_BOARD_Y < ARCH_RAMP_TOP + TALLEST_CHILD_HEIGHT + 0.05) {
  throw new Error(
    `cruiserStation: the arch's board at ${STATION_SIGN_BOARD_Y} m is not over the tallest child (${(ARCH_RAMP_TOP + TALLEST_CHILD_HEIGHT).toFixed(2)} m)`,
  );
}

/**
 * A node drawn. `own`: in a material of its own rather than its colour's
 * shared one — a roof, which fades alone (`GlassFade` fades materials, so a
 * shared one would take the other roof with it).
 */
function placed(name: string, geometry: BufferGeometry, own = false): Mesh {
  const style = STYLES[name]!;
  const mesh = new Mesh(geometry, own ? toonMaterial(style.colour) : paint(style.colour));
  mesh.name = name;
  solid(mesh);
  if (style.outline !== undefined) addOutline(mesh, style.outline);
  return mesh;
}

/** One platform with its stairs, posts, roof, railings and the arch over its stairs' foot: drawn once per side. */
const SIDE_NODES = ['cs-deck', 'cs-stairs', 'cs-posts', 'cs-roof', 'cs-railings', 'cs-finials', 'cs-arch'] as const;
/**
 * Each side's word on its arch — both built over the entry's flight. Never
 * mirrored, which would read it backwards: slid across the track instead
 * ({@link slid}), which a word facing along the track survives.
 */
const ARCH_WORDS: Readonly<Record<StationSide, string>> = { entry: 'cs-entrance-letters', exit: 'cs-exit-letters' };
/** The SKY CRUISER sign, on the entry side's roof only. */
const SIGN_NODES = ['cs-sign', 'cs-letters'] as const;
/** The exit gate's leaf, about its own hinge — placed and swung by `stationBuild.ts`. */
export const GATE_NODE = 'cs-gate';

for (const name of parts.keys()) {
  if (![...SIDE_NODES, ...SIGN_NODES, ...Object.values(ARCH_WORDS), GATE_NODE].includes(name)) {
    throw new Error(`cruiserStation: '${name}' is in cruiserStation.glb but drawn nowhere`);
  }
}

/** The station, built. */
export interface CruiserStationModel {
  readonly root: Group;
  /**
   * Every node she can touch — both platforms, stairs, posts, roofs, railings,
   * the arches over the stairs, the sign's board. Not the words, on the arches
   * or the roof: they stand on their boards.
   */
  readonly solidParts: readonly Mesh[];
  /** Each side's roof, alone, so the one over her can fade (`Coaster`). */
  readonly roofs: Readonly<Record<StationSide, Mesh>>;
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
 * round instead, so SKY CRUISER still reads forwards from outside.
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
      const mesh = placed(name, mirrored ? transformed(geometry, 'mirror') : geometry, name === 'cs-roof');
      mesh.userData['side'] = side;
      root.add(mesh);
      solidParts.push(mesh);
    }
    const words = part(ARCH_WORDS[side]).geometry;
    const word = placed(ARCH_WORDS[side], mirrored ? slid(words) : words);
    word.userData['side'] = side;
    root.add(word);
  }
  for (const name of SIGN_NODES) {
    const geometry = part(name).geometry;
    const letters = name === 'cs-letters';
    const mesh = placed(name, mirror ? transformed(geometry, letters ? 'turn' : 'mirror') : geometry);
    root.add(mesh);
    if (!letters) solidParts.push(mesh);
  }
  return { root, solidParts, roofs: bySide('cs-roof'), stairs: bySide('cs-stairs'), decks: bySide('cs-deck') };
}

/**
 * One leaf of the exit's one-way gate, about its hinge: it runs along +X from
 * the hinge to its tip. `stationBuild.ts` hangs one at each of
 * `STATION_GATE_HINGES`, turned to face across the flight.
 */
export function createCruiserGateLeaf(): Mesh {
  return placed(GATE_NODE, part(GATE_NODE).geometry);
}
