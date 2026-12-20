/**
 * **Whether the pets' clothes are switched on** — false for every player, and
 * true only behind the `/hotel-pet-wardrobe` deep link.
 *
 * Jim's ask (20 Dec 2026) is that pets choose their own clothes at a little
 * wardrobe of their own. The Artist is remodelling every pet as a real mesh and
 * then fitting real clothes to each body (branch `art/pet-meshes`); until those
 * land, the garments are primitive stand-ins, and primitive clothes are not to
 * reach a child. So this one switch gates all of it: the pets' wardrobe in the
 * suite, the errand that walks a pet to it, and every garment drawn on a pet
 * anywhere — the parade, the backpack, a ride.
 *
 * What a pet chose is still **saved** with the switch off
 * (`InventoryItem.outfit`); it is only not drawn. So a choice made in a deep-link
 * session is waiting, not lost, for the day this goes live — which is the day
 * this module is deleted and every caller asks nothing.
 *
 * State, not art: it has to be readable from the boot (`main.ts` sets it before
 * the park is built), the parade, and the hotel's lazy chunk alike.
 */
let live = false;

/** Is anything about the pets' clothes to be built or drawn? */
export function petClothesLive(): boolean {
  return live;
}

/** The `/hotel-pet-wardrobe` deep link's one call, before the park is built. */
export function setPetClothesLive(on: boolean): void {
  live = on;
}
