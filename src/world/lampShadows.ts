import type { Vector3 } from 'three';
import { FIGURE_SHADOWS, figureShadows, LAMP_POOL, streetLamps } from '../core/oneLight';

/** Someone who stands in the lamplight: their feet, and how tall they are beside a child. */
export interface Figure {
  readonly at: Readonly<Vector3>;
  readonly size: number;
}
/** How far from her others' shadows are drawn, metres. */
const REACH = 20;

/**
 * **The shadows street lamps cast of children and pets** (Jim, 31 December 2026: *"the streetlamps should cast shadows from the
 * NPCs, player, and pets on the ground too"*). No shadow maps: which figure stands near which lamp is all this says, and the
 * ground works out the rest (`core/oneLight.ts`). A lamp has one from the rim of its pool inwards, where its light is
 * nothing, so none of them can come or go at a jump.
 */
export function castLampShadows(lamps: readonly Vector3[], her: Readonly<Vector3>, figures: Iterable<Figure>): void {
  pairs.length = 0;
  for (const { at, size } of figures) {
    const far = Math.hypot(at.x - her.x, at.z - her.z);
    if (far > REACH) continue;
    for (const lamp of lamps) {
      if (Math.hypot(lamp.x - at.x, lamp.z - at.z) < LAMP_POOL) pairs.push({ at, size, lamp, far });
    }
  }
  pairs.sort((a, b) => a.far - b.far);
  const count = Math.min(pairs.length, FIGURE_SHADOWS);
  for (let i = 0; i < count; i += 1) {
    const { at, size, lamp } = pairs[i]!;
    figureShadows.at[i]!.set(at.x, at.y, at.z, size);
    figureShadows.lamp[i]!.set(lamp.x, lamp.y, lamp.z, 0);
  }
  streetLamps.now.y = count;
}
const pairs: { at: Readonly<Vector3>; size: number; lamp: Vector3; far: number }[] = [];
