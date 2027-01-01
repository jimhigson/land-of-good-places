import { modelBytes } from '../../core/modelFile';
import { farLevels } from '../../core/detail';
import { BufferAttribute, BufferGeometry, Mesh, Object3D, type Material } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import petsUrl from '../assets/pets.glb?url';
import { expandQuantizedPart, readGlbEmpties, readGlbNodeExtras, readGlbParts, type GlbEmpty, type GlbPart } from '../style/glb';
import { combedLike, type Lie } from '../style/coatShape';
import { markShared } from '../style/materials';

/**
 * **The pets' authored meshes**, read once at module load — the 3D Artist's
 * `art/blend/pets_build.py`, packed by `pnpm run blend:pets`.
 *
 * Read synchronously with the park's own glTF reader, as the kid's body is
 * (`kidAsset.ts`), because `createPet()` is synchronous and has a dozen
 * callers — the creator rebuilds one on every tap, the parade, the shop pen,
 * the hotel's beds and statues, the library's pictures, Node checks — and none
 * of them should learn to wait for a pet.
 *
 * The file carries **shape only**: one node per distinctly-coloured part,
 * no material, no colour, quantized because it ships in the boot set
 * (`glb_quantize.py`; expanded back to floats here, once). `pets.ts` paints them. Every geometry is shared by
 * every pet of its kind and marked so (`markShared`), so `disposeTree` on a
 * pet leaves it alone; the outline hulls `addOutline` makes are each pet's own.
 *
 * Head parts are **hinged** at the head pivot: their vertices are written
 * about it and their node's translation *is* it, so a caller puts them in a
 * creature's `head` group at the origin and takes the group's position from
 * {@link petPart}`(…).position` — the pivot is read off the file, never typed.
 */
const file = modelBytes(petsUrl);
const parts: Map<string, GlbPart> = new Map([...readGlbParts(file)].map(([name, part]) => [name, withLevels(withNormals(expandQuantizedPart(part)))]));
const empties: Map<string, GlbEmpty> = readGlbEmpties(file);

/** Each part carries cheaper drawings of itself for when the pet is far off. */
function withLevels(part: GlbPart): GlbPart {
  return { ...part, geometry: farLevels(part.geometry) };
}

/**
 * A part shipped without normals gets them here. The Artist leaves them out
 * wherever this sum is near enough what they would have shipped
 * (`pets_build.py`'s `DERIVED_NORMALS`, with the measurements) — four bytes a
 * vertex off the boot set.
 */
function withNormals(part: GlbPart): GlbPart {
  if (!part.geometry.getAttribute('normal')) part.geometry.computeVertexNormals();
  return part;
}

for (const part of parts.values()) markShared(part.geometry);

/** One authored part, by node name. Throws rather than returning a hole. */
export function petPart(name: string): GlbPart {
  const part = parts.get(name);
  if (!part) {
    throw new Error(
      `petAsset: pets.glb has no part named '${name}'. Either the pets' build grew a ` +
        'node and `pnpm run blend:pets` has not been re-run, or a name changed in one place only.',
    );
  }
  return part;
}

/**
 * One named empty — a place in the pet's own space, not a shape: the puff's
 * ball (`puff-ball`: its centre and the scale that makes the critter's head
 * its ball) and the wardrobe's attach points (`<plan>.attach.<slot>`).
 */
export function petEmpty(name: string): GlbEmpty {
  const empty = empties.get(name);
  if (!empty) {
    throw new Error(`petAsset: pets.glb has no empty named '${name}'. Re-run \`pnpm run blend:pets\`, or the name changed in one place only.`);
  }
  return empty;
}

/**
 * **The face window `critter-head`'s UVs are** — how far round and down the
 * skull the face canvas reaches, and how far below the equator it is centred,
 * in radians — read from the file (`pets_build.py` writes it as the node's
 * `extras`). For the checks that ask where a painted feature lands on the
 * head; the game itself needs only the UVs.
 */
export function critterFaceWindow(): { spreadX: number; spreadY: number; tilt: number } {
  const window = readGlbNodeExtras(file, 'critter-head')['faceWindow'];
  if (!Array.isArray(window) || window.length !== 3 || !window.every((n) => typeof n === 'number')) {
    throw new Error(`petAsset: critter-head carries no faceWindow [spreadX, spreadY, tilt] (got ${JSON.stringify(window)}). Re-run \`pnpm run blend:pets\`.`);
  }
  const [spreadX, spreadY, tilt] = window as [number, number, number];
  return { spreadX, spreadY, tilt };
}

/** Every empty the file holds, by name. */
export function petEmptyNames(): readonly string[] {
  return [...empties.keys()];
}

/** Every part the file holds — for checks, not for the game. */
export function petPartNames(): readonly string[] {
  return [...parts.keys()];
}

/** The authored geometry for one part. Shared: never mutate it. */
export function petGeometry(name: string): BufferGeometry {
  return petPart(name).geometry;
}

/**
 * A mesh of one authored part **at its own origin** — for a body part that is
 * its whole placement, and for a head part its place in the `head` group.
 * Casts and catches shadows, like every solid toy (`solid()`).
 */
