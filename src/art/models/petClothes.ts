import { BackSide, Box3, type BufferGeometry, Group, type Material, Matrix4, Mesh, type Object3D, Vector3 } from 'three';
import { PALETTE } from '../../core/palette';
import { isChristmas } from '../../core/season';
import { ART } from '../style/artPalette';
import type { PetGarmentSlot, PetOutfit } from '../../state/types';
import { disposeTree } from '../style/materials';
import { hasWalk, type AssetHandle, type CreatureHandle } from '../style/asset';
import { chunkPart } from '../../world/lazyChunks';
import type * as PetClothesKitModule from './petClothesKit';
import { createPet } from './pets';
import { createSantaHat } from './santaHat';

/**
 * **The pets' clothes** — Jim, 20 Dec 2026: *"have a smaller [wardrobe] for
 * the pets. The pets choose their own clothes themselves. They don't start with
 * clothes but they can choose jackets and hats in their wardrobe. And where
 * suitable, shoes. They can also choose dresses."*
 *
 * This file owns three answers, and everything else asks:
 *
 * 1. **What suits which body** ({@link PetBodyShape}, {@link SHAPE_SLOTS}) —
 *    "where suitable" is a fact about the animal: a snake has nothing to put a
 *    shoe on, and a ball has no waist for a dress.
 * 2. **Where on a pet each garment goes** ({@link PetFit}) — the attach points.
 * 3. **What garments there are** ({@link PET_GARMENTS}), and where their
 *    meshes are handed in ({@link registerGarmentMesh}).
 *
 * ## The contract with the Artist (branch `art/pet-meshes`)
 *
 * **Attach points.** An authored pet may carry named empties, and where it
 * does they win over anything measured here:
 *
 * | name            | under             | at                                   |
 * |-----------------|-------------------|--------------------------------------|
 * | `attach.hat`    | the head          | the crown, where a hat's band sits   |
 * | `attach.torso`  | the body          | under the chin, the jacket's collar  |
 * | `attach.foot.L` | the left leg/body | the left sole, on the floor          |
 * | `attach.foot.R` | the right leg/body| the right sole, on the floor         |
 *
 * +Y up off the body, +Z the way the pet faces. A pet without them — every
 * pet today, built from primitives — is measured ({@link measurePetFit}).
 *
 * **Garments.** {@link registerGarmentMesh}`(garmentId, shape, build)`:
 * `build(fit, side)` returns the garment for that body plan and that pet, its
 * origin at the attach point, +Y up and +Z forward, in the frame of the part
 * it hangs on (the attach point's parent). `fit` is the pet it goes on, so a
 * garment authored once per plan can be scaled to each pet's sizer, or a hat
 * to the head under it; `side` is which foot a shoe is for. The Artist's
 * garments register themselves from a lazy chunk of their own
 * ({@link PET_CLOTHES}, `petClothesKit.ts`). A garment with no mesh for a body
 * is not drawn on it.
 */

/**
 * The body plans the clothes are made for — the Artist's own split (one
 * critter body for bunny, kitten and mouse; the puff; RiPika; Keeb-Kerb), plus
 * the snakes, who have no body for anything but a hat.
 */
export type PetBodyShape = 'critter' | 'ripika' | 'puff' | 'keebKerb' | 'axolotl' | 'snake';

/**
 * **What suits each body.** A hat suits everybody with a head. A jacket and a
 * dress want a waist under the head: the critters and RiPika have one; the puff
 * and Keeb-Kerb are one round body, and a snake is a coil. Shoes want bare
 * feet: the critters', RiPika's and the puff's (little blobs under the ball,
 * which is exactly where a shoe goes). Not the snakes, who have none, and not
 * Keeb-Kerb, who is never out of the mint boots with the cream cuffs that are
 * part of who Keeb-Kerb is (`art/blend/keeb_kerb_constants.py`).
 */
export const SHAPE_SLOTS: Readonly<Record<PetBodyShape, readonly PetGarmentSlot[]>> = {
  critter: ['hat', 'jacket', 'dress', 'shoes'],
  ripika: ['hat', 'jacket', 'dress', 'shoes'],
  puff: ['hat', 'shoes'],
  keebKerb: ['hat'],
  // Its body is a tube with a tail, low to the ground, and its feet are its toes.
  axolotl: ['hat'],
  snake: ['hat'],
};

