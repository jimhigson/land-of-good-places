import {
  BackSide,
  BoxGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Vector3,
  type BufferAttribute,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PALETTE } from '../../core/palette';
import { ART } from '../style/artPalette';
import { addOutline, decal, markShared, solid, toonMaterial, type ToonOptions } from '../style/materials';
import { visibleBounds, visiblePoints } from '../style/measure';
import type { AssetHandle } from '../style/asset';
import type { GlbPart } from '../style/glb';
import { kitBounds, kitTreads, libraryPart, libraryPartNames, LIBRARY_SHELF_FOOTPRINT, LIBRARY_SHELL_NODES } from './libraryKit';

/**
 * **The Library's models** (#716) — the building and everything that
 * furnishes its reading room, dressed.
 *
 * ## The split, and why the glb carries no colour
 *
 * `castleAssets.ts`'s split, followed rather than reinvented. The 3D Artist
 * owns **shape**: `library.glb` (#715, `art/blend/library_build.py`, its
 * `CONTRACT` asserted against the emitted vertices on every build), read once
 * by `libraryKit.ts`. Everything below — the {@link LIBRARY_GLB_STYLES} table,
 * the ink outlines, the shadow flags, the glow of a lamp's shade — is this
 * file's. `art/blend/library_render.py` reads {@link LIBRARY_GLB_STYLES} back
 * out of this file for its review renders and copies no hex.
 *
 * ## No size is typed here
 *
 * Every figure the room builds against — a shelf's board heights, a chair's
 * seat, the desk's top, a lamp's shade — is **measured off the loaded mesh**
 * ({@link libraryBookcaseSize}, {@link libraryArmchairSize}, …; `visibleBounds`
 * for a dressed model's height), so when the Artist moves a board the books,
 * the colliders and the walkable tops move with it. The exterior's plan is
 * `libraryKit.ts`'s `LIBRARY_EXTERIOR_PLAN`, measured the same way.
 *
 * ## The few pieces the kit does not have
 *
 * The side table, the story rug, the wall sconce and the knee-high picture-book
 * bins are not in #715's kit, so they are built from primitives here. They are
 * this file's own pieces, not stand-ins for a contract figure: the bins take
 * their length and depth **from the drawn shelf** so a row of them lines up
 * with a row of cases, and their own height is theirs.
 */

// ---------------------------------------------------------------------------
// Dressing — the one place a library colour is chosen
// ---------------------------------------------------------------------------

/** A part's paint. From `PALETTE` or `ART` only (ART_DIRECTION §5). */
export interface PartStyle {
  readonly colour: number;
  /** Inverted-hull outline thickness in metres; omitted for parts that draw no silhouette. */
  readonly outline?: number;
  /** Self-lit: a lamp's shade, a lit window. Casts and catches nothing. */
  readonly glow?: true;
  /** A soft glow of its own colour, this share of it — less than a lamp's. */
  readonly lift?: number;
}

/**
 * **Every node in `library.glb`, dressed** — all of them, the owl, dragon and
 * cat of parts 4 and 5 included, so the kit has one owner of its colours and
 * the Artist's review renders read the game's own. A node with no row here
 * throws at load rather than arriving undressed, and a row naming no node
 * throws too (see the check below the table).
 *
 * **Exported, and keyed by node name with literal `PALETTE.`/`ART.` keys**,
 * for two readers. `art/blend/library_render.py` reads each row's colour key
 * out of this file's text with a regex (so no example row may appear in a
 * comment here), and a colour computed or aliased here would silently fall
 * back to the Artist's proposal in the review renders. And the storybook's dragon
 * (`world/library/reader/readerAssets.ts`, `createStoryDragon`) reads its
 * body, belly, horn and wing colours from the `dragon-*` rows, so the dragon
 * a child reads about and the one she finds in the den are one dragon — which
 * is why `dragon-wings` is `ART.miniLilac`, the storybook dragon's wings,
 * rather than the Artist's proposed pink.
 *
 * The creatures are dressed through {@link libraryKitMesh}
 * (`art/models/libraryCreatures.ts`); a faced head and the dragon's glowing
 * belly own their materials, and still take their colour and outline from here.
 *
 * The building is the park's stone, cream and sky-blue: a pale plinth and
 * darker steps a child reads as somewhere to climb, rose-stone walls, cream
 * columns and entablature, the gold open book on the pediment, a roof in the
 * park's deep sky blue, and warm lit windows. Inside, the wood is three tones
 * by weight (light tops, mid boards, dark frames — the castle's rule), the
 * lamps' shades glow, and each chair and cushion takes its own bright cloth
 * from the furnisher (the colour here is the default).
 */
