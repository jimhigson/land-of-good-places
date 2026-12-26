import {
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
  type BufferAttribute,
  type BufferGeometry,
  type Material,
  type MeshBasicMaterial,
  type MeshToonMaterial,
  type Object3D,
} from 'three';
import { Rng, damp } from '../../core/mathUtils';
import { PALETTE } from '../../core/palette';
import { ART } from '../../art/style/artPalette';
import { createLibraryCushion, libraryBookcaseSize, libraryCushionSize, type BookcaseKind } from '../../art/models/libraryAssets';
import {
  bakeModel,
  bakedBodyMaterial,
  bakedGlowMaterial,
  bakedOutlineMaterial,
  createLibraryArmchair,
  createLibraryDesk,
  createLibraryFloorLamp,
  createLibraryReadingLamp,
  createLibraryRug,
  createLibrarySconce,
  createLibrarySideTable,
  createShelfBook,
  libraryArmchairParts,
  libraryBookcaseBaked,
  libraryBookMaterial,
  libraryBookShapes,
  libraryDeskSize,
  libraryFloorLampSize,
  libraryReadingLampSize,
  libraryShelfBookShape,
  librarySideTableSize,
  LIBRARY_BOOK_COLOURS,
  type BakedModel,
  type BookShape,
  type LampHandle,
} from '../../art/models/libraryRoomAssets';
import type { LibraryDenNiche } from '../../art/models/libraryDenKit';
import { KID_REACH_HEIGHT } from '../../art/models/kid';
import type { LibraryProps } from './props';
import type { PoolSpot } from './lighting';
import { SHELF_BOOKS, type ShelfBook } from './shelfBooks';
import {
  pieceToRoom,
  LIBRARY_BOOKCASES,
  LIBRARY_DOOR_HALF,
  LIBRARY_FURNITURE,
  LIBRARY_READABLE_SLOTS,
  LIBRARY_SCONCE_HEIGHT,
  LIBRARY_SECRET_BOOK,
  type BookcaseSpec,
  type FurnitureSpec,
  type LocalPoint,
} from './layout';

/**
 * **Furnishing the reading room** from `layout.ts`'s tables: every bookcase,
 * every book, every chair and lamp, each registered solid through
 * `LibraryProps` in the same call that draws it.
 *
 * ## Draw calls, because there are forty bookcases and thousands of books
 *
 * - The wall cases and the low bins never move or fade, so each kind is **one
 *   `InstancedMesh`** of its baked model (`libraryAssets.ts`'s `bakeModel`:
 *   every part merged, its paint carried as vertex colour) plus one for its
 *   outlines; their books are **one `InstancedMesh` per book shape**, coloured
 *   per instance from a seeded `Rng` (never `Math.random`).
 * - The free-standing stacks fade when one stands between the camera and her
 *   ({@link StackFader}), so each owns its materials: one baked mesh, one
 *   outline, and one book `InstancedMesh` of its own.
 * - Furniture is baked per piece: two or three draw calls a chair.
 */

/** A seed for the decoration, so the same room is built on every load. */
const BOOK_SEED = 0x11b7a7;

/** How far a book's spine stands back from the front edge of the board it stands on. */
const SPINE_INSET = 0.01;
/**
 * The gap at each end of a row of books, between the last spine and the side
 * panel: a finger's width, and clear of the panel's ink outline by more than
 * `check:coplanar`'s near-plane centimetre, so no book's side shares a plane
 * with the case's hull.
 */
const ROW_END_GAP = 0.05;

/** The gap left on a shelf for a readable book's slot (#718), either side of its middle. */
const SLOT_HALF = 0.1;

/**
 * **How far a readable book (#718) stands proud of its row, at most**, metres:
 * its spine this far in front of the row's spines, so a child spots it. "At
 * most" because the whole book stays inside its case's drawn front
 * ({@link readableProud}): drawn implies solid, and the case's collider stops
 * at that face.
 */
export const READABLE_PROUD = 0.03;

/**
 * **How far a readable book leans out of its row**, radians, about the middle
 * of its base: its top towards her — the plainest "this one is different" a
 * shelf can say — and the front edge of its base a centimetre down into the
 * board, where nobody can see it.
 */
export const READABLE_LEAN = 0.1;

/** Room-local: a case's or a piece's transform. */
function placement(x: number, y: number, z: number, facingDegrees: number): Matrix4 {
  return new Matrix4().compose(
    new Vector3(x, y, z),
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (facingDegrees * Math.PI) / 180), // flat-ok: room-local yaw in the library's own flat space at (-600, -600), off the sphere
    new Vector3(1, 1, 1),
  );
}

/** Where a case stands: a wall or low case's middle is half its depth out from the wall point. */
export function bookcaseCentre(spec: BookcaseSpec): LocalPoint {
  if (spec.kind === 'stack') return spec.at;
  const depth = libraryBookcaseSize(spec.kind).depth;
  const yaw = (spec.facing * Math.PI) / 180;
  return { x: spec.at.x + Math.sin(yaw) * (depth / 2), z: spec.at.z + Math.cos(yaw) * (depth / 2) };
}

