import type { ParkBoundary } from '../../world/boundary';

/** How far to player one's side a second child is put down, metres: clear of her, and of one pet beside her. */
export const BESIDE = 1.6;

/** The least a second child is put down from the edge of the space, metres: her own half-width and the wall's. */
export const BESIDE_CLEAR_OF_EDGE = 1.2;

/**
 * **Where a second child is put down beside player one**: at her right as her
 * camera sees it, and where that is over the edge of the space she is in (she
 * stands by the park's wall, or a room's), at her left, then in front of her,
 * then behind. Never outside it: nothing would let her back in.
 *
 * Player one's own spot, when she is outside the space herself and none of
 * the four is in it: wherever she has been put, it is the only place known
 * to be somewhere a child can be.
 */
export function besideSpot(
  at: { readonly x: number; readonly z: number },
  right: { readonly x: number; readonly z: number },
  bounds: ParkBoundary,
): { x: number; z: number } {
  const sides = [
    [right.x, right.z],
    [-right.x, -right.z],
    [-right.z, right.x],
    [right.z, -right.x],
  ] as const;
  for (const [x, z] of sides) {
    const spot = { x: at.x + x * BESIDE, z: at.z + z * BESIDE };
    if (bounds.distanceToEdge(spot.x, spot.z) >= BESIDE_CLEAR_OF_EDGE) return spot;
  }
  return bounds.contains(at.x, at.z) ? { x: at.x, z: at.z } : { x: at.x + right.x * BESIDE, z: at.z + right.z * BESIDE };
}