/**
 * Which body plan a catalogue pet has, from its id's last part (`pet.bunny`,
 * `egg.prize.snakeCorn`), or `null` for anything that is not a pet this file
 * dresses. Read off the id rather than a list of ids, so a new snake colourway
 * or a hatched mouse is dressed with nothing added here.
 */
export function petBodyShape(itemId: string): PetBodyShape | null {
  const species = itemId.slice(itemId.lastIndexOf('.') + 1);
  if (species === 'bunny' || species === 'kitten' || species === 'mouse') return 'critter';
  if (species === 'ripika' || species === 'ripikaWild') return 'ripika';
  if (species === 'puff') return 'puff';
  if (species === 'keebKerb') return 'keebKerb';
  if (species === 'axolotl') return 'axolotl';
  if (species.startsWith('snake')) return 'snake';
  return null;
}

/**
 * **What does not fit one pet whose body it otherwise suits**: a rabbit's ears
 * stand too close together for a top hat, which they cut through.
 */
const DOES_NOT_FIT: Readonly<Record<string, readonly string[]>> = { bunny: ['petHat.top'] };

/** May this pet wear this garment? By catalogue id, as {@link petBodyShape}. */
function fits(itemId: string, garmentId: string): boolean {
  return !DOES_NOT_FIT[itemId.slice(itemId.lastIndexOf('.') + 1)]?.includes(garmentId);
}

/**
 * What a garment *is*: the name the Artist's file gives its nodes
 * (`petClothesKit.ts`).
 */
export type GarmentStyle =
  | 'bobbleHat'
  | 'topHat'
  | 'sunHat'
  | 'partyHat'
  | 'raincoat'
  | 'puffer'
  | 'cardigan'
  | 'partyDress'
  | 'sunDress'
  | 'wellies'
  | 'trainers'
  | 'slippers';

export interface PetGarment {
  /** Stable, saved in `InventoryItem.outfit` — never rename one. */
  readonly id: string;
  readonly slot: PetGarmentSlot;
  readonly displayName: string;
  readonly colour: number;
  readonly trim: number;
  readonly style: GarmentStyle;
}

/** Everything in the pets' wardrobe. */
export const PET_GARMENTS: readonly PetGarment[] = [
  { id: 'petHat.bobble', slot: 'hat', displayName: 'Bobble Hat', colour: PALETTE.markerPink, trim: PALETTE.blossomWhite, style: 'bobbleHat' },
  { id: 'petHat.top', slot: 'hat', displayName: 'Top Hat', colour: PALETTE.markerLilac, trim: PALETTE.markerLemon, style: 'topHat' },
  { id: 'petHat.sun', slot: 'hat', displayName: 'Sun Hat', colour: PALETTE.markerLemon, trim: PALETTE.flowerRed, style: 'sunHat' },
  { id: 'petHat.party', slot: 'hat', displayName: 'Party Hat', colour: PALETTE.markerSky, trim: PALETTE.markerPink, style: 'partyHat' },
  { id: 'petJacket.rain', slot: 'jacket', displayName: 'Raincoat', colour: PALETTE.markerLemon, trim: PALETTE.markerSky, style: 'raincoat' },
  { id: 'petJacket.puffer', slot: 'jacket', displayName: 'Puffy Jacket', colour: PALETTE.markerSky, trim: PALETTE.blossomWhite, style: 'puffer' },
  { id: 'petJacket.cardigan', slot: 'jacket', displayName: 'Cardigan', colour: PALETTE.markerMint, trim: PALETTE.markerPink, style: 'cardigan' },
  { id: 'petDress.party', slot: 'dress', displayName: 'Party Dress', colour: PALETTE.markerLilac, trim: PALETTE.blossomWhite, style: 'partyDress' },
  { id: 'petDress.sun', slot: 'dress', displayName: 'Sun Dress', colour: PALETTE.markerPink, trim: PALETTE.markerLemon, style: 'sunDress' },
  { id: 'petShoes.wellies', slot: 'shoes', displayName: 'Wellies', colour: PALETTE.flowerRed, trim: PALETTE.blossomWhite, style: 'wellies' },
  { id: 'petShoes.trainers', slot: 'shoes', displayName: 'Trainers', colour: PALETTE.blossomWhite, trim: PALETTE.markerSky, style: 'trainers' },
  { id: 'petShoes.slippers', slot: 'shoes', displayName: 'Slippers', colour: PALETTE.markerPink, trim: PALETTE.blossomWhite, style: 'slippers' },
];

