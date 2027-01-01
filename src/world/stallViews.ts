import type { Actor } from './players/Actor';
import type { OpenStallView } from './StallView';
import type { World } from './World';

/**
 * **The stall `by` is looking into**: the key ring stand, the chips stall or
 * one of the castle's, or null. Player one where nobody is named, which is
 * what `World.stallView` has always answered. Each stall has one child at a
 * time (`StallView.serves`), so two children may each be looking into one.
 */
export function stallViewOf(world: World, by?: Actor | null): OpenStallView | null {
  if (world.keychainShop.stallView.serves(by)) return world.keychainShop.stallView;
  if (world.chipStall.view.serves(by)) return world.chipStall.view;
  return world.building.shops.openStallOf(by)?.view ?? null;
}