/**
 * **Every readable book within her reach** (#718's, the big readers' too): the slot's shelf
 * top, measured off the drawn case, at or under `KID_REACH_HEIGHT` — how far a
 * child's hand reaches above the floor — or the build throws. A shelf the
 * Artist moves up cannot quietly put a book out of her hand.
 */
export function assertReadableSlotsInReach(): void {
  const problems: string[] = [];
  for (const slot of LIBRARY_READABLE_SLOTS) {
    const spec = LIBRARY_BOOKCASES.find((candidate) => candidate.id === slot.bookcase);
    if (!spec) {
      problems.push(`readable slot ${slot.index + 1} names no case '${slot.bookcase}'`);
      continue;
    }
    const top = libraryBookcaseSize(spec.kind).shelfTops[slot.shelf];
    if (top === undefined) problems.push(`readable slot ${slot.index + 1} is on shelf ${slot.shelf} of ${slot.bookcase}, which has no such shelf`);
    else if (top > KID_REACH_HEIGHT) {
      problems.push(`readable slot ${slot.index + 1} (${slot.bookcase}, shelf ${slot.shelf}) stands at ${top.toFixed(3)} m, over her reach (${KID_REACH_HEIGHT} m)`);
    }
  }
  if (problems.length > 0) throw new Error(`Library: a readable book she cannot reach:\n  - ${problems.join('\n  - ')}`);
}

/**
 * One book: its shape (an index into `libraryBookShapes()`), colour and
 * transform in its case's own frame (front +Z, centred on X and Z) — the
 * frame {@link bookInstances} draws a case's row in, and the secret shelf's
 * leaf (`secretShelf.ts`) carries onto its hinge.
 */
export interface PlacedBook {
  readonly shape: number;
  readonly colour: number;
  readonly matrix: Matrix4;
}

/**
 * **Where a book stands in its case's own frame** (front +Z): on `shelf` (0
 * the bottom), `along` the board from the case's middle, its spine `proud` in
 * front of the row's spines — which stand {@link SPINE_INSET} behind the
 * boards' front edge. `proud` is clipped so the spine never passes the case's
 * drawn front: drawn implies solid, and the case's collider stops at that face.
 * The readable books and the secret shelf's pull book both stand here; a shelf
 * the case does not have throws.
 */
export function bookSpot(kind: BookcaseKind, shelf: number, along: number, bookDepth: number, proud: number): Vector3 {
  const size = libraryBookcaseSize(kind);
  const shelfY = size.shelfTops[shelf];
  if (shelfY === undefined) throw new Error(`Library: a ${kind} case has no shelf ${shelf} to stand a book on (it has ${size.shelfTops.length})`);
  const spine = size.boardFront - SPINE_INSET;
  return new Vector3(along, shelfY, spine - bookDepth / 2 + Math.min(proud, size.depth / 2 - spine));
}

/**
 * **The rows a shelf holds, in its own frame** (front +Z, centred on X, the
 * floor at 0): each board's top, the clear height over it, the half-width a
 * row fits in, and the boards' front edge. A case's (`libraryBookcaseSize`)
 * and a book niche in the secret den's walls (#719, `LIBRARY_DEN_PLAN.niches`,
 * measured off the Artist's kit in the same terms) are both this, so one loop
 * fills either.
 */
export interface ShelfRows {
  readonly shelfTops: readonly number[];
  readonly shelfClear: readonly number[];
  readonly innerHalf: number;
  readonly boardFront: number;
}

/**
 * The books on one face of one case, in the case's own frame (front +Z).
 * `back` puts them on the far face, spines out the other way. `pullBookGap`
 * leaves the secret shelf's pull book (#719, `LIBRARY_SECRET_BOOK`) its gap in
 * the row, exactly as every readable slot gets one. Exported, with
 * {@link bookInstances}, for the reader's picture bookcase
 * (`reader/pagePictures.ts`), so a shelf in a storybook is stocked by the
 * room's one rule rather than a copy of it.
 */
export function shelveFace(spec: BookcaseSpec, back: boolean, rng: Rng, shapes: readonly BookShape[], pullBookGap = false): PlacedBook[] {
  const slots = back ? [] : LIBRARY_READABLE_SLOTS.filter((slot) => slot.bookcase === spec.id);
  return shelveRows(libraryBookcaseSize(spec.kind), back, rng, shapes, (shelf) => {
    const gaps = slots.filter((slot) => slot.shelf === shelf).map((slot) => [slot.along - SLOT_HALF, slot.along + SLOT_HALF] as const);
    if (pullBookGap && shelf === LIBRARY_SECRET_BOOK.shelf) gaps.push([LIBRARY_SECRET_BOOK.along - SLOT_HALF, LIBRARY_SECRET_BOOK.along + SLOT_HALF] as const);
    return gaps;
  });
}

/**
 * **One shelf's rows of books**, in its own frame: on every board a book of
 * some height fits on, a row from end to end with a short gap now and then,
 * leaving `gapsOn(shelf)` clear — a case's face ({@link shelveFace}) or a den
 * niche ({@link shelveDenNiches}). Every number it draws comes off `rng` in a
 * fixed order, so the same stream fills the same rows on every load.
 */
