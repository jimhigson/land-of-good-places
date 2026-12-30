import { modelBytes } from '../../core/modelFile';
import { BufferGeometry, DoubleSide, Group, Mesh, Vector3, type Object3D } from 'three';
import petClothesUrl from '../assets/petClothes.glb?url';
import petHatsUrl from '../assets/petHats.glb?url';
import { expandQuantizedPart, readGlbParts, type GlbPart } from '../style/glb';
import { markShared, solid, toonMaterial } from '../style/materials';
import { mirrorX, petEmpty } from './petAsset';
import { PET_GARMENTS, SHAPE_SLOTS, registerGarmentMesh, type PetBodyShape, type PetFit, type PetGarment } from './petClothes';

/**
 * **The pets' clothes, as modelled** — the hats in Sculta
 * (`art/sculta/pet_hats.sculta`, `pnpm run sculpt:pet-hats`), and the coats,
 * dresses and shoes in `petClothes.glb`, which `scripts/lighten-pet-clothes.mts`
 * took the linings out of. A lazy chunk of its own
 * (`petClothes.ts`' {@link PET_CLOTHES}): importing it reads both files and
 * registers every garment they have with `registerGarmentMesh`, and from then on
 * a pet that chose one is drawn in it.
 *
 * ## What is in the files
 *
 * Each garment is two nodes, `<style>….main` and `<style>….trim`, painted here
 * from `PET_GARMENTS`' `colour` and `trim` — the wardrobe owns the colours, the
 * file owns the shapes, and a garment's `style` is the name both use.
 *
 * - **Hats** (`bobbleHat.main`, …) are for a head **one unit wide**, their
 *   origin the band. One hat fits every pet that suits one: it is scaled by
 *   the head it goes on (`PetFit.headWidth`).
 * - **Body garments** (`raincoat.critter.main`, `wellies.puff.trim`, …) are in
 *   the body plan's own metres before the sizer — the units the pets' file is
 *   in — about the plan's attach point, which the node carries as its
 *   translation. A coat is scaled by the frame of the part it hangs on (the
 *   pet's sizer), which is how **one coat fits the bunny, the kitten and the
 *   mouse** though each is sized differently. Shoes are the right foot's; the
 *   left is the mirror image.
 *
 * The coats', dresses' and shoes' normals are derived here: their file ships
 * none. The hats come with their own.
 */

/** Which of the Artist's body plans a pet's body is, where the file has its own garments. */
const PLAN: Readonly<Partial<Record<PetBodyShape, 'critter' | 'puff' | 'ripika'>>> = {
  critter: 'critter',
  puff: 'puff',
  ripika: 'ripika',
};

const parts: ReadonlyMap<string, GlbPart> = new Map<string, GlbPart>([
  ...[...readGlbParts(modelBytes(petClothesUrl))].map(([name, part]): [string, GlbPart] => {
    const expanded = expandQuantizedPart(part);
    expanded.geometry.computeVertexNormals();
    markShared(expanded.geometry);
    return [name, expanded];
  }),
  // Sculta names a part `topHat_main`.
  ...[...readGlbParts(modelBytes(petHatsUrl))].map(([name, part]): [string, GlbPart] => {
    markShared(part.geometry);
    return [name.replace('_', '.'), part];
  }),
]);

function part(name: string): GlbPart {
  const found = parts.get(name);
  if (!found) {
    throw new Error(`petClothesKit: there is no '${name}' in petClothes.glb or petHats.glb: a style was renamed in one place only.`);
  }
  return found;
}

const mirrors = new Map<string, BufferGeometry>();

/** A part's geometry, or its mirror image for the left of a pair; shared, made once. */
function geometryOf(name: string, left: boolean): BufferGeometry {
  if (!left) return part(name).geometry;
  let geometry = mirrors.get(name);
  if (!geometry) {
    geometry = mirrorX(part(name).geometry);
    geometry.computeVertexNormals();
    mirrors.set(name, geometry);
  }
  return geometry;
}