/**
 * **The Santa hat a pet wears in December when it has no hat of its own**
 * (Jim, 25 Dec 2026: *"be given a santa hat if loaded and they have no hat
 * already"*). It is given by {@link outfitToDraw} each time a pet is drawn and
 * never saved, so it is gone when the season is; and it is not one of
 * {@link PET_GARMENTS}, so no pet can choose it at its wardrobe and keep it.
 */
const PET_SANTA_HAT: PetGarment = {
  id: 'petHat.santa',
  slot: 'hat',
  displayName: 'Santa Hat',
  colour: ART.jumperRedDark,
  trim: ART.cream,
  style: 'bobbleHat',
};

/** How much of a pet's skull the Santa hat is sized to: it perches between the ears, as their other hats do. */
const PET_SANTA_SIZE = 0.72;

/**
 * **What a pet is drawn wearing**, given what it chose: its choice, and in
 * December a Santa hat wherever that leaves it bare-headed. Every place that
 * dresses a pet asks this.
 */
export function outfitToDraw(chosen: PetOutfit | undefined): PetOutfit | undefined {
  return isChristmas() && !chosen?.hat ? { ...chosen, hat: PET_SANTA_HAT.id } : chosen;
}

/** Whether `outfit` has anything on it that comes in the lazy chunk ({@link PET_CLOTHES}). */
export function needsPetClothes(outfit: PetOutfit): boolean {
  return Object.values(outfit).some((id) => id !== undefined && id !== PET_SANTA_HAT.id);
}

/**
 * Puts the December hat on a pet that is nobody's companion (a hotel guest, a
 * wild one, somebody else's on the wheel). Call it on the model as built.
 */
export function dressForSeason(itemId: string, handle: AssetHandle): void {
  dressAsChosen(itemId, handle, undefined);
}

/**
 * Dresses a model of one of her pets, as built and before anything poses or
 * scales it, in what that pet `chose`: for a body made for one scene, whose own
 * clearing-up takes the clothes with it.
 */
export function dressAsChosen(itemId: string, handle: AssetHandle, chosen: PetOutfit | undefined): void {
  const outfit = outfitToDraw(chosen);
  const fit = outfit ? measurePetFit(itemId, handle) : null;
  if (fit && outfit) wearOutfit(fit, outfit);
}

export function petGarment(id: string): PetGarment | null {
  if (id === PET_SANTA_HAT.id) return PET_SANTA_HAT;
  return PET_GARMENTS.find((garment) => garment.id === id) ?? null;
}

/** The garments in one slot, in wardrobe order. */
export function garmentsIn(slot: PetGarmentSlot): readonly PetGarment[] {
  return PET_GARMENTS.filter((garment) => garment.slot === slot);
}

/** How often a pet that could wear either picks a dress rather than a jacket. */
export const DRESS_CHANCE = 0.35;

/**
 * **What a pet picks for itself** at the wardrobe: a hat, shoes where its body
 * suits them, and a jacket — or now and then a dress, which takes the jacket's
 * place because both go round the same waist. Something different from what it
 * has on in every slot it can change, where there is a choice, so a pet that
 * goes back to the wardrobe comes out visibly changed.
 */
