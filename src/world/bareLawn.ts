import type { Vector3 } from 'three';
import { PATH_SURFACE_LIFT } from '../core/constants';
import { snowAbout } from './lyingSnow';
import { CROWN_MOST } from './pathCamber';
import { pointIsOnDrawnPath } from './paving';
import { altitudeAt, terrainHeight } from './terrain';
import { isOutdoors } from './up';

/**
 * **Bare lawn**: where snow lies, a foot leaves a print and a child can scoop a
 * snowball. Not the paving, nor the air, nor anything stood on above the ground.
 */

/** How far off the ground a foot may be and still be standing on the lawn, metres: the drawn lawn is a mesh, and its hills cut corners. */
const ON_THE_GROUND = 0.16;

/** Are these feet on the ground itself, or the paving laid on it? */
export function feetOnGround({ x, y, z }: Readonly<Vector3>): boolean {
  return Math.abs(altitudeAt(x, y, z) - altitudeAt(x, terrainHeight(x, z), z)) <= ON_THE_GROUND + (grassAt(x, z) ? 0 : PATH_SURFACE_LIFT + CROWN_MOST);
}

/** Is the ground here grass, not paving? */
export function grassAt(x: number, z: number): boolean {
  return !pointIsOnDrawnPath(x, z, 'kerb') && !pointIsOnDrawnPath(x, z, 'surface');
}

/** **Is somebody with their feet here standing on snowy grass?** */
export function onSnowyGrass(feet: Readonly<Vector3>): boolean {
  return snowAbout() && isOutdoors(feet.x, feet.z) && feetOnGround(feet) && grassAt(feet.x, feet.z);
}
