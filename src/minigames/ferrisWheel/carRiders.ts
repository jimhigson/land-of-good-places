import { Group, Mesh, Vector3, type BufferGeometry, type Material, type MeshToonMaterial, type Object3D } from 'three';
import { PALETTE } from '../../core/palette';
import { LOD_LOW_TOLERANCE_M, lowDetailGeometry } from '../../core/instancedLod';
import { levelShape, levelsOf } from '../../core/detail';
import { ART } from '../../art/style/artPalette';
import { markShared } from '../../art/style/materials';
import type { HairStyle } from '../../art/models/hair';
import { createKid } from '../../art/models/kid';
import { dressForSeason } from '../../art/models/petClothes';
import { createPet, type PetKind } from '../../art/models/pets';
import { PET_CHAIR_SEAT_Y, PET_CHAIR_X, PET_CHAIR_Z, PLAYER_SEAT_Y, PLAYER_SEAT_Z, type CarKind } from './carPlan';
import { joined, painted } from './paintedShape';

/**
 * **Who is in the wheel's other cars**: a child in the high seat, another for
 * each kind of car, and in the ride her pet on the low one.
 *
 * The real models, sat down once and joined: a child is one mesh and its face,
 * where a live one is seventeen draws. The shapes are the cheaper ones the
 * crowd is drawn from (`core/instancedLod.ts`).
 */
export interface Rider {
  readonly body: BufferGeometry;
  readonly faces: readonly { readonly shape: BufferGeometry; readonly material: MeshToonMaterial }[];
  /** Where it sits, car metres. */
  readonly seat: Vector3;
}

const LOOKS: Readonly<Record<CarKind, { readonly hair: number; readonly outfit: number; readonly style: HairStyle; readonly pet: PetKind }>> = {
  rocket: { hair: ART.kidHair, outfit: PALETTE.markerSky, style: 'bunches', pet: 'bunny' },
  saucer: { hair: PALETTE.bark, outfit: PALETTE.markerLemon, style: 'bob', pet: 'kitten' },
  planet: { hair: PALETTE.barkDark, outfit: PALETTE.markerMint, style: 'bowl', pet: 'kitten' },
  moon: { hair: ART.kidHairBlonde, outfit: PALETTE.markerPink, style: 'short', pet: 'bunny' },
};

/** How near the drawn surface keeps to the model's, metres: across the wheel in the ride, and from the grass. */
const NEAR = LOD_LOW_TOLERANCE_M * 2.5;
const FROM_THE_GRASS = 0.1;
/** What is under or behind the rest of a child in a car seen from the grass. */
const NOT_FROM_THE_GRASS = /^(collar|hem|ear-)/;

/** Sat down: legs forward, arms resting. */
function sit(limbs: { leftLeg: Object3D; rightLeg: Object3D; leftArm: Object3D; rightArm: Object3D } | null): void {
  if (!limbs) return;
  limbs.leftLeg.rotation.x = -1.25;
  limbs.rightLeg.rotation.x = -1.15;
  limbs.leftArm.rotation.x = 0.2;
  limbs.rightArm.rotation.x = 0.2;
}

/** The whole of `model` as one painted shape, and its painted faces each as they are. */
function sculpted(model: Object3D, seat: Vector3, tolerance: number): Rider {
  const holder = new Group();
  holder.add(model);
  // Her car's front is `-Z`; every model faces `+Z`.
  holder.rotation.y = Math.PI;
  holder.updateMatrixWorld(true);
  const parts: BufferGeometry[] = [];
  const faces: { shape: BufferGeometry; material: MeshToonMaterial }[] = [];
  const visit = (node: Object3D): void => {
    if (!node.visible) return;
    if (node instanceof Mesh && !(tolerance > NEAR && NOT_FROM_THE_GRASS.test(node.name))) {
      const shape = node.geometry as BufferGeometry;
      const material = node.material as Material & MeshToonMaterial;
      if (material.gradientMap && material.map) {
        faces.push({ shape: markShared(lowDetailGeometry(shape, tolerance / 2).clone().applyMatrix4(node.matrixWorld)), material: markShared(material) });
      } else if (material.gradientMap) {
        const levels = levelsOf(shape);
        const cheaper = lowDetailGeometry(levels ? levelShape(shape, 1) : shape, tolerance, false).clone();
        parts.push(painted(cheaper, material.color.getHex(), node.matrixWorld));
      }
    }
    for (const child of node.children) visit(child);
  };
  visit(holder);
  return { body: markShared(joined(parts)), faces, seat };
}

const children = new Map<string, Rider>();
const pets = new Map<PetKind, Rider>();

/** The child in a car of this kind. Built once and kept, for the wheel in the park and the one she rides. */
export function childIn(kind: CarKind, seenFrom: 'the grass' | 'a car'): Rider {
  const key = `${kind}:${seenFrom}`;
  let child = children.get(key);
  if (!child) {
    const { hair, outfit, style } = LOOKS[kind];
    const model = createKid({ hair, outfit, hairStyle: style, backpack: false, facePatch: true });
    sit(model.limbs);
    child = sculpted(model.root, new Vector3(0, PLAYER_SEAT_Y - 0.26, PLAYER_SEAT_Z - 0.04), seenFrom === 'a car' ? NEAR : FROM_THE_GRASS);
    children.set(key, child);
  }
  return child;
}

/** The pet in front of that child. */
export function petIn(kind: CarKind): { readonly kind: PetKind; readonly rider: Rider } {
  const wanted = LOOKS[kind].pet;
  let pet = pets.get(wanted);
  if (!pet) {
    const model = createPet(wanted);
    dressForSeason(`pet.${wanted}`, model);
    sit(model.limbs);
    pet = sculpted(model.root, new Vector3(PET_CHAIR_X, PET_CHAIR_SEAT_Y, PET_CHAIR_Z), NEAR);
    pets.set(wanted, pet);
  }
  return { kind: wanted, rider: pet };
}
