import { AXOLOTL_DISPLAY_NAME, AXOLOTL_PET_BODY, createPet } from '../../../art/models/pets';
import type { GameState } from '../../../state';
import { drawnWith } from './drawnWith';
import type { ShopItem } from './catalogue';

/**
 * **The axolotl's catalogue entry** (#1070). Jim, 25 Dec 2026: *"Let's put an
 * axolotl that lives in the fountain in the middle of the lake and be captured
 * as your pet!"*
 *
 * Sold nowhere: `shopId: 'fountain'` is on no shelf, as Keeb-Kerb's `'arcade'`
 * is not. She asks it in the fountain (`world/fountainAxolotl.ts`) and the
 * parade, the beds, the Cute-o-dex and the save know it by this.
 */
export const AXOLOTL_PET: ShopItem = {
  id: 'pet.axolotl',
  shopId: 'fountain',
  displayName: AXOLOTL_DISPLAY_NAME,
  blurb: 'A splashy friend, straight from the fountain!',
  hint: 'Something pink splashes under the big statue.',
  icon: 'paw',
  price: 0,
  kind: 'pet',
  category: 'pet',
  carryable: true,
  ...drawnWith(AXOLOTL_PET_BODY, () => createPet('axolotl')),
  heldScale: 0.45,
  rare: false,
};

/** She has the axolotl, so the fountain has none: there is one, as there is one Keeb-Kerb. */
export function ownsAxolotl(state: GameState): boolean {
  return state.inventory.some((item) => item.id === AXOLOTL_PET.id);
}
