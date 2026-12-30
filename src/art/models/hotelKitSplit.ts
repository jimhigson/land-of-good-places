/**
 * **Which of the hotel's authored parts load at boot, and which load when she
 * walks in** — the one owner of that split.
 *
 * `hotel.glb` is one Blender build, but since #749 every interior is fetched on
 * entry (Jim, 12 Nov 2026: *"all interiors should be loaded on-demand on
 * entering that room"*), and the tower in the park is not an interior. So
 * `pnpm run models` cuts the file in three at pack time, by these lists:
 *
 * - **the boot kit** (`hotelOutside.glb`) — the tower and its front doors, which
 *   stand in the park, and the lift, which the castle is built with
 *   (`world/lift/LiftAlcove.ts`).
 * - **the kit other rooms borrow** (`hotelShared.glb`) — the pet bowl (the
 *   castle's pets), and the pet bed, breakfast bowls and disco ball (the book
 *   reader's pictures). A file of its own, fetched after the start or by
 *   whichever of them is wanted first (`hotelAssets.ts`' `HOTEL_SHARED_GLB`).
 * - **the inside kit** (`hotelInside.glb`) — everything else, loaded with the
 *   hotel's interior (`world/hotel/interior.ts`) and registered by
 *   `hotelInsideKit.ts`.
 *
 * Read by `pnpm run models` (to cut the file) and by
 * `hotelAssets.ts` (to say which kit a missing part belongs to). Nothing else
 * may decide it.
 */
export const HOTEL_BOOT_PART_PREFIXES = [
  'tower-',
  'entrance-door-',
  'lift-',
] as const;

/** The parts rooms other than the hotel's borrow. */
export const HOTEL_SHARED_PART_PREFIXES = ['petbowl-', 'petbed-', 'food-', 'disco-'] as const;

/** True for a part of the boot kit. */
export function isHotelBootPart(name: string): boolean {
  return HOTEL_BOOT_PART_PREFIXES.some((prefix) => name.startsWith(prefix));
}

/** True for a part of the kit other rooms borrow; one of neither is the inside kit's. */
export function isHotelSharedPart(name: string): boolean {
  return HOTEL_SHARED_PART_PREFIXES.some((prefix) => name.startsWith(prefix));
}
