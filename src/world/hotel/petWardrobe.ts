import { chooseOutfit, petBodyShape } from '../../art/models/petClothes';
import { gameStore } from '../../state';
import type { CharacterStore } from '../../state/store';
import type { PetTablePlace } from '../../entities/parade/ParadeMember';
import type { ClearRect } from './layout';

/**
 * **Pets dressing themselves** — Jim, 20 Dec 2026: *"The pets choose their own
 * clothes themselves."* While she is in her bedroom, now and then one of the
 * pets walking behind her leaves the line on its own, trots to the pets'
 * wardrobe, has a look along the rail, and comes back wearing what it picked
 * (`chooseOutfit`: a hat, shoes where its body suits them, a jacket or now and
 * then a dress). The choice is the store's (`setPetOutfit`), so it is saved,
 * and drawn on that pet everywhere from then on — the parade, a ride, the
 * backpack.
 *
 * One pet at a time: a queue at a wardrobe is two animals in each other's way.
 * Nothing here moves a pet — the parade does, on the banquet's errand spring
 * (`Parade.sendPetToPlace`), routed round the furniture.
 */

/** What this needs of the parade — `Parade` itself, by shape. */
export interface PetWardrobeParade {
  petsInLine(): readonly { readonly uid: string; readonly itemId: string; readonly x: number; readonly z: number }[];
  sendPetToPlace(uid: string, place: PetTablePlace): boolean;
  petAtPlace(uid: string): boolean;
  callPetBack(uid: string): void;
}

/** Seconds a pet stands browsing before it picks. */
export const BROWSE_SECONDS = 2.4;
/** Seconds it stands there dressed, being admired, before it goes back to her. */
export const ADMIRE_SECONDS = 1.6;
/** A pet that has not got there in this long gives up and comes back. */
const GIVE_UP_SECONDS = 15;
/** How long after she comes in before the first pet goes. */
const FIRST_SECONDS = 4;
/**
 * How long between one pet coming back and the next going while any of them has
 * nothing on yet: straight after each other, so every pet with her is dressed
 * within its half a minute.
 */
const NEXT_BARE_SECONDS = 1.5;
/** …and once they all have something on: min + random range. */
const BETWEEN_MIN = 12;
const BETWEEN_RANGE = 18;
/** How long before a pet that did not get there tries again. */
const TRY_AGAIN_SECONDS = 5;
/** How long before the same pet goes again: min + random range. */
const AGAIN_MIN = 70;
const AGAIN_RANGE = 60;

type Phase = 'walking' | 'browsing' | 'admiring';

export class PetWardrobeErrands {
  private readonly place: PetTablePlace;
  private readonly room: ClearRect;
  private errand: { uid: string; itemId: string; phase: Phase; seconds: number } | null = null;
  /** Seconds until any pet may go. */
  private nextIn = FIRST_SECONDS;
  /** Per pet, seconds until it may go again. */
  private readonly again = new Map<string, number>();
  /** Per pet, which errand was its last, so whoever has waited longest goes next. */
  private readonly turn = new Map<string, number>();
  private turns = 0;
  /** How many outfits have been chosen — what a check counts. */
  chosen = 0;

  /**
   * `place` is where a pet stands to choose, in world metres; `room` is her
   * bedroom's floor, in world metres too — pets only go while she is in it.
   */
  /** Whose pets these are: what each chooses is written into her own save. */
  private readonly store: CharacterStore;

  constructor(place: PetTablePlace, room: ClearRect, store: CharacterStore = gameStore) {
    this.place = place;
    this.room = room;
    this.store = store;
  }

  /** The pet on its way there or choosing, if any — for the deep link and checks. */
  get busy(): string | null {
    return this.errand?.uid ?? null;
  }

  /** Send the next pet as soon as one is free — the deep link's call. */
  soon(seconds = 3): void {
    this.nextIn = Math.min(this.nextIn, seconds);
    this.again.clear();
  }

