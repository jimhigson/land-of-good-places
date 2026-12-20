import { BufferGeometry, Mesh, type Material } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { PETS_GLB_BASE64 } from '../assets/petsGlb';
import { base64ToArrayBuffer, expandQuantizedPart, readGlbParts, type GlbPart } from '../style/glb';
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
const parts: Map<string, GlbPart> = new Map(
  [...readGlbParts(base64ToArrayBuffer(PETS_GLB_BASE64))].map(([name, part]) => [name, expandQuantizedPart(part)]),
);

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
