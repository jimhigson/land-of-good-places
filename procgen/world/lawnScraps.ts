import { PATH_KERB_OVERHANG, PLAYER_RADIUS } from '../../src/core/constants';
import { distanceToPath, type PavedScrap } from '../../src/world/pathGraph';
import { GARDEN_PLAY_BOUNDARY } from '../../src/world/boundary';

/** How finely the lawn is read, metres. */
const CELL = 0.2;

/**
 * **Scraps of lawn: grass with paving all round it, and no room in it for a
 * child to stand off the paving.** Jim, 29 Dec 2026, of the arcade's corner,
 * where a short cut left a tiny square of grass in the middle of the path. Each
 * is paved over by one disc, which takes in the whole of it and otherwise lies
 * on paving. Read once the last street is down and before anything is planted,
 * so there is never anything on one.
 *
 * A slit between two paths is paved by a few small discs along it instead. One
 * so long that {@link SLIT_DISCS} do not cover it, or where a disc would bulge
 * past the paths' kerbs, is left, and counted in `slits`.
 *
 * `kept`: the width of the smallest enclosed lawn left as it is, metres.
 */
export function lawnScraps(): { fills: PavedScrap[]; kept: number; slits: number } {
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
    const xs = patch.map((k) => at(k % side));
    const zs = patch.map((k) => at((k / side) | 0));
    const [x, z] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
    // Out to the paving's own edge, under the kerb.
    const radius = Math.max(...patch.map((_, i) => Math.hypot(xs[i]! - x, zs[i]! - z))) + CELL + PATH_KERB_OVERHANG;
    const rim = Array.from({ length: 64 }, (_, i) => (i * Math.PI) / 32);
    if (rim.every((a) => distanceToPath(x + Math.cos(a) * radius, z + Math.sin(a) * radius) < CELL)) fills.push({ x, z, radius });
    else {
      const along = slitDiscs(patch.map((k) => [at(k % side), at((k / side) | 0)] as const), grass);
      if (along) fills.push(...along);
      else slits += 1;
    }
  }
  return { fills, kept, slits };
}

/** The most discs one slit is paved with. */
const SLIT_DISCS = 8;

/** Discs that take in all of a slit's `cells` and lie on paving otherwise, or null. `grass`: how far a spot is from the kerbs. */
function slitDiscs(cells: readonly (readonly [number, number])[], grass: (x: number, z: number) => number): PavedScrap[] | null {
  let bare = [...cells];
  const discs: PavedScrap[] = [];
  while (bare.length > 0) {
    if (discs.length === SLIT_DISCS) return null;
    // The disc that takes in the most of what is left, of those that stay on the paving all round.
    let best: { readonly disc: PavedScrap; readonly left: (readonly [number, number])[] } | null = null;
    for (const [x, z] of bare) {
      for (const over of [1, 0.6, 0.3]) {
        const radius = Math.max(0, grass(x, z)) + PATH_KERB_OVERHANG + CELL + over;
        const bulges = Array.from({ length: 32 }, (_, i) => (i * Math.PI) / 16).some((a) => {
          const [px, pz] = [x + Math.cos(a) * radius, z + Math.sin(a) * radius];
          // On the slit's own kerbs, which run on past its grass where the two paths close, is on paving.
          return grass(px, pz) > CELL - PATH_KERB_OVERHANG && !cells.some(([cx, cz]) => Math.hypot(cx - px, cz - pz) < CELL + 2 * PATH_KERB_OVERHANG);
        });
        if (bulges) continue;
        const left = bare.filter(([cx, cz]) => Math.hypot(cx - x, cz - z) > radius - PATH_KERB_OVERHANG);
        if (!best || left.length < best.left.length) best = { disc: { x, z, radius }, left };
        break;
      }
    }
    if (!best) return null;
    discs.push(best.disc);
    bare = best.left;
  }
  return discs;
}
