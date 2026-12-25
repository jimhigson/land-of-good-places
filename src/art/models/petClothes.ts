import {
  BackSide,
  Box3,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  type Material,
  Matrix4,
  Mesh,
  type Object3D,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { PALETTE } from '../../core/palette';
import { isChristmas } from '../../core/season';
import { petClothesLive } from '../../state/petClothesPreview';
import { ART } from '../style/artPalette';
import type { PetGarmentSlot, PetOutfit } from '../../state/types';
import { addOutline, disposeTree, solid, toonMaterial } from '../style/materials';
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
 * 3. **What each garment looks like** ({@link PET_GARMENTS}), and how an
 *    authored mesh replaces the stand-in ({@link registerGarmentMesh}).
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
 * ({@link PET_CLOTHES}, `petClothesKit.ts`). Unregistered pairs draw the
 * stand-in — which is why the whole feature stays behind `petClothesLive()`.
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
 * What a garment *is*, whoever draws it: the name the Artist's file gives its
 * nodes (`petClothesKit.ts`), and how a stand-in is roughed out ({@link buildStandIn}).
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
 * **What a pet is drawn wearing**, given what it chose: its choice while the
 * pets' clothes are on ({@link petClothesLive}), and in December a Santa hat
 * wherever that leaves it bare-headed. Every place that dresses a pet asks this.
 */
export function outfitToDraw(chosen: PetOutfit | undefined): PetOutfit | undefined {
  const own = petClothesLive() ? chosen : undefined;
  return isChristmas() && !own?.hat ? { ...own, hat: PET_SANTA_HAT.id } : own;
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
  const outfit = outfitToDraw(undefined);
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
  shape: PetBodyShape,
  current: PetOutfit | undefined,
  random: () => number = Math.random,
): PetOutfit {
  const suits = SHAPE_SLOTS[shape];
  const outfit: PetOutfit = {};
  const pick = (slot: PetGarmentSlot): string | undefined => {
    const all = garmentsIn(slot);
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
  readonly shape: PetBodyShape;
  readonly hat: Attach;
  /** The collar: a jacket's or a dress's top. */
  readonly torso: Attach;
  readonly feet: readonly [Attach, Attach];
  /** The skull, across — every stand-in is sized from it. */
  readonly headWidth: number;
  /** From the collar down to the floor. */
  readonly torsoDrop: number;
  /** The waist's half-width at the collar. */
  readonly torsoRadius: number;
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
    shape,
    hat,
    torso,
    feet,
    headWidth,
    torsoDrop: collarY,
    torsoRadius: headWidth * 0.36,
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
 * at load, by whatever module reads the authored file — and from then on every
 * pet of that plan wears it in place of the stand-in.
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
 * afterwards wears the real thing. `main.ts` fetches it with the game while
 * the clothes are on (`petClothesLive`); a parade member that is handed an
 * outfit before it is here waits for it ({@link loadPetClothes}).
 */
export const PET_CLOTHES = chunkPart<typeof PetClothesKitModule>(
  "the pets' clothes",
  'src/art/models/petClothesKit.ts',
  () => import('./petClothesKit'),
);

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
 * any slot this body plan does not suit, whatever the save says.
 */
export function wearOutfit(fit: PetFit, outfit: PetOutfit): WornOutfit {
  const worn: Object3D[] = [];
  const suits = SHAPE_SLOTS[fit.shape];
  const put = (attach: Attach, garment: PetGarment, side: -1 | 1, build: () => Object3D): void => {
    const object = authored.get(`${garment.id}|${fit.shape}`)?.(fit, side) ?? build();
    object.name = `petGarment:${garment.id}`;
    object.matrixAutoUpdate = true;
    attach.local.decompose(object.position, object.quaternion, object.scale);
    attach.parent.add(object);
    worn.push(object);
  };

  for (const slot of suits) {
    const id = outfit[slot];
    const garment = id ? petGarment(id) : null;
    if (!garment) continue;
    if (slot === 'shoes') {
      put(fit.feet[0], garment, -1, () => buildStandIn(garment, fit, -1));
      put(fit.feet[1], garment, 1, () => buildStandIn(garment, fit, 1));
    } else {
      put(slot === 'hat' ? fit.hat : fit.torso, garment, 1, () => buildStandIn(garment, fit, 1));
    }
  }

  return {
    remove(): void {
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
 * rail shows exactly what a pet comes away wearing. An authored critter mesh,
 * once registered ({@link PET_CLOTHES}), is what hangs here too. Its origin is
 * the attach point: a hat's band, a coat's collar, a shoe's foot — not its sole,
 * which an authored shoe carries a little under it. `side` is which foot a shoe
 * is for (−1 the left, mirrored), so a pair on the rail is a pair.
 */
export function displayGarment(id: string, side: -1 | 1 = 1): Object3D | null {
  const garment = petGarment(id);
  if (!garment) return null;
  const real = authored.get(`${garment.id}|critter`);
  const built = real ? real(displayFit(), side) : buildStandIn(garment, DISPLAY_FIT, side);
  built.name = `petGarment:${garment.id}`;
  return built;
}

let measuredKitten: PetFit | null = null;

/**
 * A real kitten's fit, measured once, for an authored garment on the rail: it
 * is built in the critter's own metres and scaled by the pet it goes on, so
 * the rail asks a real pet rather than a rounded one.
 */
function displayFit(): PetFit {
  measuredKitten ??= measurePetFit('pet.kitten', createPet('kitten')) ?? DISPLAY_FIT;
  return measuredKitten;
}

/** A critter's measurements, for {@link displayGarment}'s stand-ins — the kitten's, rounded. */
const DISPLAY_FIT: PetFit = {
  shape: 'critter',
  hat: { parent: new Group(), local: new Matrix4() },
  torso: { parent: new Group(), local: new Matrix4() },
  feet: [
    { parent: new Group(), local: new Matrix4() },
    { parent: new Group(), local: new Matrix4() },
  ],
  headWidth: 0.8,
  torsoDrop: 0.48,
  torsoRadius: 0.29,
};

/**
 * **A stand-in** — the garment roughed out from primitives at the pet's
 * measured size, so the wardrobe can be built, saved and seen working before
 * the Artist's real ones exist. Never shown to a player (`petClothesLive`).
 * Built in the pet's own metres, its origin at the attach point.
 */
function buildStandIn(garment: PetGarment, fit: PetFit, side: -1 | 1): Object3D {
  const group = new Group();
  const main = toonMaterial(garment.colour);
  const trim = toonMaterial(garment.trim);
  const add = (geometry: BufferGeometry, material: Material, outline = false): Mesh => {
    const mesh = solid(new Mesh(geometry, material));
    if (outline) addOutline(mesh, 0.012);
    group.add(mesh);
    return mesh;
  };
  const head = fit.headWidth;
  const waist = fit.torsoRadius;
  const drop = fit.torsoDrop;

  switch (garment.style) {
    case 'bobbleHat': {
      const cap = add(new SphereGeometry(head * 0.3, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), main, true);
      cap.scale.set(1, 0.85, 1);
      // flat-ok: a ring round the pet's own up axis, in the garment's attach-local frame; the pet carries it however it leans
      add(new TorusGeometry(head * 0.3, head * 0.05, 8, 20), trim).rotation.x = Math.PI / 2;
      add(new SphereGeometry(head * 0.08, 12, 8), trim).position.y = head * 0.28;
      break;
    }
    case 'topHat': {
      add(new CylinderGeometry(head * 0.38, head * 0.38, head * 0.04, 20), main, true).position.y = head * 0.02;
      add(new CylinderGeometry(head * 0.2, head * 0.22, head * 0.36, 18), main, true).position.y = head * 0.2;
      add(new CylinderGeometry(head * 0.225, head * 0.225, head * 0.07, 18), trim).position.y = head * 0.08;
      break;
    }
    case 'sunHat': {
      add(new CylinderGeometry(head * 0.55, head * 0.58, head * 0.03, 24), main, true).position.y = head * 0.015;
      const crown = add(new SphereGeometry(head * 0.26, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), main, true);
      crown.scale.set(1, 0.8, 1);
      // flat-ok: a ring round the pet's own up axis, in the garment's attach-local frame; the pet carries it however it leans
      add(new TorusGeometry(head * 0.26, head * 0.035, 8, 20), trim).rotation.x = Math.PI / 2;
      break;
    }
    case 'partyHat': {
      add(new ConeGeometry(head * 0.2, head * 0.5, 18), main, true).position.y = head * 0.25;
      add(new SphereGeometry(head * 0.06, 12, 8), trim).position.y = head * 0.52;
      // flat-ok: a ring round the pet's own up axis, in the garment's attach-local frame; the pet carries it however it leans
      add(new TorusGeometry(head * 0.19, head * 0.03, 8, 18), trim).rotation.x = Math.PI / 2;
      break;
    }
    case 'raincoat':
    case 'puffer':
    case 'cardigan': {
      // A short coat from the collar down two thirds of the way to the floor.
      const length = drop * 0.72;
      const flare = garment.style === 'puffer' ? 1.18 : 1.08;
      const coat = add(new CylinderGeometry(waist, waist * flare, length, 22, 1, true), main, true);
      coat.position.y = -length / 2;
      // flat-ok: a ring round the pet's own up axis, in the garment's attach-local frame; the pet carries it however it leans
      add(new TorusGeometry(waist * 1.02, waist * 0.12, 8, 22), trim).rotation.x = Math.PI / 2;
      if (garment.style === 'puffer') {
        for (const at of [0.33, 0.66]) {
          const band = add(new TorusGeometry(waist * (1 + (flare - 1) * at) * 1.01, waist * 0.07, 6, 22), main);
          // flat-ok: a ring round the pet's own up axis, in the garment's attach-local frame; the pet carries it however it leans
          band.rotation.x = Math.PI / 2;
          band.position.y = -length * at;
        }
      } else {
        for (const at of [0.3, 0.62]) {
          const button = add(new SphereGeometry(waist * 0.09, 10, 6), trim);
          button.position.set(0, -length * at, waist * (1 + (flare - 1) * at) * 1.02);
        }
      }
      break;
    }
    case 'partyDress':
    case 'sunDress': {
      // From the collar to just off the floor, flaring out.
      const length = drop * 0.94;
      const hem = garment.style === 'partyDress' ? 1.75 : 1.5;
      const skirt = add(new CylinderGeometry(waist * 0.98, waist * hem, length, 24, 1, true), main, true);
      skirt.position.y = -length / 2;
      const frill = add(new TorusGeometry(waist * hem, waist * 0.1, 8, 26), trim);
      // flat-ok: a ring round the pet's own up axis, in the garment's attach-local frame; the pet carries it however it leans
      frill.rotation.x = Math.PI / 2;
      frill.position.y = -length;
      // flat-ok: a ring round the pet's own up axis, in the garment's attach-local frame; the pet carries it however it leans
      add(new TorusGeometry(waist * 1.0, waist * 0.08, 8, 22), trim).rotation.x = Math.PI / 2;
      break;
    }
    case 'wellies':
    case 'trainers':
    case 'slippers': {
      const size = head * 0.15;
      const shoe = add(new SphereGeometry(size, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), main, true);
      shoe.scale.set(0.8, garment.style === 'wellies' ? 1.4 : 0.75, 1.2);
      if (garment.style === 'wellies') {
        // flat-ok: a ring round the pet's own up axis, in the garment's attach-local frame; the pet carries it however it leans
        add(new TorusGeometry(size * 0.75, size * 0.12, 6, 14), trim).rotation.x = Math.PI / 2;
        group.children.at(-1)!.position.y = size * 1.3;
      } else {
        const toe = add(new SphereGeometry(size * 0.35, 10, 6), trim);
        toe.position.set(0, size * 0.25, size * 0.9);
      }
      group.rotation.y = side * 0.12;
      break;
    }
  }
  return group;
}
