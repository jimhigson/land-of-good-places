/**
 * **Where a path's middle, its edge and the grass are, measured apart from the
 * router** (#1090): on a raster of the drawn paving much finer than `NavGrid`'s
 * lattice, with the exact distance from every point to the nearest ground that
 * is not paved. The router works both out its own way on its own half-metre
 * cells, so the two agree only if it is right.
 *
 * Middle: at least half its path's half width from that ground (Jim's *"central
 * 50% of the path"*). The path is the one whose centreline is nearest; on the
 * plaza, which has none, the widest path's half width stands in.
 */
import { MAIN_LOOP_WIDTH } from '../../src/core/constants.ts';
import { forEachPavedDisc, PATH_MIDDLE_SHARE } from '../../src/world/paving.ts';

/** The raster's pitch, metres: a quarter of the lattice's. */
const PITCH = 0.125;

export const GRASS = 0;
export const EDGE = 1;
export const MIDDLE = 2;

export interface PathZones {
  readonly side: number;
  readonly origin: number;
  readonly cell: number;
  readonly zone: Uint8Array;
}

/** One line of the exact squared distance transform (Felzenszwalb and Huttenlocher's lower envelope), in cells. */
function transformLine(f: Float64Array, n: number, out: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q += 1) {
    let s = 0;
    for (;;) {
      const p = v[k]!;
      s = (f[q]! + q * q - (f[p]! + p * p)) / (2 * q - 2 * p);
      if (s > z[k]!) break;
      k -= 1;
    }
    k += 1;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q += 1) {
    while (z[k + 1]! < q) k += 1;
    const p = v[k]!;
    out[q] = (q - p) * (q - p) + f[p]!;
  }
}

/** Reads the paving as it is published now. */
export function pathZones(): PathZones {
  let reach = 0;
  forEachPavedDisc((x, z, r) => {
    reach = Math.max(reach, Math.abs(x) + r, Math.abs(z) + r);
  });
  const side = Math.ceil(((reach + 1) * 2) / PITCH);
  const origin = (-side / 2) * PITCH + PITCH / 2;
  /** The half width of the path whose centreline is nearest, by how far that is. */
  const half = new Float32Array(side * side);
  const nearest = new Float32Array(side * side).fill(Infinity);
  const far = new Float64Array(side * side);
  forEachPavedDisc((x, z, r) => {
    const wide = r > MAIN_LOOP_WIDTH / 2 + 1e-6;
    for (let cz = Math.ceil((z - r - origin) / PITCH); cz <= (z + r - origin) / PITCH; cz += 1) {
      for (let cx = Math.ceil((x - r - origin) / PITCH); cx <= (x + r - origin) / PITCH; cx += 1) {
        const d = Math.hypot(origin + cx * PITCH - x, origin + cz * PITCH - z);
        if (d > r) continue;
        const cell = cz * side + cx;
        far[cell] = 1e12;
        // The plaza is nobody's path: any path over it is nearer.
        const rank = wide ? 1e6 + d : d;
        if (rank >= nearest[cell]!) continue;
        nearest[cell] = rank;
        half[cell] = Math.min(r, MAIN_LOOP_WIDTH / 2);
      }
    }
  });
  const f = new Float64Array(side);
  const out = new Float64Array(side);
  const v = new Int32Array(side);
  const z = new Float64Array(side + 1);
  for (let cz = 0; cz < side; cz += 1) {
    for (let cx = 0; cx < side; cx += 1) f[cx] = far[cz * side + cx]!;
    transformLine(f, side, out, v, z);
    for (let cx = 0; cx < side; cx += 1) far[cz * side + cx] = out[cx]!;
  }
  for (let cx = 0; cx < side; cx += 1) {
    for (let cz = 0; cz < side; cz += 1) f[cz] = far[cz * side + cx]!;
    transformLine(f, side, out, v, z);
    for (let cz = 0; cz < side; cz += 1) far[cz * side + cx] = out[cz]!;
  }
  const zone = new Uint8Array(side * side);
  for (let cell = 0; cell < zone.length; cell += 1) {
    if (far[cell] === 0) continue;
    zone[cell] = Math.sqrt(far[cell]!) * PITCH >= half[cell]! * PATH_MIDDLE_SHARE ? MIDDLE : EDGE;
  }
  return { side, origin, cell: PITCH, zone };
}

export function zoneAt(zones: PathZones, x: number, z: number): number {
  const cx = Math.round((x - zones.origin) / zones.cell);
  const cz = Math.round((z - zones.origin) / zones.cell);
  if (cx < 0 || cz < 0 || cx >= zones.side || cz >= zones.side) return GRASS;
  return zones.zone[cz * zones.side + cx] ?? GRASS;
}

/** The share of all these walks' length in each zone, and that length in metres. */
export function zoneShares(zones: PathZones, paths: readonly (readonly (readonly [number, number])[])[]): { middle: number; edge: number; grass: number; metres: number } {
  const metres = [0, 0, 0];
  for (const path of paths) {
    for (let i = 1; i < path.length; i += 1) {
      const [ax, az] = path[i - 1]!;
      const [bx, bz] = path[i]!;
      const length = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.ceil(length / 0.1));
      for (let s = 0; s < steps; s += 1) {
        const t = (s + 0.5) / steps;
        const zone = zoneAt(zones, ax + (bx - ax) * t, az + (bz - az) * t);
        metres[zone] = metres[zone]! + length / steps;
      }
    }
  }
  const total = metres[0]! + metres[1]! + metres[2]!;
  const share = (n: number): number => (total > 0 ? metres[n]! / total : 0);
  return { middle: share(MIDDLE), edge: share(EDGE), grass: share(GRASS), metres: total };
}