export function chooseOutfit(
  itemId: string,
  current: PetOutfit | undefined,
  random: () => number = Math.random,
): PetOutfit {
  const shape = petBodyShape(itemId);
  const suits = shape ? SHAPE_SLOTS[shape] : [];
  const outfit: PetOutfit = {};
  const pick = (slot: PetGarmentSlot): string | undefined => {
    const all = garmentsIn(slot).filter((garment) => fits(itemId, garment.id));
    const fresh = all.filter((garment) => garment.id !== current?.[slot]);
    const pool = fresh.length > 0 ? fresh : all;
    return pool[Math.floor(random() * pool.length)]?.id;
  };
  for (const slot of ['hat', 'shoes'] as const) {
    if (!suits.includes(slot)) continue;
    const id = pick(slot);
    if (id) outfit[slot] = id;
  }
  const canJacket = suits.includes('jacket');
  const canDress = suits.includes('dress');
  const dress = canDress && (!canJacket || random() < DRESS_CHANCE);
  if (dress) {
    const id = pick('dress');
    if (id) outfit.dress = id;
  } else if (canJacket) {
    const id = pick('jacket');
    if (id) outfit.jacket = id;
  }
  return outfit;
}

// ------------------------------------------------------------- attach points

/** One attach point: what it hangs off, and where on it. */
interface Attach {
  /** The group it rides with — head, body or leg — so it moves as they do. */
  readonly parent: Object3D;
  /** Its transform in `parent`'s space, built from the pet's own metres. */
  readonly local: Matrix4;
}

/**
 * **Where on one particular pet each garment goes**, measured once on the model
 * as built (unposed, at full size) and reused for every outfit it ever wears.
 */
export interface PetFit {
  readonly itemId: string;
  readonly shape: PetBodyShape;
  readonly hat: Attach;
  /** The collar: a jacket's or a dress's top. */
  readonly torso: Attach;
  readonly feet: readonly [Attach, Attach];
  /** What grows on the crown, where a hat goes: Trilla's curl, Keeb-Kerb's sprout. */
  readonly tuft: Object3D | null;
  /** The skull, across — every hat is sized from it. */
  readonly headWidth: number;
}

const _box = new Box3();
const _meshBox = new Box3();
const _point = new Vector3();

/** Outline hulls are drawn on the back side; they are not the body. */
function isBody(mesh: Mesh): boolean {
  const material = mesh.material as Material | Material[];
  const first = Array.isArray(material) ? material[0] : material;
  return first?.side !== BackSide;
}

/** The box of the biggest mesh under `group` — its skull, under a head. */
function biggestMeshBox(group: Object3D, into: Box3): boolean {
  let best = 0;
  into.makeEmpty();
  group.traverse((node) => {
    if (!(node instanceof Mesh) || !isBody(node)) return;
    const geometry = node.geometry as BufferGeometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (!geometry.boundingBox) return;
    _meshBox.copy(geometry.boundingBox).applyMatrix4(node.matrixWorld);
    const size = _meshBox.getSize(_point);
    const volume = size.x * size.y * size.z;
    if (volume > best) {
      best = volume;
      into.copy(_meshBox);
    }
  });
  return best > 0;
}

/** `parent`'s frame, holding a point given in the pet's own metres. */
function attachAt(parent: Object3D, x: number, y: number, z: number): Attach {
  const local = new Matrix4().copy(parent.matrixWorld).invert().multiply(new Matrix4().makeTranslation(x, y, z));
  return { parent, local };
}

/** A named empty the Artist placed, as an attach point with no offset. */
function namedAttach(root: Object3D, name: string): Attach | null {
  const empty = root.getObjectByName(name);
  if (!empty) return null;
  empty.getWorldPosition(_point);
  return attachAt(empty, _point.x, _point.y, _point.z);
}

/**
 * **Measures where clothes go on a freshly built pet.** Call it on a model
 * nobody has posed or scaled yet — the parade does, in the same breath as it
 * measures the pet's bed and slide offsets. `null` for anything that is not a
 * pet this file dresses.
 *
 * Measured, never typed: the skull is the biggest mesh under the head (so the
 * bunny's ears are not mistaken for its crown), the collar a little up inside
 * the skull's underside, the feet either side of its middle on the floor. An
 * authored pet's named empties take precedence, one by one.
 */
