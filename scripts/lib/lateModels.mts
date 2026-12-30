/**
 * **The models the park opens without, in Node**, where every file is here
 * from the start: what a check hands to whatever is drawn with one.
 */
import type { AssetHandle } from '../../src/art/style/asset.ts';
import { TOY_BALLOONS_GLB, type ToyBalloons } from '../../src/art/models/balloons.ts';
import { DOOR_FRAMES_GLB, type DoorFrameKit } from '../../src/art/models/doorFrames.ts';
import { BRIDGE_NEAR_GLB, type BridgeStones } from '../../src/art/models/bridgeShell.ts';
import { HOTEL_SHARED_GLB, type HotelKit } from '../../src/art/models/hotelAssets.ts';
import { createHat, createSnakeHat, type HatKind } from '../../src/art/models/hats.ts';
import { REPTILE_CREATURES_GLB, type ReptileCreatures } from '../../src/art/models/reptileCreaturesAssets.ts';
import type { ShopItem } from '../../src/world/building/shops/catalogue.ts';

function here<T>(part: { readonly name: string; readonly loaded: T | null }): T {
  if (part.loaded === null) throw new Error(`${part.name}: not here, and this is Node`);
  return part.loaded;
}

export const toys = (): ToyBalloons => here(TOY_BALLOONS_GLB);
export const creatures = (): ReptileCreatures => here(REPTILE_CREATURES_GLB);
export const hotelKit = (): HotelKit => here(HOTEL_SHARED_GLB);
export const stones = (): BridgeStones => here(BRIDGE_NEAR_GLB);
export const frames = (): DoorFrameKit => here(DOOR_FRAMES_GLB);

/** Any hat at all. */
export function anyHat(kind: HatKind, colour?: number | null): AssetHandle {
  return kind === 'snake' ? createSnakeHat(creatures()) : createHat(kind, colour);
}

/** `item`'s model, its body having been waited for. */
export function modelOf(item: ShopItem): AssetHandle {
  const model = item.model();
  if (!model) throw new Error(`${item.id}: its body is not here`);
  return model;
}
