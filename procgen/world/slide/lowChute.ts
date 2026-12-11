import { type Vector3 } from 'three';
import { CHUTE_ENVELOPE, chuteUndersides } from '../../../src/world/building/SlideRide';
import { KID_HEIGHT } from '../../../src/art/models/kidHeight';
import { terrainHeight } from '../../../src/world/terrain';

/**
 * **Where the ginormous slide's chute is too low for a child to walk under** —
 * the one owner of that question for the generators that lay ground a child is
 * meant to walk on round it: the slide's own judge of a chute (the pit's door)
 * and its exit (`slide/solve.ts`), and the paths (`paths.ts`'s
 * `routeClearsSolids`).
 *
 * The chute comes down from the parapet to 0.9 m over the ball pit, so its last
 * stretch is a solid trough at head height. Before #891 nothing walked into it
 * (collision was height-blind), so a chute could come down beside the pit's own
 * doormat and a path could be laid under it; the physics port made the chute
 * solid, and the walk-up checks then found paving no child could follow —
 * seed 2's chute passing 0.30 m from the ball-pit doormat at 1.0-1.3 m, seed
 * 6's path to the pit under it at 1.2 m. The generators placed those; they had
 * no way to ask.
 *
 * A point of the chute counts as low when the drawn trough's underside there
 * (`chuteUndersides`: the swept profile's lowest point, banking included)
 * stands less than a child's height over the ground — {@link KID_HEIGHT}, the
 * height of the body the route map and every generator's `groundClear` ask
 * about. Nothing is added to it: a first cut added half a metre of "shell" that
 * the chute does not have, called a chute 2.31 m up "low" on seed 15 restart 0
 * and rerouted the two spurs that pass under it. Those reroutes were the only
 * difference from that restart's plan before #891, which was accepted; with
 * them it was refused, for paving under a building or booth.
 */

/**
 * The low stretches of a chute, as segment end-points `[ax, az, bx, bz, …]` —
 * every pair of consecutive frames of which either has its underside less than
 * {@link KID_HEIGHT} over the ground. Read off the sweep that is built, not the
 * controls it is threaded through.
 */
export function lowChuteSegments(controls: readonly Vector3[]): Float64Array {
  const undersides = chuteUndersides(controls);
  const out: number[] = [];
  let previousLow = false;
  for (let i = 0; i < undersides.length; i += 1) {
    const p = undersides[i] as { x: number; z: number; y: number };
    // flat-ok: the solve's own reading; the checked-in parks were solved against it, and inside the walkable boundary it over-reads by at most 4%
    const low = p.y - terrainHeight(p.x, p.z) < KID_HEIGHT;
    if (i > 0 && (low || previousLow)) {
      const q = undersides[i - 1] as { x: number; z: number };
      out.push(q.x, q.z, p.x, p.z);
    }
    previousLow = low;
  }
  return Float64Array.from(out);
}

/**
 * **How far (x, z) stands outside the low chute's footprint** in plan — the
 * trough's own half-width out from its centre line — negative under it, and
 * `Infinity` when the chute has no low stretch. The same sign convention as
 * `distanceToBuiltSolids`, so a caller can hold it to the same margin.
 */
export function distanceToLowChute(segments: Float64Array, x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 3 < segments.length; i += 4) {
    const ax = segments[i] as number;
    const az = segments[i + 1] as number;
    const dx = (segments[i + 2] as number) - ax;
    const dz = (segments[i + 3] as number) - az;
    const lengthSq = dx * dx + dz * dz;
    const t = lengthSq > 1e-12 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSq)) : 0;
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < best) best = d;
  }
  return best - CHUTE_ENVELOPE.halfWidth;
}