export const LIBRARY_GLB_STYLES: Readonly<Record<string, PartStyle>> = {
  // --- the building -----------------------------------------------------------
  'shell-plinth': { colour: PALETTE.stoneGreyLight, outline: 0.03 },
  'shell-steps': { colour: PALETTE.stoneGrey, outline: 0.03 },
  'shell-walls': { colour: PALETTE.stonePink, outline: 0.03 },
  'shell-windows': { colour: PALETTE.buildingWindowWarm, glow: true },
  // The door and the carved book draw no outline: neither is part of the
  // building's silhouette (ART_DIRECTION §4 — outline what defines the shape),
  // and each hull lands exactly on a face of the Artist's (the door's centre
  // strip on the plinth's top, the book's raised lines on its own page block),
  // which check:coplanar rightly calls a seam.
  'shell-door': { colour: PALETTE.woodDark },
  'shell-columns': { colour: ART.cream, outline: 0.03 },
  'shell-entablature': { colour: ART.cream, outline: 0.03 },
  'shell-pediment': { colour: ART.creamDark, outline: 0.03 },
  'shell-pedimentBook': { colour: PALETTE.liftFrame },
  'shell-roof': { colour: PALETTE.buildingRoofDeep, outline: 0.03 },

  // --- the bookcases ----------------------------------------------------------
  'shelf-carcass': { colour: PALETTE.woodDark, outline: 0.02 },
  'shelf-shelves': { colour: PALETTE.wood, outline: 0.012 },
  'secretShelf-carcass': { colour: PALETTE.woodDark, outline: 0.02 },
  'secretShelf-shelves': { colour: PALETTE.wood, outline: 0.012 },

  // --- furniture --------------------------------------------------------------
  'desk-body': { colour: PALETTE.woodDark, outline: 0.02 },
  'desk-top': { colour: PALETTE.woodLight, outline: 0.018 },
  // No outline on the lamp's brass: a hair-thin stem needs none, and its
  // hull's foot would lie in the plane of the desk or table it stands on.
  'readingLamp-stem': { colour: PALETTE.liftFrame },
  'readingLamp-shade': { colour: PALETTE.buildingWindowWarm, glow: true },
  'floorLamp-base': { colour: PALETTE.woodDark, outline: 0.016 },
  'floorLamp-stem': { colour: PALETTE.liftFrame, outline: 0.01 },
  'floorLamp-shade': { colour: PALETTE.fairyWarm, glow: true },
  'armchair-frame': { colour: ART.jumperRed, outline: 0.018 },
  'armchair-seat': { colour: ART.heartPink, outline: 0.016 },
  'armchair-feet': { colour: PALETTE.woodDark, outline: 0.012 },
  'cushion-body': { colour: PALETTE.markerLilac, outline: 0.014 },

  // --- books (each instance takes its own spine colour; these are the renders') --
  'book-tall-thin': { colour: PALETTE.markerSky },
  'book-tall-thick': { colour: PALETTE.markerPink },
  'book-mid-thin': { colour: PALETTE.markerMint },
  'book-mid-thick': { colour: PALETTE.markerLemon },
  'book-short-thin': { colour: PALETTE.markerLilac },
  'book-short-thick': { colour: ART.jumperRed },
  'bookPile-cover1': { colour: PALETTE.markerSky, outline: 0.012 },
  'bookPile-cover2': { colour: ART.jumperRed, outline: 0.012 },
  'bookPile-cover3': { colour: PALETTE.markerMint, outline: 0.012 },
  'bookPile-cover4': { colour: PALETTE.markerLemon, outline: 0.012 },
  'bookPile-cover5': { colour: PALETTE.markerLilac, outline: 0.012 },
  'bookPile-pages': { colour: ART.cream },
  'reader-cover': { colour: ART.jumperRed, outline: 0.012 },

  // --- the owl librarian (#714 part 4) -----------------------------------------
  'owl-body': { colour: PALETTE.markerLilac, outline: 0.02 },
  'owl-bib': { colour: ART.biscuitMuzzle, outline: 0.012 },
  'owl-buttons': { colour: PALETTE.liftFrame },
  'owl-head': { colour: ART.biscuitFur, outline: 0.02 },
  'owl-beak': { colour: ART.chickenBeak, outline: 0.012 },
  'owl-glasses': { colour: PALETTE.liftFrame, outline: 0.01 },
  'owl-wingL': { colour: ART.biscuitFurDark, outline: 0.016 },
  'owl-wingR': { colour: ART.biscuitFurDark, outline: 0.016 },
  'owl-feet': { colour: ART.chickenBeak, outline: 0.012 },
  'owl-heldBook': { colour: ART.jumperRed, outline: 0.012 },

  // --- the secret den (#714 part 5) --------------------------------------------
  'dragon-body': { colour: ART.snakeMint, outline: 0.016 },
  'dragon-belly': { colour: ART.snakeBelly },
  'dragon-head': { colour: ART.snakeMint, outline: 0.016 },
  'dragon-horns': { colour: ART.miniHorn, outline: 0.01 },
  'dragon-spines': { colour: ART.miniHorn, outline: 0.01 },
  'dragon-wings': { colour: ART.miniLilac, outline: 0.012 },
  'dragon-tail': { colour: ART.snakeMint, outline: 0.016 },
  'dragonNest-pad': { colour: ART.heartPink, outline: 0.012 },
  'dragonNest-coversA': { colour: PALETTE.markerSky, outline: 0.012 },
  'dragonNest-coversB': { colour: PALETTE.markerLemon, outline: 0.012 },
  'dragonNest-coversC': { colour: ART.jumperRed, outline: 0.012 },
  'dragonNest-pages': { colour: ART.cream },
  'cat-body': { colour: ART.corgiTan, outline: 0.012 },
  'cat-head': { colour: ART.corgiTan, outline: 0.012 },
  'cat-tail': { colour: ART.corgiTan, outline: 0.01 },
  'cat-earL': { colour: ART.corgiTan, outline: 0.01 },
  'cat-earR': { colour: ART.corgiTan, outline: 0.01 },
};

