import { createPet, KEEB_KERB_DISPLAY_NAME } from '../../../art/models/pets';
import { gameStore, type InventoryItem } from '../../../state';
import type { ShopItem } from './catalogue';

/**
 * **Keeb-Kerb as a pet (#799): how she gets one.**
 *
 * Jim, 2 Dec 2026: *"Keeb-Kerb should also be available as a pet."* He has not
 * yet decided *how* she gets it: from the start like the other pets, or as a
 * prize for finishing The Adventures of Keeb-Kerb in the arcade (#791). So the
 * answer is {@link KEEB_KERB_PET_UNLOCK}, the one switch, here, and everything
 * else reads it:
 *
 * | | `'likeTheOtherPets'` (today) | `'byFinishingTheGame'` |
 * |---|---|---|
 * | the sticker & pet shop's pen and counter | yes | no |
 * | the character creator's *Starting pet* | yes | no |
 * | the roof garden's long grass ({@link KEEB_KERB_PET_ROAMS}) | yes | no |
 * | {@link awardKeebKerbPet}, on finishing the game | does nothing | gives it, once |
 *
 * The shop and the creator follow from {@link KEEB_KERB_PET}'s `shopId` alone,
 * because both already list whatever `stickerPet` sells (`petKindsForShop`,
 * `CharacterCreation`'s `PET_OPTIONS`). Off the shelf, it is filed under the
 * arcade, which has no counter, the way the Keeb-Kerb keychain is.
 *
 * Everything a pet *does* (following her, the rides, the backpack, the beds,
 * the hotel feast, the Cute-o-dex) does not depend on the switch. It is
 * species-agnostic, and Keeb-Kerb is a pet like any other once she owns one.
 */
export type KeebKerbPetUnlock = 'likeTheOtherPets' | 'byFinishingTheGame';

/**
 * **THE switch.** Change this one word to change how she gets Keeb-Kerb.
 *
 * `as`, so TypeScript keeps both values in play and the code for the other
 * one still type-checks while this one is set.
 */
export const KEEB_KERB_PET_UNLOCK = 'likeTheOtherPets' as KeebKerbPetUnlock;

/** Whether a wild Keeb-Kerb can turn up in the roof garden's long grass (`WildPets`). */
export const KEEB_KERB_PET_ROAMS: boolean = KEEB_KERB_PET_UNLOCK === 'likeTheOtherPets';

/**
 * Keeb-Kerb's catalogue entry. Its body is `createPet('keebKerb')`, which is
 * the game's own figure (`art/models/pets.ts`, `createKeebKerbPet`).
 */
export const KEEB_KERB_PET: ShopItem = {
  id: 'pet.keebKerb',
  shopId: KEEB_KERB_PET_UNLOCK === 'likeTheOtherPets' ? 'stickerPet' : 'arcade',
  displayName: KEEB_KERB_DISPLAY_NAME,
  blurb: 'The puffy hero of the arcade game!',
  icon: '🌱',
  price: 40,
  kind: 'pet',
  category: 'pet',
  carryable: true,
  model: () => createPet('keebKerb'),
  heldScale: 0.45,
  rare: false,
};

/**
 * **She finished the game**: with the switch on `'byFinishingTheGame'`,
 * Keeb-Kerb is hers and falls in behind her. It is given once: a second finish
 * hands back the one she already has. With the switch on
 * `'likeTheOtherPets'` it does nothing and returns `null`, because she can
 * already get one in the shop.
 *
 * The arcade's finish (`world/arcade/keebKerbKeychain.ts`'s keychain award,
 * #791) is the one caller. It makes the call whichever way the switch is set,
 * so changing the switch is the only edit.
 */
export function awardKeebKerbPet(): InventoryItem | null {
  if (KEEB_KERB_PET_UNLOCK !== 'byFinishingTheGame') return null;
  return gameStore.catchWildPetOnce(KEEB_KERB_PET);
}
