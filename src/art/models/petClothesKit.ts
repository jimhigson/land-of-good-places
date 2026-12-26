import { modelBytes } from '../../core/modelFile';
import { BackSide, BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, Vector3, type Object3D } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import petClothesUrl from '../assets/petClothes.glb?url';
import { expandQuantizedPart, readGlbParts, type GlbPart } from '../style/glb';
import { inkTint, markShared, outlineGeometry, solid, toonMaterial } from '../style/materials';
import { mirrorX, petEmpty } from './petAsset';
import { PET_GARMENTS, SHAPE_SLOTS, registerGarmentMesh, type PetBodyShape, type PetFit, type PetGarment } from './petClothes';
import { notToon } from '../style/notToon';

/**
 * **The pets' clothes, as modelled** — the Artist's `art/blend/pet_clothes_build.py`,
 * packed by `pnpm run blend:pet-clothes`. A lazy chunk of its own
 * (`petClothes.ts`' {@link PET_CLOTHES}): importing it reads the file and
 * registers every garment it has with `registerGarmentMesh`, and from then on
 * a pet that puts one on wears this rather than the stand-in.
 *
 * ## What is in the file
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
 * Every normal is derived here: the file ships none (`pet_clothes_export.py`).
 */

/** Which of the Artist's body plans a pet's body is, where the file has its own garments. */
const PLAN: Readonly<Partial<Record<PetBodyShape, 'critter' | 'puff' | 'ripika'>>> = {
  critter: 'critter',
  puff: 'puff',
  ripika: 'ripika',
};

/**
 * Ink outline widths, in each garment's own units (ART_DIRECTION §2): a body
 * plan's metres, as its pet's own lines are (`pets.ts`' `CRITTER_OUTLINE`,
 * `ripika.ts`' `INK`), or a unit head's for a hat.
 */
const INK = { critter: 0.009, puff: 0.009, ripika: 0.011, hat: 0.03 } as const;

const parts: ReadonlyMap<string, GlbPart> = new Map(
  [...readGlbParts(modelBytes(petClothesUrl))].map(([name, part]) => {
    const expanded = expandQuantizedPart(part);
    expanded.geometry.computeVertexNormals();
    markShared(expanded.geometry);
    return [name, expanded];
  }),
);

function part(name: string): GlbPart {
  const found = parts.get(name);
  if (!found) {
    throw new Error(`petClothesKit: petClothes.glb has no node '${name}'. Re-run \`pnpm run blend:pet-clothes\`, or a style was renamed in one place only.`);
  }
  return found;
}

const mirrors = new Map<string, BufferGeometry>();
const hulls = new Map<string, BufferGeometry>();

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

/**
 * The ink hull of one part, welded so the line does not split where the cloth
 * folds over its hem, pushed out by `thickness`; shared, made once.
 */
function hullOf(name: string, left: boolean, thickness: number): BufferGeometry {
  const key = `${name}|${left ? 'L' : 'R'}`;
  let hull = hulls.get(key);
  if (!hull) {
    const source = new BufferGeometry();
    const geometry = geometryOf(name, left);
    source.setAttribute('position', geometry.getAttribute('position') as BufferAttribute);
    const index = geometry.getIndex();
    if (index) source.setIndex(index);
    const welded = mergeVertices(source, 1e-5);
    welded.computeVertexNormals();
    hull = markShared(outlineGeometry(welded, thickness));
    welded.dispose();
    hulls.set(key, hull);
  }
  return hull;
}

/** One painted, outlined part of a garment. */
function piece(name: string, colour: number, left: boolean, ink: number): Mesh {
  const material = toonMaterial(colour);
  const mesh = solid(new Mesh(geometryOf(name, left), material));
  mesh.name = `petGarment.${name}`;
  const outline = new Mesh(hullOf(name, left, ink), inkMaterial(colour));
  outline.castShadow = false;
  outline.receiveShadow = false;
  outline.renderOrder = -1;
  mesh.add(outline);
  return mesh;
}

const inks = new Map<number, MeshBasicMaterial>();

/**
 * The back-faced ink a garment's outline is drawn in — `addOutline`'s: a basic
 * material in a darker shade of the cloth's own colour. Shared per colour.
 */
function inkMaterial(colour: number): MeshBasicMaterial {
  let material = inks.get(colour);
  if (!material) {
    material = markShared(notToon('ink', new MeshBasicMaterial({ color: inkTint(colour), side: BackSide })));
    inks.set(colour, material);
  }
  return material;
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
function dressed(garment: PetGarment, key: string, scale: number, left: boolean, ink: number): Object3D {
  const outer = new Group();
  const inner = new Group();
  inner.scale.setScalar(scale);
  inner.add(piece(`${key}.main`, garment.colour, left, ink), piece(`${key}.trim`, garment.trim, left, ink));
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
        `${plan}.attach.${slot} is at (${empty.toArray().map((n) => n.toFixed(3)).join(', ')}). Re-run \`pnpm run blend:pet-clothes\`.`,
    );
  }
}

/** Every garment the file has, registered for every body plan that suits it. */
export function registerPetClothes(): void {
  for (const garment of PET_GARMENTS) {
    for (const shape of Object.keys(SHAPE_SLOTS) as PetBodyShape[]) {
      if (!SHAPE_SLOTS[shape].includes(garment.slot)) continue;
      if (garment.slot === 'hat') {
        const key = garment.style;
        part(`${key}.main`);
        registerGarmentMesh(garment.id, shape, (fit) => dressed(garment, key, fit.headWidth, false, INK.hat));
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
        return dressed(garment, key, partScale(local), garment.slot === 'shoes' && side < 0, INK[plan]);
      });
    }
  }
}

registerPetClothes();