// Every node the boot has read must have a row — a node the table misses
// would arrive undressed. Only the building's piece of the kit is here at boot
// (`libraryKitSplit.ts`), so the other half of the question — a row naming no
// node at all — is asked by `libraryRoomAssets.ts`, once the room's piece is
// registered and every node can be seen.
{
  const names = libraryPartNames();
  const undressed = names.filter((name) => !LIBRARY_GLB_STYLES[name]);
  const stale: string[] = [];
  if (undressed.length > 0) {
    throw new Error(
      `libraryAssets: LIBRARY_GLB_STYLES and library.glb disagree — undressed nodes: ${undressed.join(', ') || 'none'}; ` +
        `rows naming no node: ${stale.join(', ') || 'none'}`,
    );
  }
  for (const name of names) markShared(libraryPart(name).geometry);
}

/** The pieces the kit does not have (see the header): this file's own primitives' paint. */
export const OWN = {
  tableWood: { colour: PALETTE.wood, outline: 0.014 },
  sconceMetal: { colour: PALETTE.liftFrame, outline: 0.01 },
  sconceShade: { colour: PALETTE.fairyWarm, glow: true },
  binFrame: { colour: PALETTE.woodDark, outline: 0.02 },
  binBoard: { colour: PALETTE.wood, outline: 0.012 },
  // The bins line the two walls the camera looks in over, so it is their backs
  // it sees: a warm wood, never the near-black bark a dim room would make of it.
  binBack: { colour: PALETTE.woodDark },
  rugField: { colour: PALETTE.markerPink },
  rugBorder: { colour: PALETTE.flowerYellow },
  olderRugField: { colour: PALETTE.spookyPurpleLight },
  olderRugBorder: { colour: PALETTE.markerLemon },
  // The doormat inside the way out: daylight cream edged in sky blue, the
  // lightest thing on the dim floor, so the door reads from across the room.
  doormatField: { colour: ART.cream, lift: 0.35 },
  doormatBorder: { colour: PALETTE.markerSky },
  skirtPlinth: { colour: PALETTE.stoneGreyLight },
  skirtSteps: { colour: PALETTE.stoneGrey },
  // The ramp up the steps: the plinth's pale stone, so it reads as the
  // plinth flowing down to the path, apart from the darker steps behind it.
  ramp: { colour: PALETTE.stoneGreyLight, outline: 0.03 },
} satisfies Record<string, PartStyle>;

