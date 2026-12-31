import { PATH_KERB_OVERHANG, PLAYER_RADIUS } from '../../src/core/constants';
import { distanceToPath, type PavedScrap } from '../../src/world/pathGraph';
import { GARDEN_PLAY_BOUNDARY } from '../../src/world/boundary';

/** How finely the lawn is read, metres. */
const CELL = 0.2;

type Spot = readonly [number, number];

/** Does something built stand here? */
type SolidAt = (x: number, z: number) => boolean;

/** The most discs one scrap is worth. */
const MOST_DISCS = 6;

/**
 * Discs that take in the whole of a scrap, kerbs and all, and otherwise lie on
 * paving, clear of everything built; the fewest a greedy choice finds, or null.
 */
function coverOf(patch: readonly Spot[], solidAt: SolidAt): PavedScrap[] | null {
  const rim = Array.from({ length: 32 }, (_, i) => (i * Math.PI) / 16);
  const inPatch = (x: number, z: number): boolean => patch.some(([px, pz]) => Math.hypot(px - x, pz - z) < CELL);
  // Its own kerb falls on paint too, or its rim would bulge past a path's edge into the kerb there.
  const roomy = (x: number, z: number, radius: number): boolean =>
    rim.every((a) =>
      [radius, radius + PATH_KERB_OVERHANG].every((far) => {
        const [rx, rz] = [x + Math.cos(a) * far, z + Math.sin(a) * far];
        return (distanceToPath(rx, rz) <= PATH_KERB_OVERHANG || inPatch(rx, rz)) && !solidAt(rx, rz);
      }),
    );
  const xs = patch.map(([x]) => x);
  const zs = patch.map(([, z]) => z);
  const middle: Spot = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
  const sized = [middle, ...patch].flatMap(([x, z]) => {
    let radius = 0;
    while (radius < 4 && roomy(x, z, radius + CELL)) radius += CELL;
    return radius > 0 ? [{ x, z, radius }] : [];
  });
  const under = CELL + PATH_KERB_OVERHANG;
  let left = [...patch];
  const discs: PavedScrap[] = [];
  while (left.length > 0 && discs.length < MOST_DISCS) {
    const takes = (disc: PavedScrap): Spot[] => left.filter(([x, z]) => Math.hypot(x - disc.x, z - disc.z) <= disc.radius - under);
    const best = sized.reduce<{ disc: PavedScrap; got: number } | null>((b, disc) => {
      const got = takes(disc).length;
      return got > (b?.got ?? 0) ? { disc, got } : b;
    }, null);
    if (!best) return null;
    const got = new Set(takes(best.disc));
    // No larger than it needs to be.
    const radius = Math.max(...[...got].map(([x, z]) => Math.hypot(x - best.disc.x, z - best.disc.z))) + under;
    discs.push({ ...best.disc, radius });
    left = left.filter((spot) => !got.has(spot));
  }
  return left.length === 0 ? discs : null;
}

/**
 * **Scraps of lawn: grass with paving all round it, and no room in it for a
 * child to stand off the paving.** Jim, 29 Dec 2026, of the arcade's corner,
 * where a short cut left a tiny square of grass in the middle of the path. Each
 * is paved over by a disc or a few, which take in the whole of it and otherwise
 * lie on paving. Read once the last street is down and before anything is planted,
 * so there is never anything on one.
 *
 * A slit between two paths laid side by side is not one: discs along it would
 * bulge past the paths' kerbs. It is left, and counted in `slits`.
 *
 * Nor is one with a booth or a building in it: nothing is paved under those.
 *
 * `kept`: the width of the smallest enclosed lawn left as it is, metres.
 */
export function lawnScraps(solidAt: SolidAt): { fills: PavedScrap[]; kept: number; slits: number } {
  const reach = GARDEN_PLAY_BOUNDARY.maxRadius + 2;
  const side = Math.ceil((reach * 2) / CELL);
  const at = (i: number): number => -reach + i * CELL;
  const grass = (x: number, z: number): number => distanceToPath(x, z) - PATH_KERB_OVERHANG;
  const lawn = new Uint8Array(side * side);
  for (let k = 0; k < lawn.length; k += 1) lawn[k] = grass(at(k % side), at((k / side) | 0)) > 0 ? 1 : 0;
  const fills: PavedScrap[] = [];
  let kept = Infinity;
  let slits = 0;
  for (let start = 0; start < lawn.length; start += 1) {
    if (lawn[start] !== 1) continue;
    const patch = [start];
    lawn[start] = 2;
    let open = false;
    for (let i = 0; i < patch.length; i += 1) {
      const [cx, cz] = [patch[i]! % side, (patch[i]! / side) | 0];
      for (let dz = -1; dz <= 1; dz += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const [nx, nz] = [cx + dx, cz + dz];
          if (nx < 0 || nz < 0 || nx >= side || nz >= side) {
            open = true;
            continue;
          }
          const n = nz * side + nx;
          if (lawn[n] !== 1) continue;
          lawn[n] = 2;
          patch.push(n);
        }
      }
    }
    if (open) continue;
    // The roomiest spot, walked up to from the roomiest cell.
    let best = { x: 0, z: 0, room: -Infinity };
    const look = (x: number, z: number): void => {
      const room = grass(x, z);
      if (room > best.room) best = { x, z, room };
    };
    for (const k of patch) look(at(k % side), at((k / side) | 0));
    for (let step = CELL / 2; step > 0.005; step /= 2) {
      const { x, z } = best;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) look(x + dx * step, z + dz * step);
    }
    if (best.room >= PLAYER_RADIUS) {
      kept = Math.min(kept, best.room * 2);
      continue;
    }
    const discs = coverOf(patch.map((k): Spot => [at(k % side), at((k / side) | 0)]), solidAt);
    if (discs) fills.push(...discs);
    else slits += 1;
  }
  return { fills, kept, slits };
}
