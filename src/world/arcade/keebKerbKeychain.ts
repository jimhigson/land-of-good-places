import { gameStore, type CharacterStore, type GameState, type InventoryItem, type PurchaseSpec } from '../../state';
import { saveFlags, type SaveFlags } from '../../state/flags';
import { SHOP_ITEMS } from '../building/shops/catalogue';
import { KEEB_KERB_LEVEL_COUNT, KEEB_KERB_TITLE, type KeebKerbProgress } from '../../minigames/keebKerb/api';
import type { PrizeCopy } from '../../ui/DexPrize';

/**
 * **The Keeb-Kerb keychain — the arcade's exclusive prize (#791), and the one
 * owner of "has she finished Keeb-Kerb's adventure".**
 *
 * Finishing the game's last level awards it, once. It is never sold: its
 * catalogue entry (`catalogue.ts`, `EXCLUSIVE_KEYCHAIN_KINDS`) is filed under
 * the arcade, which has no counter, so it is never on the keychain cart's rack
 * (`keychainItems` lists only `keychainStall`'s).
 *
 * **The inventory is the one owner of "finished"** — the library card's rule
 * (`library/libraryCard.ts`): no flag beside it, so the two can never disagree
 * and offer her a second keychain, or tell her she has one she cannot find.
 * How far she has got short of finishing is `saveFlags.keebKerbReached`, which
 * only ever grows.
 */

/** The keychain's catalogue id — `keychain.<kind>`, as every keychain's is. */
export const KEEB_KERB_KEYCHAIN_ID = 'keychain.keebKerb';

/** The keychain as the store files it: the catalogue's own entry, never a copy of its words. */
export const KEEB_KERB_KEYCHAIN: PurchaseSpec = (() => {
  const item = SHOP_ITEMS.find((candidate) => candidate.id === KEEB_KERB_KEYCHAIN_ID);
  if (!item) throw new Error(`keebKerbKeychain: no '${KEEB_KERB_KEYCHAIN_ID}' in the catalogue — see EXCLUSIVE_KEYCHAIN_KINDS in art/models/keychains.ts`);
  return {
    id: item.id,
    kind: item.kind,
    displayName: item.displayName,
    icon: item.icon,
    category: item.category,
    shopId: item.shopId,
    price: item.price,
    carryable: item.carryable,
  };
})();

/** Has she won the keychain — has she finished Keeb-Kerb's adventure? Read off the inventory, the one owner. */
export function hasKeebKerbKeychain(state: GameState = gameStore.get()): boolean {
  return state.inventory.some((item) => item.id === KEEB_KERB_KEYCHAIN_ID);
}

/** Where the game opens her: the furthest level she has reached, and whether she has finished. Her own store's things and her own save's flags (player one's where none are given). */
export function keebKerbProgress(state: GameState = gameStore.get(), flags: SaveFlags = saveFlags): KeebKerbProgress {
  return { reachedLevel: flags.keebKerbReached, finished: hasKeebKerbKeychain(state) };
}

/** She has reached `level` (0-based): remembered, and only ever further. */
export function reachKeebKerbLevel(level: number, flags: SaveFlags = saveFlags): void {
  flags.reachKeebKerbLevel(level);
}

export interface KeebKerbAward {
  readonly item: InventoryItem;
  /** True only the first time — when there is something to celebrate. */
  readonly first: boolean;
}

/**
 * **She finished the adventure.** The first time, the keychain is hers and
 * goes straight onto her backpack (the keychain cart's "it's yours, and it's
 * on you"); every time after, nothing changes — the game fires `onComplete`
 * on every finish, so this must be idempotent, and is: the store grants a
 * keepsake once by catalogue id, and a keychain she has since taken off stays
 * off.
 */
export function awardKeebKerbKeychain(store: CharacterStore = gameStore): KeebKerbAward {
  const first = !hasKeebKerbKeychain(store.get());
  const item = store.grantKeepsakeOnce(KEEB_KERB_KEYCHAIN);
  if (first) store.setWornKeychain(item.uid);
  return { item, first };
}

/**
 * **The moment she wins it** — the Cute-o-dex's full-screen celebration
 * (`ui/DexPrize.ts`), in the arcade's words, shown once the game's curtain has
 * opened back onto the arcade (`game/tools/keebCabinet.ts`). Only on the
 * first finish: a replay ends with the game's own "Hooray", not a second prize.
 */
export const KEEB_KERB_PRIZE_COPY: PrizeCopy = {
  label: 'You won the Keeb-Kerb keychain!',
  title: 'YOU WON A KEYCHAIN!',
  note: (name) =>
    `Dear Mummy or Daddy: <strong>${name}</strong> finished ${KEEB_KERB_TITLE}, all ` +
    `${KEEB_KERB_LEVEL_COUNT} levels! The Keeb-Kerb keychain is on the backpack now.<br>` +
    '<span class="dexprize-sign">— The Arcade</span>',
};