  /** `napping`: she is in bed, and so are they — nobody sets off, and one that had goes to bed. */
  update(dt: number, parade: PetWardrobeParade | null, herX: number, herZ: number, napping = false): void {
    if (!parade) return;
    for (const [uid, seconds] of this.again) this.again.set(uid, Math.max(0, seconds - dt));

    const inRoom = !napping && this.inRoom(herX, herZ);
    const errand = this.errand;

    if (errand) {
      // She walked off: it comes with her rather than being left behind.
      if (!inRoom) return this.finish(parade, false);
      errand.seconds += dt;
      if (errand.phase === 'walking') {
        if (parade.petAtPlace(errand.uid)) {
          errand.phase = 'browsing';
          errand.seconds = 0;
        } else if (errand.seconds > GIVE_UP_SECONDS) {
          this.finish(parade, false);
        }
        return;
      }
      if (errand.phase === 'browsing' && errand.seconds >= BROWSE_SECONDS) {
        const shape = petBodyShape(errand.itemId);
        const item = this.store.get().inventory.find((entry) => entry.uid === errand.uid);
        if (shape && item) {
          this.store.setPetOutfit(errand.uid, chooseOutfit(item.id, item.outfit));
          this.chosen += 1;
        }
        errand.phase = 'admiring';
        errand.seconds = 0;
        return;
      }
      if (errand.phase === 'admiring' && errand.seconds >= ADMIRE_SECONDS) this.finish(parade, true);
      return;
    }

    if (!inRoom) {
      this.nextIn = Math.min(this.nextIn, FIRST_SECONDS);
      return;
    }
    this.nextIn -= dt;
    if (this.nextIn > 0) return;
    const pet = this.nextUp(parade)?.pet;
    if (!pet || !parade.sendPetToPlace(pet.uid, this.place)) {
      this.nextIn = 2;
      return;
    }
    this.errand = { uid: pet.uid, itemId: pet.itemId, phase: 'walking', seconds: 0 };
  }

  /** Whose turn it is: one with nothing on before one dressed already, then whoever has waited longest. */
  private nextUp(parade: PetWardrobeParade): { readonly pet: { readonly uid: string; readonly itemId: string } } | null {
    let best: { pet: { readonly uid: string; readonly itemId: string }; bare: boolean; turn: number } | null = null;
    for (const pet of parade.petsInLine()) {
      if ((this.again.get(pet.uid) ?? 0) > 0 || petBodyShape(pet.itemId) === null) continue;
      // Still coming in from the next bedroom: it catches her up first, on its own feet.
      if (!this.inRoom(pet.x, pet.z)) continue;
      const bare = this.isBare(pet.uid);
      const turn = this.turn.get(pet.uid) ?? 0;
      if (!best || (bare !== best.bare ? bare : turn < best.turn)) best = { pet, bare, turn };
    }
    return best;
  }

  private inRoom(x: number, z: number): boolean {
    return x >= this.room.minX && x <= this.room.maxX && z >= this.room.minZ && z <= this.room.maxZ;
  }

  private isBare(uid: string): boolean {
    return !this.store.get().inventory.find((item) => item.uid === uid)?.outfit;
  }

  /** Is any pet with her still to choose its first clothes? */
  private anyBare(parade: PetWardrobeParade): boolean {
    return parade.petsInLine().some((pet) => petBodyShape(pet.itemId) !== null && this.isBare(pet.uid));
  }

  private finish(parade: PetWardrobeParade, chose: boolean): void {
    const errand = this.errand;
    if (!errand) return;
    parade.callPetBack(errand.uid);
    this.again.set(errand.uid, chose ? AGAIN_MIN + Math.random() * AGAIN_RANGE : TRY_AGAIN_SECONDS);
    this.turn.set(errand.uid, (this.turns += 1));
    this.nextIn = this.anyBare(parade) ? NEXT_BARE_SECONDS : BETWEEN_MIN + Math.random() * BETWEEN_RANGE;
    this.errand = null;
  }
}