function shelveRows(
  size: ShelfRows,
  back: boolean,
  rng: Rng,
  shapes: readonly BookShape[],
  gapsOn: (shelf: number) => readonly (readonly [number, number])[],
): PlacedBook[] {
  const books: PlacedBook[] = [];
  const spineZ = size.boardFront - SPINE_INSET;
  size.shelfTops.forEach((shelfY, shelf) => {
    const clear = size.shelfClear[shelf] ?? 0;
    const fits = shapes.map((shape, index) => ({ shape, index })).filter(({ shape }) => shape.height <= clear - 0.04);
    if (fits.length === 0) return;
    const gaps = gapsOn(shelf);
    let x = -size.innerHalf + ROW_END_GAP;
    const end = size.innerHalf - ROW_END_GAP;
    while (x < end) {
      // Now and then a short gap, so a shelf reads as books rather than a wall of colour.
      if (rng.chance(0.06)) {
        x += rng.range(0.06, 0.18);
        continue;
      }
      const pick = rng.pick(fits);
      const t = pick.shape.thickness;
      if (x + t > end) break;
      const centre = x + t / 2;
      if (gaps.some(([from, to]) => centre + t / 2 > from && centre - t / 2 < to)) {
        x += 0.02;
        continue;
      }
      const matrix = new Matrix4().compose(
        new Vector3(centre, shelfY, back ? -spineZ + pick.shape.depth / 2 : spineZ - pick.shape.depth / 2),
        new Quaternion(),
        new Vector3(1, 1, 1),
      );
      books.push({ shape: pick.index, colour: rng.pick(LIBRARY_BOOK_COLOURS), matrix });
      x += t + 0.004;
    }
  });
  return books;
}

/** A seed for the den's books, of its own (#719): the room's are drawn from {@link BOOK_SEED}'s stream, and a den that took from it would reshuffle every case. */
const DEN_BOOK_SEED = 0x0b00d7;

/**
 * **The secret den's niche books** (#719): every row of every book niche the
 * Artist cut into the den's far walls, filled exactly as a case's face is
 * ({@link shelveRows}) — a niche is measured in a case's own terms
 * (`LibraryDenNiche`: its boards' tops, the clear over each, its half-width,
 * its boards' front) — from a seed of the den's own, so no book in the reading
 * room moves. One `InstancedMesh` for the lot, in the den kit's own frame (the
 * frame `LIBRARY_DEN_PLAN` measures in, its floor `floorTop` up): the den is
 * shown and hidden whole and its walls never fade, so its books share the
 * room's book paint.
 */
export function shelveDenNiches(niches: readonly LibraryDenNiche[], floorTop: number): InstancedMesh {
  const rng = new Rng(DEN_BOOK_SEED);
  const shapes = libraryBookShapes();
  const books: PlacedBook[] = [];
  for (const niche of niches) {
    const place = placement(niche.centre.x, floorTop, niche.centre.z, niche.facing);
    for (const book of shelveRows(niche, false, rng, shapes, () => [])) books.push({ ...book, matrix: new Matrix4().multiplyMatrices(place, book.matrix) });
  }
  if (books.length === 0) throw new Error(`Library: the secret den's ${niches.length} book niche(s) took no books — the Artist's niches no longer fit the kit's book blocks`);
  const instanced = bookInstances(books, shapes, libraryBookMaterial());
  instanced.name = 'library.den.books';
  return instanced;
}

/**
 * How far the leaning readable book reaches from the middle of its base,
 * measured off the shape's own vertices turned by {@link READABLE_LEAN}:
 * forward (+Z, out of the case), up, and down (negative: into the board).
 */
function leaningReach(): { readonly forward: number; readonly top: number; readonly bottom: number } {
  const shape = libraryShelfBookShape();
  const lean = new Matrix4().makeRotationX(READABLE_LEAN);
  const position = shape.geometry.getAttribute('position') as BufferAttribute;
  const point = new Vector3();
  let forward = -Infinity;
  let top = -Infinity;
  let bottom = Infinity;
  for (let i = 0; i < position.count; i += 1) {
    point.fromBufferAttribute(position, i).applyMatrix4(lean);
    forward = Math.max(forward, point.z);
    top = Math.max(top, point.y);
    bottom = Math.min(bottom, point.y);
  }
  return { forward, top, bottom };
}

/**
 * **How far a readable book stands proud of its row on a case of this kind**:
 * {@link READABLE_PROUD}, or less if the lean would carry its top past the
 * case's drawn front — the face the case's collider stops at — so no part of a
 * book she can see stands where she could walk. Measured: the row's spines,
 * the book's depth, the case's front, the lean's reach.
 *
 * Measured on 16 Oct 2026 off the kit's wall case and stack alike: the case's
 * front stands 6 cm in front of the row's spines and the lean carries the
 * book's top 4.1 cm forward, so a book stands 1.9 cm proud at its base and its
 * top meets the case's front face. Throws if a case leaves no room at all: a
 * readable book must stand at least as far out as its row.
 */
function readableProud(kind: BookcaseKind): number {
  const size = libraryBookcaseSize(kind);
  const shape = libraryShelfBookShape();
  const spine = size.boardFront - SPINE_INSET;
  const room = size.depth / 2 - (spine - shape.depth / 2) - leaningReach().forward;
  if (room < 0) {
    throw new Error(
      `Library: a readable book leaning ${READABLE_LEAN} rad cannot stay inside a ${kind} case: its top would stand ${(-room).toFixed(3)} m past the case's front even level with its row`,
    );
  }
  return Math.min(READABLE_PROUD, room);
}