export function measurePetFit(itemId: string, handle: AssetHandle): PetFit | null {
  const shape = petBodyShape(itemId);
  if (!shape || !hasWalk(handle)) return null;
  const creature: CreatureHandle = handle;
  const root = creature.root;
  root.updateMatrixWorld(true);

  const whole = new Box3().setFromObject(root, true);
  const skull = new Box3();
  if (!biggestMeshBox(creature.head, skull)) skull.copy(whole);
  const centreX = (skull.min.x + skull.max.x) / 2;
  const centreZ = (skull.min.z + skull.max.z) / 2;
  const headWidth = skull.max.x - skull.min.x;
  const headDepth = skull.max.z - skull.min.z;
  // flat-ok: measured on a fresh, unparented, unposed pet (every caller passes item.model()), so world axes are the pet's own
  const headHeight = skull.max.y - skull.min.y;

  const hat =
    namedAttach(root, 'attach.hat') ??
    // flat-ok: measured on a fresh, unparented, unposed pet (every caller passes item.model()), so world axes are the pet's own
    attachAt(creature.head, centreX, skull.max.y - headHeight * 0.1, centreZ);

  // Up inside the skull's underside, so the collar tucks under the chin
  // rather than leaving a gap of neck that this body plan does not have.
  // flat-ok: measured on a fresh, unparented, unposed pet (every caller passes item.model()), so world axes are the pet's own
  const collarY = Math.max(0.12, skull.min.y + headHeight * 0.12);
  const torso = namedAttach(root, 'attach.torso') ?? attachAt(creature.body, centreX, collarY, centreZ);

  // Feet: a leg's sole where there are legs (RiPika), otherwise either side of
  // the middle, a little forward, on the floor.
  const legs = creature.limbs;
  const footAt = (leg: Object3D | undefined, side: -1 | 1): Attach => {
    if (leg) {
      _box.setFromObject(leg, true);
      // flat-ok: measured on a fresh, unparented, unposed pet (every caller passes item.model()), so world axes are the pet's own
      return attachAt(leg, (_box.min.x + _box.max.x) / 2, Math.max(0, _box.min.y), (_box.min.z + _box.max.z) / 2 + 0.02);
    }
    return attachAt(creature.body, centreX + side * headWidth * 0.2, 0, centreZ + headDepth * 0.22);
  };
  const feet: [Attach, Attach] = [
    namedAttach(root, 'attach.foot.L') ?? footAt(legs?.leftLeg, -1),
    namedAttach(root, 'attach.foot.R') ?? footAt(legs?.rightLeg, 1),
  ];

  return {
    itemId,
    shape,
    hat,
    torso,
    feet,
    tuft: root.getObjectByName('pet.puff-curl') ?? root.getObjectByName('keebKerb-sprout') ?? null,
    headWidth,
  };
}

// ------------------------------------------------------------- the garments

/**
 * One garment for one body plan: `fit` is the pet it goes on, `side` which
 * foot a shoe is for (-1 left, 1 right; 1 for anything else).
 */
type GarmentBuild = (fit: PetFit, side: -1 | 1) => Object3D;

const authored = new Map<string, GarmentBuild>();

/**
 * **Where the Artist's garments drop in.** `build` returns one garment for one
 * body plan, in the frame described at the top of this file. Registered once,
 * at load, by whatever module reads the authored file.
 */
export function registerGarmentMesh(garmentId: string, shape: PetBodyShape, build: GarmentBuild): void {
  authored.set(`${garmentId}|${shape}`, build);
}

for (const shape of Object.keys(SHAPE_SLOTS) as PetBodyShape[]) {
  registerGarmentMesh(PET_SANTA_HAT.id, shape, (fit) => {
    // `wearOutfit` writes the attach point onto what it is given, so the size goes inside.
    const worn = new Group();
    worn.add(createSantaHat(fit.headWidth * PET_SANTA_SIZE));
    return worn;
  });
}

/**
 * **The Artist's clothes, a chunk of their own** — outside the boot set, since
 * no pet starts with anything on. Importing it registers every garment it has
 * ({@link registerGarmentMesh}), so whatever loads it, everything dressed
 * afterwards wears it. `main.ts` fetches it with the game for a save with a
 * pet that has chosen something ({@link ownsPetClothes}), and the hotel's rooms
 * bring it with them, since the pets' wardrobe hangs it on its rail. A parade
 * member that is handed an outfit before it is here waits for it
 * ({@link loadPetClothes}).
 */