/** One painted part of a garment. */
function piece(name: string, colour: number, left: boolean): Mesh {
  // A coat or a shoe is one layer of cloth, seen from inside down its neck; a hat is closed.
  const material = toonMaterial(colour, name.includes('Hat.') ? {} : { side: DoubleSide });
  const mesh = solid(new Mesh(geometryOf(name, left), material));
  mesh.name = `petGarment.${name}`;
  return mesh;
}

const _scale = new Vector3();

/**
 * How many pet metres one of the plan's own is, on the part `local` hangs a
 * garment from: the inverse of the attach frame's scale, which is that part's
 * own scale in the pet — the sizer, for every pet built in its plan's metres.
 */
function partScale(local: PetFit['torso']['local']): number {
  _scale.setFromMatrixScale(local);
  return 1 / _scale.x;
}

/** The wrapper `wearOutfit` places at an attach point, and the garment in it, scaled. */
function dressed(garment: PetGarment, key: string, scale: number, left: boolean): Object3D {
  const outer = new Group();
  const inner = new Group();
  inner.scale.setScalar(scale);
  inner.add(piece(`${key}.main`, garment.colour, left), piece(`${key}.trim`, garment.trim, left));
  outer.add(inner);
  return outer;
}

/**
 * The body garment's node translation is the attach point it was built about;
 * the pets' file has the same point as an empty. One owner
 * (`pets_constants.py`), two files — so a rebuild of one without the other is
 * caught here, by name, rather than by a coat floating off a kitten.
 */
function assertAttached(key: string, plan: string, slot: string): void {
  const at = part(`${key}.main`).position;
  const empty = petEmpty(`${plan}.attach.${slot}`).position;
  if (at.distanceTo(empty) > 1e-4) {
    throw new Error(
      `petClothesKit: ${key} was built about (${at.toArray().map((n) => n.toFixed(3)).join(', ')}) but pets.glb's ` +
        `${plan}.attach.${slot} is at (${empty.toArray().map((n) => n.toFixed(3)).join(', ')}).`,
    );
  }
}

/** Keeb-Kerb's crown, as a share of his whole width, and how far down it a hat's band comes, in the same. */
const KEEB_KERB_CROWN = 0.68;
const KEEB_KERB_HAT_DROP = 0.1;

/** Every garment the file has, registered for every body plan that suits it. */
export function registerPetClothes(): void {
  for (const garment of PET_GARMENTS) {
    for (const shape of Object.keys(SHAPE_SLOTS) as PetBodyShape[]) {
      if (!SHAPE_SLOTS[shape].includes(garment.slot)) continue;
      if (garment.slot === 'hat') {
        const key = garment.style;
        part(`${key}.main`);
        registerGarmentMesh(garment.id, shape, (fit) => {
          if (shape !== 'keebKerb') return dressed(garment, key, fit.headWidth, false);
          // He is one body, ears, arms and all: his crown is a good deal narrower than he is, and rounder.
          const hat = dressed(garment, key, fit.headWidth * KEEB_KERB_CROWN, false);
          for (const inner of hat.children) inner.position.y = -KEEB_KERB_HAT_DROP * fit.headWidth;
          return hat;
        });
        continue;
      }
      const plan = PLAN[shape];
      if (!plan) continue;
      const key = `${garment.style}.${plan}`;
      if (!parts.has(`${key}.main`)) continue;
      const slot = garment.slot === 'shoes' ? 'foot.R' : 'torso';
      assertAttached(key, plan, slot);
      registerGarmentMesh(garment.id, shape, (fit, side) => {
        const local = garment.slot === 'shoes' ? fit.feet[side < 0 ? 0 : 1].local : fit.torso.local;
        return dressed(garment, key, partScale(local), garment.slot === 'shoes' && side < 0);
      });
    }
  }
}

registerPetClothes();
