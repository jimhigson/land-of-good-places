import { ParkSession } from '../../state/parkSession';
import { CharacterStore } from '../../state/store';
import type { PlayerState } from '../../state/types';

/** A second child's shirt until she has chosen a character of her own: not player one's first colour, so two new children are told apart. */
const GUEST_SHIRT = 0x4fb7e8;
const GUEST_NAME = 'Player 2';

/** Makes `store`'s character the guest a second child is until she has one of her own. */
export function dressGuest(store: CharacterStore): void {
  store.quietly(() => {
    store.setPlayerName(GUEST_NAME);
    store.setClothes({ outfitColour: GUEST_SHIRT, outfitArmsColour: GUEST_SHIRT });
  });
}

/**
 * **How that guest looks, before there is a second player to ask**: the cat
 * bus's ride in is drawn while the park is still being built, and shows her
 * in the seat beside player one. Light on purpose: `secondPlayer.ts` brings
 * the whole of `Player` with it, and the ride in is the first thing drawn.
 */
export function guestLook(): PlayerState {
  const store = new CharacterStore(new ParkSession(), 'guest');
  dressGuest(store);
  const { player } = store.get();
  store.dispose();
  return player;
}