/**
 * **A readable book on its shelf** (#718), in its case's own frame (front
 * +Z): `slot.along` across, its base on the slot's board, its spine
 * {@link readableProud} in front of the row's, leaning {@link READABLE_LEAN}.
 * `shelveFace` left the gap for it ({@link SLOT_HALF} either side), and the
 * build throws if the book does not fit there — through a side panel, or
 * through the board above.
 */
function shelfBookMesh(entry: ShelfBook, spec: BookcaseSpec): Mesh {
  const size = libraryBookcaseSize(spec.kind);
  const shape = libraryShelfBookShape();
  const shelfY = size.shelfTops[entry.slot.shelf];
  const clear = size.shelfClear[entry.slot.shelf];
  const where = `'${entry.book.id}' (readable slot ${entry.slot.index + 1}, ${spec.id} shelf ${entry.slot.shelf})`;
  if (shelfY === undefined || clear === undefined) throw new Error(`Library: ${where} names a shelf the case does not have`);
  const reach = leaningReach();
  if (reach.top >= clear) throw new Error(`Library: ${where} stands ${reach.top.toFixed(3)} m tall leaning, but the board above is ${clear.toFixed(3)} m over it`);
  if (Math.abs(entry.slot.along) + shape.thickness / 2 > size.innerHalf) {
    throw new Error(`Library: ${where} is ${entry.slot.along} m along, through the case's side (${size.innerHalf.toFixed(3)} m from its middle)`);
  }
  if (shape.thickness / 2 >= SLOT_HALF) throw new Error(`Library: ${where} is ${shape.thickness.toFixed(3)} m thick, wider than the gap its row leaves (${(SLOT_HALF * 2).toFixed(2)} m)`);
  const mesh = createShelfBook(PALETTE[entry.book.cover]);
  mesh.name = `library.book.${entry.book.id}`;
  const outline = mesh.children[0];
  if (outline) outline.name = `${mesh.name}.outline`;
  mesh.position.copy(bookSpot(spec.kind, entry.slot.shelf, entry.slot.along, shape.depth, readableProud(spec.kind)));
  mesh.rotation.x = READABLE_LEAN;
  return mesh;
}

/**
 * One case's books as a single `InstancedMesh`: every shape is the first
 * book's geometry scaled to its own measured size, so one case is one draw
 * call — the stacks fade and the secret shelf swings, so each owns its books.
 * `offset` carries a row drawn in the case-centred frame into another: the
 * secret leaf's, whose origin is its back-left edge (`secretShelf.ts`).
 */
export function bookInstances(books: readonly PlacedBook[], shapes: readonly BookShape[], material: Material, offset?: Vector3): InstancedMesh {
  const base = shapes[0]!;
  const instanced = new InstancedMesh(shelvedBook(base), material, books.length);
  const scaled = new Matrix4();
  const shift = offset ? new Matrix4().makeTranslation(offset.x, offset.y, offset.z) : null;
  const colour = new Color();
  books.forEach((book, index) => {
    const shape = shapes[book.shape]!;
    scaled.makeScale(shape.thickness / base.thickness, shape.height / base.height, shape.depth / base.depth).premultiply(book.matrix);
    if (shift) scaled.premultiply(shift);
    instanced.setMatrixAt(index, scaled);
    instanced.setColorAt(index, colour.setHex(book.colour));
  });
  instanced.instanceMatrix.needsUpdate = true;
  if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
  instanced.computeBoundingSphere();
  return instanced;
}

/**
 * A book as it is drawn on a shelf, among a few thousand: a plain block, with
 * no back and no bottom, which only the shelf ever sees. 8 triangles; the kit's
 * book has 28, most of them in corners a pixel wide. The one she can take down
 * is the kit's own (`createShelfBook`).
 */