export const PET_CLOTHES = chunkPart<typeof PetClothesKitModule>(
  "the pets' clothes",
  'src/art/models/petClothesKit.ts',
  () => import('./petClothesKit'),
);

/** Whether anybody she owns has something on that comes in {@link PET_CLOTHES}. */
export function ownsPetClothes(inventory: readonly { readonly outfit?: PetOutfit }[]): boolean {
  return inventory.some((item) => item.outfit !== undefined && needsPetClothes(item.outfit));
}

/** Fetches {@link PET_CLOTHES} once; resolves when its garments are registered. */
export function loadPetClothes(): Promise<void> {
  return PET_CLOTHES.load().then(() => undefined);
}

/** Everything a dressed pet is wearing, to take off again. */
export interface WornOutfit {
  /** Takes every garment off and frees what was built for it. */
  remove(): void;
}

/**
 * **Puts an outfit on a pet**, at the attach points `fit` measured. Each
 * garment rides its own part — the hat the head, the jacket the body, a shoe
 * its leg — so it turns, bobs and walks with the animal and needs no updating.
 * Ids this file does not know (a garment since retired) are skipped, and so is
 * any slot this body plan does not suit, whatever the save says, and anything
 * whose mesh is not here (the clothes' chunk did not load).
 */
export function wearOutfit(fit: PetFit, outfit: PetOutfit): WornOutfit {
  const worn: Object3D[] = [];
  const suits = SHAPE_SLOTS[fit.shape];
  const put = (attach: Attach, garment: PetGarment, side: -1 | 1): void => {
    const object = authored.get(`${garment.id}|${fit.shape}`)?.(fit, side);
    if (!object) return;
    object.name = `petGarment:${garment.id}`;
    object.matrixAutoUpdate = true;
    attach.local.decompose(object.position, object.quaternion, object.scale);
    attach.parent.add(object);
    worn.push(object);
  };

  for (const slot of suits) {
    const id = outfit[slot];
    const garment = id && fits(fit.itemId, id) ? petGarment(id) : null;
    if (!garment) continue;
    if (slot === 'shoes') {
      put(fit.feet[0], garment, -1);
      put(fit.feet[1], garment, 1);
    } else {
      put(slot === 'hat' ? fit.hat : fit.torso, garment, 1);
    }
  }

  // It would come through the hat: tucked up inside it.
  const tuft = worn.some((object) => object.parent === fit.hat.parent) ? fit.tuft : null;
  if (tuft) tuft.visible = false;

  return {
    remove(): void {
      if (tuft) tuft.visible = true;
      for (const object of worn) {
        object.removeFromParent();
        // Leaves what is shared alone: an authored garment's geometry is every
        // pet's (`petClothesKit.ts`), and freeing it would re-upload it to the
        // GPU the next time anybody dressed.
        disposeTree(object);
      }
      worn.length = 0;
    },
  };
}

/**
 * **One garment on its own**, the way it hangs in the pets' wardrobe — the
 * critter's own (the body most of her pets have), at a kitten's size, so the
 * rail shows exactly what a pet comes away wearing. `null` until its mesh is
 * registered ({@link PET_CLOTHES}). Its origin is
 * the attach point: a hat's band, a coat's collar, a shoe's foot — not its sole,
 * which an authored shoe carries a little under it. `side` is which foot a shoe
 * is for (−1 the left, mirrored), so a pair on the rail is a pair.
 */
export function displayGarment(id: string, side: -1 | 1 = 1): Object3D | null {
  const garment = petGarment(id);
  if (!garment) return null;
  const fit = displayFit();
  const built = fit && authored.get(`${garment.id}|critter`)?.(fit, side);
  if (!built) return null;
  built.name = `petGarment:${garment.id}`;
  return built;
}

let measuredKitten: PetFit | null = null;

/**
 * A real kitten's fit, measured once, for an authored garment on the rail: it
 * is built in the critter's own metres and scaled by the pet it goes on, so
 * the rail asks a real pet rather than a rounded one.
 */
function displayFit(): PetFit | null {
  measuredKitten ??= measurePetFit('pet.kitten', createPet('kitten'));
  return measuredKitten;
}
