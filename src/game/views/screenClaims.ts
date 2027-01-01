import type { PerspectiveCamera } from 'three';
import type { CameraClaim } from '../../world/players/Actor';

/**
 * **What has the whole screen, by the children's own camera claims**
 * (`ActorScreen.claimCamera`): a camera, or null while each child's picture
 * is her own.
 *
 * Jim's rule for two players (1 Jan 2027): *"Both in the same vehicle: full
 * screen, outside view of both"*; in different vehicles each keeps her half.
 * So:
 *
 * - a claim that says `whole` (the fireworks: for everybody, and hardly
 *   pressed) has the whole screen, the first child's first;
 * - **every** child holding a claim on the **same** `vehicle` (the same
 *   object): one picture, through the first child's `outside` camera, or her
 *   own `camera` if the ride gave none;
 * - anything else: null. One child on a ride and one on foot, or two in
 *   different cars, keep a half each.
 *
 * `claims` is one entry a child, player one first; null for a child with no
 * claim. With one player her own claim is her whole picture anyway, so only
 * `whole` is asked.
 */
export function wholePicture(claims: readonly (CameraClaim | null)[]): PerspectiveCamera | null {
  for (const claim of claims) if (claim?.whole) return claim.camera;
  if (claims.length < 2) return null;
  const first = claims[0];
  if (!first || first.vehicle === undefined) return null;
  for (let i = 1; i < claims.length; i += 1) if (claims[i]?.vehicle !== first.vehicle) return null;
  return first.outside ?? first.camera;
}