/** One material per paint, shared by every part painted with it. */
const materials = new Map<string, Material>();
export function paint(style: PartStyle): Material {
  const key = `${style.colour}:${style.glow ? 'glow' : 'toon'}:${style.lift ?? 0}`;
  let material = materials.get(key);
  if (!material) {
    const options: ToonOptions = style.glow
      ? { emissive: style.colour, emissiveIntensity: 0.9 }
      : style.lift !== undefined
        ? { emissive: style.colour, emissiveIntensity: style.lift }
        : {};
    material = markShared(toonMaterial(style.colour, options));
    materials.set(key, material);
  }
  return material;
}

/** A mesh, painted, shadowed and outlined by its style. */
function dress(mesh: Mesh, style: PartStyle): Mesh {
  if (style.glow) decal(mesh);
  else solid(mesh);
  if (style.outline !== undefined) addOutline(mesh, style.outline);
  return mesh;
}

/** A node's row in {@link LIBRARY_GLB_STYLES}, or a throw naming it. */
function styleOf(name: string): PartStyle {
  const style = LIBRARY_GLB_STYLES[name];
  if (!style) throw new Error(`libraryAssets: no style for node '${name}'`);
  return style;
}

/** A part's shape in `material`, its node transform carried across with it, dressed by `style`. */
function placedGlbMesh(part: GlbPart, material: Material, style: PartStyle): Mesh {
  const mesh = new Mesh(part.geometry, material);
  mesh.name = part.name;
  mesh.position.copy(part.position);
  mesh.quaternion.copy(part.quaternion);
  mesh.scale.copy(part.scale);
  return dress(mesh, style);
}

/** A node's shape in `material`, its node transform carried across with it, dressed by `style`. */
function placedKitMesh(name: string, material: Material, style: PartStyle): Mesh {
  return placedGlbMesh(libraryPart(name), material, style);
}

/**
 * **One part of any Library kit, dressed by a style row** — this file's one
 * dresser (the shared paint cache, the ink outline, the shadow flags, the
 * node transform) offered to the Library's other kit modules
 * (`libraryDenAssets.ts`, the secret den), so a second kit's table is read by
 * the same hands as this one's. `material` replaces the row's shared paint for
 * a part that has to own its material (a star that twinkles); the row's
 * outline and shadow flags still apply.
 */
export function dressGlbPart(part: GlbPart, style: PartStyle, material?: Material): Mesh {
  return placedGlbMesh(part, material ?? paint(style), style);
}

/** One node of the kit, dressed, its node transform carried across with its shape. `colour` overrides the table's (a chair's cloth). */
function kitMesh(name: string, colour?: number): Mesh {
  const style = styleOf(name);
  const used = colour === undefined ? style : { ...style, colour };
  return placedKitMesh(name, paint(used), used);
}

/**
 * **One node of the kit, dressed by {@link LIBRARY_GLB_STYLES}** — its paint,
 * its ink outline, its shadow flags and its node transform (a pivoted node's
 * translation is its pivot) — for the creature factories in
 * `libraryCreatures.ts`. The same dressing every piece of the room gets: one
 * decode (`libraryKit.ts`), one table, one dresser.
 *
 * `material` replaces the table's shared paint for a part that has to own its
 * material — a head whose face map is swapped to blink, a belly whose glow is
 * animated — so changing it can never reach another part painted the same
 * colour. The row's outline and shadow flags still apply.
 */