function shelvedBook(shape: BookShape): BufferGeometry {
  shape.geometry.computeBoundingBox();
  const { min, max } = shape.geometry.boundingBox!;
  const block = new BoxGeometry(max.x - min.x, max.y - min.y, max.z - min.z); // flat-ok: the book's own box, in its own frame
  block.translate((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
  // `BoxGeometry` lays its faces +x, -x, +y, -y, +z, -z, six corners each.
  const corners = Array.from(block.getIndex()!.array);
  block.setIndex([...corners.slice(0, 18), ...corners.slice(24, 30)]);
  block.clearGroups();
  return block;
}

/**
 * **A free-standing stack that gets out of the way.** The fixed camera looks
 * down from +X+Z at 38 degrees, so a 3.2 m case hides about four metres of
 * floor behind it, and the aisles between the stacks are exactly that floor.
 * When the line from her to the camera passes through a stack, the stack
 * eases to translucent; when it clears, back to solid — FoliageFade's trees,
 * for bookcases.
 */
export class StackFader {
  readonly id: string;
  readonly group: Group;
  readonly centre: LocalPoint;
  readonly facing: number;
  readonly halfLength: number;
  readonly halfDepth: number;
  readonly height: number;
  private readonly materials: (MeshToonMaterial | MeshBasicMaterial | Material)[];
  private alphaNow = 1;
  /** What is drawn in its place once it is quite gone: the line on the floor where it still stands. */
  private stump: Object3D | null = null;

  constructor(id: string, group: Group, centre: LocalPoint, facing: number, size: { length: number; depth: number; height: number }, materials: Material[]) {
    this.id = id;
    this.group = group;
    this.centre = centre;
    this.facing = facing;
    this.halfLength = size.length / 2;
    this.halfDepth = size.depth / 2;
    this.height = size.height;
    this.materials = materials;
  }

  get alpha(): number {
    return this.alphaNow;
  }

  /**
   * Does the line from a room-local point up to the camera pass through this
   * case (grown by `margin`)? The slab test in the case's own frame.
   */
  hides(from: Vector3, camera: Vector3, margin = 0.35): boolean {
    const yaw = (this.facing * Math.PI) / 180;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const local = (p: Vector3): [number, number, number] => {
      const dx = p.x - this.centre.x;
      const dz = p.z - this.centre.z;
      return [dx * cos - dz * sin, p.y, dx * sin + dz * cos];
    };
    const a = local(from);
    const b = local(camera);
    const lo = [-this.halfLength - margin, 0, -this.halfDepth - margin];
    const hi = [this.halfLength + margin, this.height + margin, this.halfDepth + margin];
    let enter = 0;
    let exit = 1;
    for (let axis = 0; axis < 3; axis += 1) {
      const start = a[axis]!;
      const delta = b[axis]! - start;
      if (Math.abs(delta) < 1e-9) {
        if (start < lo[axis]! || start > hi[axis]!) return false;
        continue;
      }
      const t1 = (lo[axis]! - start) / delta;
      const t2 = (hi[axis]! - start) / delta;
      enter = Math.max(enter, Math.min(t1, t2));
      exit = Math.min(exit, Math.max(t1, t2));
      if (enter > exit) return false;
    }
    return true;
  }

  /** Draws `stump` whenever this has faded right away, so what still stops her can be seen. */
  leaveStump(stump: Object3D): void {
    this.stump = stump;
    stump.visible = false;
  }

  /** Ease towards `target` opacity. */
  fadeTowards(target: number, dt: number): void {
    if (this.alphaNow === target) return;
    const next = damp(this.alphaNow, target, 0.09, dt);
    this.setAlpha(Math.abs(next - target) < 1e-3 ? target : next);
  }

  setAlpha(alpha: number): void {
    const wasOpaque = this.alphaNow >= 0.999;
    this.alphaNow = alpha;
    const opaque = alpha >= 0.999;
    this.group.visible = alpha > 0;
    if (this.stump) this.stump.visible = alpha <= 0;
    for (const material of this.materials) {
      material.opacity = alpha;
      if (opaque !== wasOpaque) {
        material.transparent = !opaque;
        material.depthWrite = opaque;
        material.needsUpdate = true;
      }
    }
  }
}

/** One readable book (#718) as furnished: its book and slot (`shelfBooks.ts`'s pairing), and what was drawn. */
export interface FurnishedShelfBook extends ShelfBook {
  /**
   * `library.book.<bookId>`, its outline `library.book.<bookId>.outline`: in a
   * stack, under the stack's group (it fades with the stack); on a wall case,
   * under the room with its case's transform composed.
   */
  readonly mesh: Mesh;
  /** Its own paint, nobody else's — the recommendation's glow (#718, Step 6) lights exactly this book. */
  readonly material: MeshToonMaterial;
  /** Where the mesh's origin — the middle of the book's base — stands, room-local. */
  readonly local: LocalPoint;
}

/**
 * **The secret shelf, as furnished** (#719): its spec and the books on its one
 * face, in the case-centred frame, with the pull book's gap left in the row.
 * The case itself is **not** drawn or made solid here — `secretShelf.ts`'s
 * `SecretLeaf` draws it on its hinge and makes it one moving solid — so the
 * furnisher hands the row over rather than instancing it.
 */
export interface FurnishedSecret {
  readonly spec: BookcaseSpec;
  readonly books: readonly PlacedBook[];
}

/** What furnishing the room hands back. */
export interface Furnished {
  readonly stacks: readonly StackFader[];
  readonly pools: readonly PoolSpot[];
  readonly bookCount: number;
  /** Every placed piece's drawn group, by layout id — for the checks to measure against its collider. */
  readonly pieces: ReadonlyMap<string, Object3D>;
  /** The readable books (#718), in `SHELF_BOOKS`' order: one per `BOOKS` entry. */
  readonly shelfBooks: readonly FurnishedShelfBook[];
  /** The secret shelf's row (#719), for the leaf that swings it. */
  readonly secret: FurnishedSecret;
}

/** The cloth of each chair's frame and each cushion — the park's own bright colours, a different one each; the storyteller's chair the castle's tapestry red. */
const CHAIR_CLOTH: Readonly<Record<string, number>> = {
  'story-chair': ART.castleTapestry,
  'story-armchair-west': PALETTE.markerLilac,
  'story-armchair-east': PALETTE.markerMint,
  'nook-armchair': PALETTE.markerSky,
  'east-armchair': PALETTE.markerPink,
};
const CUSHION_CLOTH = [PALETTE.markerLemon, PALETTE.markerMint, PALETTE.markerSky, PALETTE.markerPink, PALETTE.markerLilac] as const;

/** The story rug's drawn size. */
const RUG_WIDTH = 7;
const RUG_DEPTH = 4.4;
/** How deep the doormat inside the way out is. */
const DOORMAT_DEPTH = 1.2;

export function furnishReadingRoom(root: Group, props: LibraryProps): Furnished {
  assertReadableSlotsInReach();
  const rng = new Rng(BOOK_SEED);
  const shapes = libraryBookShapes();
  const bodyMaterial = bakedBodyMaterial();
  const outlineMaterial = bakedOutlineMaterial();
  const pieces = new Map<string, Object3D>();

  /** A baked model's meshes, under `group`, with the given body/outline materials. Returns the body, what a solid is made of. */
  const addBaked = (group: Group, baked: BakedModel, body: Material, outline: Material): Mesh => {
    const mesh = new Mesh(baked.body, body);
    mesh.name = `${group.name}.body`;
    group.add(mesh);
    if (baked.outline) {
      const shell = new Mesh(baked.outline, outline);
      shell.name = `${group.name}.outline`;
      shell.renderOrder = -1;
      group.add(shell);
    }
    for (const glow of baked.glows) {
      const lit = new Mesh(glow.geometry, bakedGlowMaterial(glow.colour, glow.intensity));
      // `.lit`, not `.glow`: this is the lit part of a model — a lamp's shade, which is drawn and is solid — and `check:solids`' drawn-top oracle
      // ignores every mesh named like a halo (`drawnTops.mts`'s `DRAWN_IGNORE`), so a shade named `glow` had nothing drawn under the girl who stood on it.
      lit.name = `${group.name}.lit`;
      group.add(lit);
    }
    return mesh;
  };

  // ------------------------------------------------------------ bookcases
  const fixedMatrices = new Map<BookcaseKind, Matrix4[]>();
  /** Each fixed case's id, in its kind's instance order: what its solid is called. */
  const fixedIds = new Map<BookcaseKind, string[]>();
  const fixedBooks: { shape: number; colour: number; matrix: Matrix4 }[] = [];
  const stacks: StackFader[] = [];
  const shelved = new Map<number, FurnishedShelfBook>();
  let secret: FurnishedSecret | null = null;
  let bookCount = 0;
  for (const spec of LIBRARY_BOOKCASES) {
    const size = libraryBookcaseSize(spec.kind);
    const centre = bookcaseCentre(spec);
    const transform = placement(centre.x, 0, centre.z, spec.facing);
    // The secret shelf (#719) is one moving solid that rests shut in the wall
    // or swung open into the den, and `SecretLeaf` holds both footprints
    // clear, so it is the one case not placed here. The others' footprints
    // are held clear here; their drawings are made solid below.
    if (!spec.secret) {
      props.box(`bookcase ${spec.id}`, { x: centre.x, z: centre.z, facing: spec.facing, halfLength: size.length / 2, halfDepth: size.depth / 2 }, size.height);
    }
    let books: PlacedBook[];
    if (spec.secret) {
      // The secret shelf's row is drawn from a fork of the stream at this
      // case's turn, with the pull book's gap left in it; the stream itself is
      // walked past the case exactly as for an ordinary case (the fork reads
      // the same numbers, and only the gap's extra steps differ), so the gap
      // moves no other case's books.
      books = shelveFace(spec, false, new Rng(rng.state), shapes, true);
      shelveFace(spec, false, rng, shapes);
    } else {
      books = [...shelveFace(spec, false, rng, shapes), ...(spec.kind === 'stack' ? shelveFace(spec, true, rng, shapes) : [])];
    }
    bookCount += books.length;
    // The readable books standing in this case's gaps (#718), each in its own
    // case-local place; where each goes in the scene is the case kind's own.
    const readable = SHELF_BOOKS.filter((entry) => entry.slot.bookcase === spec.id).map((entry) => {
      const mesh = shelfBookMesh(entry, spec);
      const at = mesh.position.clone().applyMatrix4(transform);
      const placed: FurnishedShelfBook = { ...entry, mesh, material: mesh.material as MeshToonMaterial, local: { x: at.x, z: at.z } };
      shelved.set(entry.slot.index, placed);
      return placed;
    });
    if (spec.secret && readable.length > 0) {
      // The secret shelf swings open (#719), so a book on it would have to
      // ride its door; and the gold book a child pulls there is the one book
      // on that case that does something. Neither is decided for a readable
      // book, so one is never quietly put there.
      throw new Error(`Library: readable book(s) ${readable.map((placed) => `'${placed.book.id}'`).join(', ')} stand on the secret shelf ${spec.id}, which swings open`);
    }
    if (spec.secret) {
      // The secret shelf (#719) is neither instanced nor shelved here: the
      // leaf swings, so `secretShelf.ts` draws the case on its hinge with this
      // row and the gold pull book on it. Shut, it stands exactly where an
      // ordinary case would.
      if (secret) throw new Error(`Library: two secret shelves (${secret.spec.id}, ${spec.id}), where the den has one doorway`);
      secret = { spec, books };
      continue;
    }
    if (spec.kind !== 'stack') {
      const list = fixedMatrices.get(spec.kind) ?? [];
      list.push(transform);
      fixedMatrices.set(spec.kind, list);
      fixedIds.set(spec.kind, [...(fixedIds.get(spec.kind) ?? []), spec.id]);
      for (const book of books) fixedBooks.push({ ...book, matrix: new Matrix4().multiplyMatrices(transform, book.matrix) });
      // A wall case never fades: its readable books stand in the room itself.
      for (const placed of readable) {
        placed.mesh.applyMatrix4(transform);
        root.add(placed.mesh);
      }
      continue;
    }
    // A stack: its own materials, so it can fade on its own.
    const group = new Group();
    group.name = `library.stack.${spec.id}`;
    group.applyMatrix4(transform);
    const body = bakedBodyMaterial();
    const outline = bakedOutlineMaterial();
    const caseBody = addBaked(group, libraryBookcaseBaked('stack'), body, outline);
    // Solid as drawn (#891): the case, its shelves filled.
    props.drawn(`bookcase ${spec.id}`, caseBody, 'box');
    const bookMaterial = libraryBookMaterial().clone();
    const instanced = bookInstances(books, shapes, bookMaterial);
    instanced.name = `${group.name}.books`;
    group.add(instanced);
    // Its readable books ride its group and fade with it, ink outlines and all:
    // a book left solid in a stack gone glassy would float in the air.
    const fading: Material[] = [body, outline, bookMaterial];
    for (const placed of readable) {
      group.add(placed.mesh);
      placed.mesh.traverse((part) => {
        if (part instanceof Mesh) fading.push(part.material as Material);
      });
    }
    root.add(group);
    pieces.set(spec.id, group);
    stacks.push(new StackFader(spec.id, group, centre, spec.facing, size, fading));
  }
  for (const [kind, matrices] of fixedMatrices) {
    const baked = libraryBookcaseBaked(kind);
    const cases = new InstancedMesh(baked.body, bodyMaterial, matrices.length);
    cases.name = `library.cases.${kind}`;
    matrices.forEach((matrix, index) => cases.setMatrixAt(index, matrix));
    cases.instanceMatrix.needsUpdate = true;
    cases.computeBoundingSphere();
    root.add(cases);
    // Solid as drawn (#891): each case its own box, its shelves filled.
    for (const [index, id] of (fixedIds.get(kind) ?? []).entries()) props.drawnInstance(`bookcase ${id}`, cases, index, 'box');
    if (baked.outline) {
      const shells = new InstancedMesh(baked.outline, outlineMaterial, matrices.length);
      shells.name = `library.cases.${kind}.outline`;
      shells.renderOrder = -1;
      matrices.forEach((matrix, index) => shells.setMatrixAt(index, matrix));
      shells.instanceMatrix.needsUpdate = true;
      shells.computeBoundingSphere();
      root.add(shells);
    }
  }
  shapes.forEach((shape, index) => {
    const mine = fixedBooks.filter((book) => book.shape === index);
    if (mine.length === 0) return;
    const instanced = new InstancedMesh(shape.geometry, libraryBookMaterial(), mine.length);
    instanced.name = `library.books.${index}`;
    const colour = new Color();
    mine.forEach((book, i) => {
      instanced.setMatrixAt(i, book.matrix);
      instanced.setColorAt(i, colour.setHex(book.colour));
    });
    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
    instanced.computeBoundingSphere();
    root.add(instanced);
  });

  // ------------------------------------------------------------ furniture
  const pools: PoolSpot[] = [];
  const desk = LIBRARY_FURNITURE.find((piece) => piece.kind === 'desk');
  const deskSize = libraryDeskSize();
  const tables = LIBRARY_FURNITURE.filter((piece) => piece.kind === 'sideTable');
  const tableSize = librarySideTableSize();
  const lampSize = libraryReadingLampSize();
  const on = (a: LocalPoint, b: LocalPoint): boolean => Math.hypot(a.x - b.x, a.z - b.z) < 0.05;
  /** A reading lamp stands on whatever it is placed over: a side table, or the desk. */
  const standsOn = (piece: FurnitureSpec): number => {
    if (tables.some((table) => on(table.at, piece.at))) return tableSize.top;
    if (desk && Math.abs(piece.at.x - desk.at.x) <= deskSize.width / 2 && Math.abs(piece.at.z - desk.at.z) <= deskSize.depth / 2) return deskSize.top;
    return 0;
  };
  /** A model's own-frame point carried to a spot and turned with it. */
  const turned = (piece: FurnitureSpec, x: number, z: number): LocalPoint => pieceToRoom(piece, x, z);
  /** Bake a model and stand it at a spot; a lamp marked `pool` hangs its light in the middle of its glowing shade. */
  const place = (piece: FurnitureSpec, model: Object3D, y: number, lamp?: LampHandle): Mesh => {
    const group = new Group();
    group.name = `library.${piece.id}`;
    const body = addBaked(group, bakeModel(model), bodyMaterial, outlineMaterial);
    group.applyMatrix4(placement(piece.at.x, y, piece.at.z, piece.facing));
    root.add(group);
    pieces.set(piece.id, group);
    if (piece.pool && lamp) {
      const at = lamp.bulb.clone().applyMatrix4(placement(piece.at.x, y, piece.at.z, piece.facing));
      pools.push({ id: piece.id, x: at.x, y: at.y, z: at.z });
    }
    return body;
  };

  /** Everything drawn for a piece — body and glowing parts alike — not just the body mesh `place` returns. */
  const wholeAsDrawn = (piece: FurnitureSpec): Object3D => {
    const group = pieces.get(piece.id);
    if (!group) throw new Error(`Library: '${piece.id}' was not placed, so there is nothing drawn to make solid`);
    return group;
  };

  let cushion = 0;
  for (const piece of LIBRARY_FURNITURE) {
    switch (piece.kind) {
      case 'desk': {
        const drawn = place(piece, createLibraryDesk().root, 0);
        const centre = turned(piece, deskSize.centreX, deskSize.centreZ);
        props.box('the desk', { x: centre.x, z: centre.z, facing: piece.facing, halfLength: deskSize.width / 2, halfDepth: deskSize.depth / 2 }, deskSize.top);
        props.drawn('the desk', drawn, 'box');
        break;
      }
      case 'armchair':
      case 'storyChair': {
        const cloth = CHAIR_CLOTH[piece.id] ?? PALETTE.markerPink;
        const drawn = place(piece, createLibraryArmchair(cloth).root, 0);
        // Solid as drawn (#891): the chair's own surfaces, the seat she sits
        // and stands on between its arms and back.
        props.drawn(piece.id, drawn, 'mesh');
        // Its seat to the cushion, and its arms and back each to its own top,
        // tiling the chair's drawn plan (`libraryArmchairParts`): she sits and
        // stands on the seat; the rolled arms and the back's roll measure too
        // narrow a crown for her feet, so the width rule has her bump them.
        for (const part of libraryArmchairParts()) {
          const centre = turned(piece, part.centreX, part.centreZ);
          props.box(piece.id, { x: centre.x, z: centre.z, facing: piece.facing, halfLength: part.halfX, halfDepth: part.halfZ }, part.top, part.topHalf);
        }
        break;
      }
      case 'floorLamp': {
        const lamp = createLibraryFloorLamp();
        place(piece, lamp.root, 0, lamp);
        const size = libraryFloorLampSize();
        props.disc(piece.id, piece.at.x, piece.at.z, size.radius, size.height, size.topHalf);
        // The whole lamp as drawn — its shade is a glowing mesh the bake keeps apart from the
        // body (`bakeModel`), so the body alone is a stem and a foot with the shade walk-through.
        props.drawn(piece.id, wholeAsDrawn(piece), 'hull');
        break;
      }
      case 'readingLamp': {
        const lamp = createLibraryReadingLamp();
        const base = standsOn(piece);
        place(piece, lamp.root, base, lamp);
        // The whole lamp as drawn, shade included (see the floor lamp): measured on the built park, the
        // body alone is 0.10 m round at the height the drawn shade is 0.28 m round.
        props.drawn(piece.id, wholeAsDrawn(piece), 'hull');
        // Solid like everything drawn: a jump onto the desk, or over a side
        // table, meets the lamp on it. Its crown is its finial's point, so
        // nothing lands on it (its measured top width, `topHalf`).
        props.disc(piece.id, piece.at.x, piece.at.z, lampSize.radius, base + lampSize.height, lampSize.topHalf);
        break;
      }
      case 'sideTable': {
        props.drawn(piece.id, place(piece, createLibrarySideTable().root, 0), 'hull');
        // The table's own top; a lamp on it is its own solid
        // (`readingLamp`, above), so the tabletop round the lamp's foot is
        // somewhere to land and the lamp is something to bump.
        props.disc(piece.id, piece.at.x, piece.at.z, tableSize.radius, tableSize.top);
        break;
      }
      case 'rug': {
        place(piece, createLibraryRug(RUG_WIDTH, RUG_DEPTH).root, 0);
        break;
      }
      case 'doormat': {
        // As wide as the doorway less a hand's breadth each side, and deep
        // enough to read from across the room.
        place(piece, createLibraryRug(LIBRARY_DOOR_HALF * 2 - 0.4, DOORMAT_DEPTH, 'doormat').root, 0);
        break;
      }
      case 'cushion': {
        props.drawn(piece.id, place(piece, createLibraryCushion(CUSHION_CLOTH[cushion % CUSHION_CLOTH.length]!).root, 0), 'hull');
        cushion += 1;
        const size = libraryCushionSize();
        // Solid, like everything she can see: a cushion is a low soft lump to
        // hop onto, not a floor with no body.
        props.disc(piece.id, piece.at.x, piece.at.z, size.radius, size.top);
        break;
      }
      case 'sconce': {
        const sconce = createLibrarySconce();
        place(piece, sconce.root, LIBRARY_SCONCE_HEIGHT, sconce);
        break;
      }
    }
  }
  const shelfBooks = SHELF_BOOKS.map((entry) => {
    const placed = shelved.get(entry.slot.index);
    if (!placed) throw new Error(`Library: readable book '${entry.book.id}' names case '${entry.slot.bookcase}', which the room does not build`);
    return placed;
  });
  if (!secret) throw new Error('Library: no bookcase is the secret one, so there is no leaf to hinge onto the den (layout.ts marks exactly one)');
  return { stacks, pools, bookCount, pieces, shelfBooks, secret };
}

