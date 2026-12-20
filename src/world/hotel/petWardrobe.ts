import { chooseOutfit, petBodyShape } from '../../art/models/petClothes';
import { gameStore } from '../../state';
import { petClothesLive } from '../../state/petClothesPreview';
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
 *
 * Only while `petClothesLive()`: behind `/hotel-pet-wardrobe` until the
 * Artist's real clothes land.
 */

/** What this needs of the parade — `Parade` itself, by shape. */
export interface PetWardrobeParade {
  petsInLine(): readonly { readonly uid: string; readonly itemId: string }[];
  sendPetToPlace(uid: string, place: PetTablePlace): boolean;
  petAtPlace(uid: string): boolean;
  callPetBack(uid: string): void;
}

/** Seconds a pet stands browsing before it picks. */
export const BROWSE_SECONDS = 2.4;
/** Seconds it stands there dressed, being admired, before it goes back to her. */
export const ADMIRE_SECONDS = 1.6;
/** A pet that has not got there in this long gives up and comes back. */
const GIVE_UP_SECONDS = 25;
/** How long between one pet coming back and the next going: min + random range. */
const BETWEEN_MIN = 12;
const BETWEEN_RANGE = 18;
/** How long before the same pet goes again: min + random range. */
const AGAIN_MIN = 70;
const AGAIN_RANGE = 60;

type Phase = 'walking' | 'browsing' | 'admiring';

export class PetWardrobeErrands {
  private readonly place: PetTablePlace;
  private readonly room: ClearRect;
  private errand: { uid: string; itemId: string; phase: Phase; seconds: number } | null = null;
  /** Seconds until any pet may go. */
  private nextIn = BETWEEN_MIN;
  /** Per pet, seconds until it may go again. */
  private readonly again = new Map<string, number>();
  /** How many outfits have been chosen — what a check counts. */
  chosen = 0;

  /**
   * `place` is where a pet stands to choose, in world metres; `room` is her
   * bedroom's floor, in world metres too — pets only go while she is in it.
   */
  constructor(place: PetTablePlace, room: ClearRect) {
    this.place = place;
    this.room = room;
  }

  /** The pet on its way there or choosing, if any — for the deep link and checks. */
  get busy(): string | null {
    return this.errand?.uid ?? null;
  }

  /** Send the next pet as soon as one is free — the deep link's call. */
  soon(seconds = 1.5): void {
    this.nextIn = Math.min(this.nextIn, seconds);
    this.again.clear();
  }

  update(dt: number, parade: PetWardrobeParade | null, herX: number, herZ: number): void {
    if (!petClothesLive() || !parade) return;
    for (const [uid, seconds] of this.again) this.again.set(uid, Math.max(0, seconds - dt));

    const inRoom =
      herX >= this.room.minX && herX <= this.room.maxX && herZ >= this.room.minZ && herZ <= this.room.maxZ;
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
        const item = gameStore.get().inventory.find((entry) => entry.uid === errand.uid);
        if (shape && item) {
          gameStore.setPetOutfit(errand.uid, chooseOutfit(shape, item.outfit));
          this.chosen += 1;
        }
        errand.phase = 'admiring';
        errand.seconds = 0;
        return;
      }
      if (errand.phase === 'admiring' && errand.seconds >= ADMIRE_SECONDS) this.finish(parade, true);
      return;
    }

    if (!inRoom) return;
    this.nextIn -= dt;
    if (this.nextIn > 0) return;
    const pet = parade
      .petsInLine()
      .find((candidate) => (this.again.get(candidate.uid) ?? 0) <= 0 && petBodyShape(candidate.itemId) !== null);
    if (!pet || !parade.sendPetToPlace(pet.uid, this.place)) {
      this.nextIn = 2;
      return;
    }
    this.errand = { uid: pet.uid, itemId: pet.itemId, phase: 'walking', seconds: 0 };
  }

  private finish(parade: PetWardrobeParade, chose: boolean): void {
    const errand = this.errand;
    if (!errand) return;
    parade.callPetBack(errand.uid);
    this.again.set(errand.uid, chose ? AGAIN_MIN + Math.random() * AGAIN_RANGE : BETWEEN_MIN);
    this.nextIn = BETWEEN_MIN + Math.random() * BETWEEN_RANGE;
    this.errand = null;
  }
}
