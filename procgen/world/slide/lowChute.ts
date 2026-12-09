import { type Vector3 } from 'three';
import { CHUTE_ENVELOPE, chuteCentreLine } from '../../../src/world/building/SlideRide';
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
 * A point of the chute counts as low when its centre line stands less than a
 * child's height ({@link KID_HEIGHT}, the height every other generator's
 * `groundClear` asks for) plus the trough's own depth below the line and
 * {@link SHELL_ALLOWANCE} over the ground under it.
 */
const SHELL_ALLOWANCE = 0.5;

/** How high the chute's centre line must stand over the ground for a child to walk under it. */
export const WALK_UNDER_CHUTE = KID_HEIGHT + CHUTE_ENVELOPE.below + SHELL_ALLOWANCE;

/**
 * The low stretches of a chute, as segment end-points `[ax, az, bx, bz, …]` —
 * every pair of consecutive points of which either is lower than
 * {@link WALK_UNDER_CHUTE}. Read off the curve that is built
 * (`chuteCentreLine`, what `SlideRide` sweeps), not the controls it is threaded
 * through, which it sags between.
 */
export function lowChuteSegments(controls: readonly Vector3[]): Float64Array {
  const points = chuteCentreLine(controls);
  const out: number[] = [];
  let previousLow = false;
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i] as Vector3;
    const low = p.y - terrainHeight(p.x, p.z) < WALK_UNDER_CHUTE;
    if (i > 0 && (low || previousLow)) {
      const q = points[i - 1] as Vector3;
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