export function petMesh(name: string, material: Material): Mesh {
  const mesh = new Mesh(petGeometry(name), material);
  mesh.name = `pet.${name}`;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

const coats = new Map<string, BufferGeometry>();
/** Gives `mesh`, one of the meshes here, hair that `lies` so. Each shape once for each `key`: one kind of pet's. */
export function wearCoat<T extends Mesh>(mesh: T, key: string, lie: Lie): T {
  const id = `${key}:${mesh.name}`;
  let coat = coats.get(id);
  if (!coat) coats.set(id, (coat = markShared(combedLike(mesh.geometry, lie))));
  mesh.geometry = coat;
  return mesh;
}

const mirrors = new Map<string, BufferGeometry>();

/**
 * **One geometry's mirror image in x**, wound so it still faces out: the
 * Artist models one side of a pair (RiPika's right arm and right leg) and
 * the other is this. Made once, shared like the original.
 */
export function mirrorX(source: BufferGeometry): BufferGeometry {
  const geometry = new BufferGeometry();
  for (const name of ['position', 'normal'] as const) {
    const attribute = source.getAttribute(name);
    if (!attribute) continue;
    const array = Float32Array.from(attribute.array as ArrayLike<number>);
    for (let i = 0; i < array.length; i += 3) array[i] = -array[i]!;
    geometry.setAttribute(name, new BufferAttribute(array, 3));
  }
  const index = source.getIndex();
  if (index) {
    const flipped = Uint32Array.from(index.array as ArrayLike<number>);
    for (let i = 0; i < flipped.length; i += 3) [flipped[i + 1], flipped[i + 2]] = [flipped[i + 2]!, flipped[i + 1]!];
    geometry.setIndex(new BufferAttribute(flipped, 1));
  }
  geometry.computeBoundingSphere();
  return markShared(geometry);
}

function mirrored(key: string, make: () => BufferGeometry): BufferGeometry {
  let geometry = mirrors.get(key);
  if (!geometry) {
    geometry = mirrorX(make());
    mirrors.set(key, geometry);
  }
  return geometry;
}

/** {@link petMesh} of a part's mirror image in x — the other side of a pair. */
export function petMirroredMesh(name: string, material: Material): Mesh {
  const mesh = new Mesh(
    mirrored(name, () => petGeometry(name)),
    material,
  );
  mesh.name = `pet.${name}.mirrored`;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** {@link petOutlineGeometry} of several parts' mirror image in x. */
export function petMirroredOutlineGeometry(...names: string[]): BufferGeometry {
  return mirrored(`hull:${names.join('+')}`, () => petOutlineGeometry(...names));
}

/**
 * **Where the wardrobe hangs clothes** (`petClothes.ts`' `measurePetFit`): an
 * empty named `attach.<slot>` for each of a body plan's points in the
 * Artist's file (`<plan>.attach.<slot>`, `pets_constants.py`). The hat's goes
 * on the head, so it nods with her; a foot's on its leg where the walk swings
 * legs (RiPika's), so a shoe steps with it; the rest on the body. Empties have
 * no geometry, so they change no measured size.
 */
export function addPetAttachPoints(
  plan: 'critter' | 'puff' | 'ripika',
  body: Object3D,
  head: Object3D,
  legs?: { readonly left: Object3D; readonly right: Object3D },
): void {
  const prefix = `${plan}.attach.`;
  for (const name of petEmptyNames()) {
    if (!name.startsWith(prefix)) continue;
    const slot = name.slice(prefix.length);
    const marker = new Object3D();
    marker.name = `attach.${slot}`;
    marker.position.copy(petEmpty(name).position);
    const leg = slot === 'foot.L' ? legs?.left : slot === 'foot.R' ? legs?.right : undefined;
    const parent = slot === 'hat' ? head : (leg ?? body);
    // Each parent here hangs straight off `body`, unturned: its position is
    // its whole offset.
    if (parent !== body) marker.position.sub(parent.position);
    parent.add(marker);
  }
}

const hulls = new Map<string, BufferGeometry>();

/**
 * **The ink outline's source for several parts as one surface**: the parts
 * merged, welded on position alone and given smooth normals, made once and
 * shared by every pet of the kind (`addOutlineOf`).
 *
 * Two jobs. A surface the file cuts into pieces edge to edge — the critter's
 * fur and belly, an ear and its pink — must be outlined as the whole, or each
 * piece's hull stands proud along the cut and is drawn as a ragged line
 * across her. And a thin part with a hard rim (an ear) needs welded normals,
 * or its hull, pushed out along split ones, pokes through its own front as
 * hairlines. Welding here rather than per pet (`addSmoothOutline`) keeps one
 * copy for the whole park.
 */
export function petOutlineGeometry(...names: string[]): BufferGeometry {
  const key = names.join('+');
  let hull = hulls.get(key);
  if (!hull) {
    const sources = names.map((name) => {
      const source = new BufferGeometry();
      source.setAttribute('position', petGeometry(name).getAttribute('position'));
      const index = petGeometry(name).getIndex();
      if (index) source.setIndex(index);
      return source;
    });
    const merged = mergeGeometries(sources);
    if (!merged) throw new Error(`petAsset: ${key} could not be merged.`);
    hull = mergeVertices(merged);
    hull.computeVertexNormals();
    markShared(hull);
    hulls.set(key, hull);
  }
  return hull;
}
