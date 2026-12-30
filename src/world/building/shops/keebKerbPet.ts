import { createPet, KEEB_KERB_DISPLAY_NAME, KEEB_KERB_PET_BODY } from '../../../art/models/pets';
import type { GameState } from '../../../state';
import { drawnWith } from './drawnWith';
import type { ShopItem } from './catalogue';

/**
 * **Keeb-Kerb as a pet (#799): how she gets one.**
 *
 * Jim, 2 Dec 2026: *"Keeb-Kerb should also be available as a pet"*, and then,
 * on how: *"The pet can be collected by catching it walking around inside the
 * arcade."*
 *
 * So she does not own one at the start, no shop sells one, the character
 * creator does not offer one and none comes up out of the roof garden's long
 * grass. **One Keeb-Kerb wanders the arcade's room** (`world/arcade/
 * wildKeebKerb.ts`), and she asks it to join her exactly the way she asks a bunny on
 * the roof (`WildPets`, `world/petInvite/`). Then it falls in
 * behind her like any pet, and the arcade never grows another
 * ({@link ownsKeebKerb}).
 *
 * Finishing The Adventures of Keeb-Kerb awards the keychain, not the pet
 * (`world/arcade/keebKerbKeychain.ts`).
 */

/**
 * Keeb-Kerb's catalogue entry. Its body is `createPet('keebKerb')`, the
 * Artist's figure (`art/models/pets.ts`, `createKeebKerbPet`), which is a lazy
 * file: `body` says so, and the parade and the rest wait for it.
 *
 * `shopId: 'arcade'` is on no shelf: the arcade has no counter, so this is in
 * the catalogue for the Cute-o-dex, the save, the beds and the checks, and is
 * sold nowhere (the Keeb-Kerb keychain is filed the same way).
 */
export const KEEB_KERB_PET: ShopItem = {
  id: 'pet.keebKerb',
  shopId: 'arcade',
  displayName: KEEB_KERB_DISPLAY_NAME,
  blurb: 'The puffy hero of the arcade game!',
  hint: 'Somebody puffy is wandering about in the arcade.',
  icon: 'leaf',
  price: 40,
  kind: 'pet',
  category: 'pet',
  carryable: true,
  ...drawnWith(KEEB_KERB_PET_BODY, () => createPet('keebKerb')),
  heldScale: 0.45,
  rare: false,
};

/**
 * **She has a Keeb-Kerb**, by any route: the one that makes the arcade stop
 * growing them. One Keeb-Kerb in the world at a time, and none once it is hers.
 */
export function ownsKeebKerb(state: GameState): boolean {
  return state.inventory.some((item) => item.id === KEEB_KERB_PET.id);
}