export function libraryKitMesh(name: string, material?: Material): Mesh {
  return material ? placedKitMesh(name, material, styleOf(name)) : kitMesh(name);
}

/** A named group of dressed kit nodes. */
export function assemble(key: string, names: readonly string[], colours: Readonly<Record<string, number>> = {}): Group {
  const root = new Group();
  root.name = key;
  for (const name of names) root.add(kitMesh(name, colours[name]));
  return root;
}

/** One of this file's own primitive parts. */
export function ownPart(name: string, geometry: BufferGeometry, style: PartStyle): Mesh {
  const mesh = new Mesh(geometry, paint(style));
  mesh.name = name;
  return dress(mesh, style);
}

/** A rounded box with its base at `base`, centred on X and Z there — chunky-toy edges. 300 triangles at two `steps` round each edge, 108 at one, enough where the rounding is a few centimetres. */
export function boxAt(name: string, style: PartStyle, w: number, h: number, d: number, x: number, base: number, z: number, radius = 0.05, steps = 2): Mesh {
  const r = Math.max(0.001, Math.min(radius, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
  const mesh = ownPart(name, new RoundedBoxGeometry(w, h, d, steps, r), style);
  mesh.position.set(x, base + h / 2, z);
  return mesh;
}

// ---------------------------------------------------------------------------
// Measuring a built model
// ---------------------------------------------------------------------------

/** A model's extent in its own frame. */
export interface PlanBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** Is this mesh an ink outline (an inverted hull), rather than the shape it outlines? */
function isOutline(mesh: Mesh): boolean {
  const material = mesh.material as Material;
  return material instanceof MeshBasicMaterial && material.side === BackSide;
}

/**
 * The extent of a built model's **shape** in `root`'s own frame — every
 * visible vertex of every painted part, never a bounding box, and never an
 * outline (the ink round a shape is not the shape: measuring it made a plinth
 * 3 cm wider than the one the park was solved with). `only` picks parts by name.
 */
export function measurePlan(root: Object3D, only?: (name: string) => boolean): PlanBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  root.updateMatrixWorld(true);
  const toRoot = new Matrix4().copy(root.matrixWorld).invert();
  const combined = new Matrix4();
  const point = new Vector3();
  root.traverse((node) => {
    if (!(node instanceof Mesh) || isOutline(node)) return;
    for (let up: Object3D | null = node; up && up !== root; up = up.parent) if (!up.visible) return;
    if (only && !only(node.name)) return;
    const position = node.geometry.getAttribute('position');
    if (!position) return;
    combined.multiplyMatrices(toRoot, node.matrixWorld);
    for (let i = 0; i < position.count; i += 1) {
      point.fromBufferAttribute(position as BufferAttribute, i).applyMatrix4(combined);
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
      minZ = Math.min(minZ, point.z);
      maxZ = Math.max(maxZ, point.z);
    }
  });
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

/**
 * How far a ray from `origin` along `direction` travels before it meets the
 * outside of one of `root`'s painted parts — front faces only, so a ray up
 * from a shelf meets the underside of the board over it, never the inside of
 * the board it starts in.
 */
export function rayTo(root: Object3D, origin: Vector3, direction: Vector3): number | null {
  root.updateMatrixWorld(true);
  const ray = new Raycaster(origin, direction.clone().normalize());
  const targets: Mesh[] = [];
  root.traverse((node) => {
    if (node instanceof Mesh && !isOutline(node)) targets.push(node);
  });
  let best: number | null = null;
  for (const hit of ray.intersectObjects(targets, false)) best = best === null ? hit.distance : Math.min(best, hit.distance);
  return best;
}

/**
 * The furthest a dressed model reaches from its origin in plan, **outlines
 * included** (`anchor.reach` counts them) — what `Library.ts` holds against the
 * manifest's bounding radius.
 */
export function dressedReach(root: Object3D): number {
  let reach = 0;
  visiblePoints(root, (p) => {
    reach = Math.max(reach, Math.hypot(p.x, p.z));
  });
  return reach;
}

// ---------------------------------------------------------------------------
// The exterior
// ---------------------------------------------------------------------------

export interface LibraryExterior {
  readonly root: Group;
  /** The front and side windows' panes — lit from inside, warm. */
  readonly windows: Mesh;
}

/**
 * The building: plinth, two full-width steps, six fat columns, the cella with
 * its round-headed door, the entablature, the pediment with its open book,
 * and the roof — `library.shell`, every node. Building-local: origin on the
 * ground at the plot's centre, the door facing +Z.
 */
export function createLibraryExterior(): LibraryExterior {
  const root = assemble('library.exterior', LIBRARY_SHELL_NODES);
  // The plinth and its steps stand in the ground, and the columns on the plinth: their outlines' floors are never seen.
  for (const name of ['shell-plinth', 'shell-steps', 'shell-columns']) {
    const slab = root.getObjectByName(name);
    if (!(slab instanceof Mesh)) throw new Error(`libraryAssets: the shell has no ${name} node`);
  }
  const windows = root.getObjectByName('shell-windows');
  if (!(windows instanceof Mesh)) throw new Error('libraryAssets: the shell has no windows node');
  return { root, windows };
}

/** A box with its +y face taken out (`BoxGeometry` builds its faces +x, -x, +y, -y, +z, -z, one group each). */
function withoutTopFace(box: BoxGeometry): BufferGeometry {
  const top = box.groups[2];
  const index = box.getIndex();
  if (!top || !index) throw new Error('libraryAssets: a box with no +y face to take out');
  const kept = Array.from(index.array);
  kept.splice(top.start, top.count);
  box.setIndex(kept);
  box.clearGroups();
  return box;
}

/**
 * **The plinth's skirt** — the stone under the plinth and the steps, down to
 * `depth` below the base, so the planet falling away under a corner never
 * shows a gap beneath a building that stands square to the up at its centre.
 * The drawn plinth is 0.36 m of stone from its base up; this is the same
 * stone carried on into the ground, 2 cm inside the plinth's faces so no face
 * of it shares a plane with one of the Artist's (`check:coplanar`). Its
 * footprint is the drawn plinth's and steps', measured; `Library.ts` measures
 * the ground round the plinth and asks for the depth that reaches it.
 */
export function createLibrarySkirt(depth: number): Group {
  const root = new Group();
  root.name = 'library.skirt';
  const inset = 0.02;
  const plinth = kitBounds(['shell-plinth']);
  const steps = kitBounds(['shell-steps']);
  for (const [name, bounds, style] of [
    ['library-skirt-plinth', plinth, OWN.skirtPlinth],
    ['library-skirt-steps', steps, OWN.skirtSteps],
  ] as const) {
    const width = bounds.maxX - bounds.minX - inset * 2;
    // The two blocks meet back to back where the steps' back meets the
    // plinth's front, as the drawn plinth and steps do (opposite faces only).
    const backZ = bounds.minZ + (name === 'library-skirt-steps' ? 0 : inset);
    const frontZ = bounds.maxZ - (name === 'library-skirt-plinth' ? 0 : inset);
    // No top: it is the drawn plinth's base, under the plinth (§7, delete the
    // hidden face) — and bent onto the planet it ran parallel to the rolling
    // ground under the plinth's rim (`check:coplanar`, seeds 1 and 11).
    const mesh = ownPart(name, withoutTopFace(new BoxGeometry(width, depth, frontZ - backZ)), style);
    mesh.position.set((bounds.minX + bounds.maxX) / 2, -depth / 2, (backZ + frontZ) / 2);
    root.add(mesh);
  }
  return root;
}

/** Where the ramp runs, building-local: `Library.ts` works it out from the layout and the measured steps. */
export interface LibraryRampSpec {
  /** Half its width across the facade, centred on x 0. */
  readonly halfWidth: number;
  /** Its foot, out on the path, where its top is at the base (local y 0). */
  readonly footZ: number;
  /** Where its top reaches `top`, up on the steps. */
  readonly topZ: number;
  /** The height it climbs to: the plinth's walkable top. */
  readonly top: number;
  /** How far its sides run down under the base, to meet the ground. */
  readonly depth: number;
}

/**
 * **The ramp up to the front door** — a wedge of the plinth's pale stone laid
 * up the middle of the steps from the path, one plane from its foot to the
 * plinth's height. A box with its corners moved: its top tilted into the
 * slope, its sides run down under the ground; its base and its back (both
 * buried in the ground or the steps) taken out, as the skirt's top is.
 */
export function createLibraryRamp(spec: LibraryRampSpec): Mesh {
  const run = spec.footZ - spec.topZ;
  if (run <= 0) throw new Error(`libraryAssets: the ramp's foot (${spec.footZ}) is not out past its top (${spec.topZ})`);
  const box = new BoxGeometry(spec.halfWidth * 2, 1, run);
  const position = box.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < position.count; i += 1) {
    const z = spec.topZ + run / 2 + position.getZ(i);
    const y = position.getY(i) > 0 ? (spec.top * (spec.footZ - z)) / run : -spec.depth;
    position.setXYZ(i, position.getX(i), y, z);
  }
  // `BoxGeometry` builds its faces +x, -x, +y, -y, +z, -z: keep the sides,
  // the slope and the front (the foot, out on the path); drop the base (-y)
  // and the back (-z, inside the steps).
  const index = box.getIndex();
  const [, , , base, , back] = box.groups;
  if (!index || !base || !back) throw new Error('libraryAssets: a box with no base or back face to take out');
  const kept = Array.from(index.array);
  kept.splice(back.start, back.count);
  kept.splice(base.start, base.count);
  box.setIndex(kept);
  box.clearGroups();
  box.computeVertexNormals();
  return ownPart('library-ramp', box, OWN.ramp);
}

// ---------------------------------------------------------------------------
// The reading room — bookcases
// ---------------------------------------------------------------------------

export type BookcaseKind = 'wall' | 'low' | 'stack';

/** A bookcase unit, measured: how long, deep and tall, and where its books stand. */
export interface BookcaseSize {
  readonly length: number;
  readonly depth: number;
  readonly height: number;
  /** Each shelf's top surface, metres up: books stand on these. */
  readonly shelfTops: readonly number[];
  /** The clear height above each shelf, to whatever is over it. */
  readonly shelfClear: readonly number[];
  /** Half the clear width between the side panels: a row of books fits in it. */
  readonly innerHalf: number;
  /** How far out the front edge of the shelf boards stands from the case's middle: a spine stands just behind it. */
  readonly boardFront: number;
}

/** The kit's bookcase, dressed: front on +Z, back on z = -depth/2, centred on X. */
function kitShelf(): Group {
  return assemble('library.shelf', ['shelf-carcass', 'shelf-shelves']);
}

/**
 * The knee-high picture-book bins — this file's own piece: the drawn shelf's
 * length and depth (so a row of bins lines up with a row of cases), a bin's
 * own height and two shelves of picture books, a back, and a top a child can
 * jump onto.
 */
function buildBin(): Group {
  const root = new Group();
  root.name = 'library.bin';
  const length = LIBRARY_SHELF_FOOTPRINT.length;
  const depth = LIBRARY_SHELF_FOOTPRINT.depth;
  const height = 1;
  const panel = 0.12;
  const board = 0.06;
  for (const side of [-1, 1]) {
    root.add(boxAt(`bin-side-${side < 0 ? 'left' : 'right'}`, OWN.binFrame, panel, height - 0.1, depth, side * (length / 2 - panel / 2), 0, 0, 0.03, 1));
  }
  // The top spans the panels, so no face of it shares a plane with theirs.
  root.add(boxAt('bin-top', OWN.binFrame, length, 0.1, depth, 0, height - 0.1, 0, 0.04, 1));
  [0.1, 0.52].forEach((y, i) => root.add(boxAt(`bin-shelf-${i}`, OWN.binBoard, length - panel * 2, board, depth - 0.06, 0, y - board, 0.01, 0.012, 1)));
  root.add(boxAt('bin-back', OWN.binBack, length - panel * 2, height - 0.1, 0.04, 0, 0, -depth / 2 + 0.035, 0.01, 1));
  return root;
}

/** A stack: two drawn shelves back to back, books on both faces. */
function buildStack(): Group {
  const root = new Group();
  root.name = 'library.stack';
  const halfDepth = LIBRARY_SHELF_FOOTPRINT.depth / 2;
  const front = kitShelf();
  front.position.z = halfDepth;
  const back = kitShelf();
  back.rotation.y = Math.PI;
  back.position.z = -halfDepth;
  root.add(front, back);
  return root;
}

export function buildBookcase(kind: BookcaseKind): Group {
  if (kind === 'low') return buildBin();
  if (kind === 'stack') return buildStack();
  return kitShelf();
}

const caseSizes = new Map<BookcaseKind, BookcaseSize>();

/**
 * A bookcase's measured size — off the built model, never off a number typed
 * here. A book stands on the up-facing top of a shelf board (the kit's
 * `shelf-shelves` treads, or the bin's own boards); the room over it is a ray
 * up to the underside of whatever is above; the side panels are a ray along
 * the bottom shelf each way.
 */
export function libraryBookcaseSize(kind: BookcaseKind): BookcaseSize {
  const known = caseSizes.get(kind);
  if (known) return known;
  const root = buildBookcase(kind);
  const all = measurePlan(root);
  // A stack's two faces are one shelf turned round, so measure that shelf and
  // carry its board front out to where the stack's front shelf stands.
  const face = kind === 'stack' ? kitShelf() : root;
  const faceOffset = kind === 'stack' ? LIBRARY_SHELF_FOOTPRINT.depth / 2 : 0;
  const plan = measurePlan(face);
  const shelfTops =
    kind === 'low'
      ? [...Array(2).keys()].map((i) => measurePlan(face, (name) => name === `bin-shelf-${i}`).maxY)
      : kitTreads('shelf-shelves').map((tread) => tread.y);
  const boards = kind === 'low' ? measurePlan(face, (name) => name.startsWith('bin-shelf')) : kitBounds(['shelf-shelves']);
  // Probe a book's own depth in from the boards' front edge.
  const probeZ = boards.maxZ - 0.1;
  const shelfClear = shelfTops.map((top) => {
    const up = rayTo(face, new Vector3(0, top + 0.005, probeZ), new Vector3(0, 1, 0)); // flat-ok: up the bookcase's own unplaced model frame, object-local
    return up === null ? plan.maxY - top : up + 0.005;
  });
  const lowest = shelfTops[0];
  if (lowest === undefined) throw new Error(`libraryAssets: the ${kind} case has no shelves to measure`);
  const right = rayTo(face, new Vector3(0, lowest + 0.1, probeZ), new Vector3(1, 0, 0));
  const left = rayTo(face, new Vector3(0, lowest + 0.1, probeZ), new Vector3(-1, 0, 0));
  if (right === null || left === null) throw new Error(`libraryAssets: no side panels found either side of the ${kind} case's bottom shelf`);
  const size: BookcaseSize = {
    length: all.maxX - all.minX,
    depth: all.maxZ - all.minZ,
    height: all.maxY - all.minY,
    shelfTops,
    shelfClear,
    innerHalf: Math.min(right, left),
    boardFront: boards.maxZ + faceOffset,
  };
  caseSizes.set(kind, size);
  return size;
}

/** One bookcase unit: its front faces local +Z, centred on X and Z (a stack's middle is its two backs). */
export function createLibraryBookcase(kind: BookcaseKind): AssetHandle {
  const root = buildBookcase(kind);
  return { root, height: visibleBounds(root).top };
}

/** A floor cushion on the story rug, in `colour`. */
export function createLibraryCushion(colour: number): AssetHandle {
  const root = assemble('library.cushion', ['cushion-body'], { 'cushion-body': colour });
  return { root, height: visibleBounds(root).top };
}

/** The cushion's measured top and radius (#715: its top at `KID_HIP_HEIGHT`, a seat). */
export function libraryCushionSize(): { readonly top: number; readonly radius: number } {
  const plan = kitBounds(['cushion-body']);
  return { top: plan.maxY, radius: Math.max(plan.maxX - plan.minX, plan.maxZ - plan.minZ) / 2 };
}

