import { FLUME_DROP_LANE, FLUME_POOL_TURN, FLUME_STATION_LANE } from './circuit';
import { FLUME_CHANNEL_HALF } from './dimensions';

/**
 * **The splash pool's shape**: a long basin under the foot of the drop, round
 * at the far end where the logs turn for home. A leaf of plain numbers, read
 * by what is drawn, by the logs that wait for a child in it, and by the check.
 */
type P2 = readonly [number, number];

const RIGHT = 2.4;
const BACK = FLUME_DROP_LANE - 2.3;
const FRONT = 2.4;
const OUTLET = -9.4;
const OUTER = FLUME_STATION_LANE + FLUME_CHANNEL_HALF + 0.1;
const FAR = (OUTER - BACK) / 2;

/** Its water's edge, in order round it. */
export const POOL_EDGE: readonly P2[] = /* @__PURE__ */ (() => {
  const out: P2[] = [];
  /** A quarter turn round (x, z), from the bearing `from`, the way `way` says. */
  const corner = (x: number, z: number, r: number, from: number, way: 1 | -1, n = 5): void => {
    for (let i = 0; i <= n; i += 1) {
      const a = ((from + (way * 90 * i) / n) * Math.PI) / 180;
      out.push([x + r * Math.cos(a), z + r * Math.sin(a)]);
    }
  };
  // From the inlet's front side, round by the front, the outlet, the far end and the back.
  corner(RIGHT - 1, FRONT - 1, 1, 0, 1);
  corner(OUTLET + 1.6, FRONT + 1.6, 1.6, 270, -1);
  out.push([OUTLET, OUTER]);
  const n = 22;
  for (let i = 0; i <= n; i += 1) {
    const a = Math.PI / 2 + (Math.PI * i) / n;
    out.push([FLUME_POOL_TURN + FAR * Math.cos(a), (OUTER + BACK) / 2 + FAR * Math.sin(a)]);
  }
  corner(RIGHT - 0.7, BACK + 0.7, 0.7, 270, 1, 3);
  return out;
})();

/** Is the edge from one point to the next open, where a channel comes in or goes out? Returns the open stretch's middle, or null. */
export function poolMouth(a: P2, b: P2): { readonly along: 'x' | 'z'; readonly middle: number } | null {
  if (Math.abs(a[0] - RIGHT) < 1e-6 && Math.abs(b[0] - RIGHT) < 1e-6 && Math.abs(a[1] - b[1]) > 2) return { along: 'z', middle: FLUME_DROP_LANE };
  if (Math.abs(a[0] - OUTLET) < 1e-6 && Math.abs(b[0] - OUTLET) < 1e-6 && Math.abs(a[1] - b[1]) > 2) return { along: 'z', middle: FLUME_STATION_LANE };
  return null;
}
export const POOL_INLET_X = RIGHT;
export const POOL_OUTLET_X = OUTLET;

/** Is (x, z) in the pool? */
export function inPool(x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = POOL_EDGE.length - 1; i < POOL_EDGE.length; j = i, i += 1) {
    const [xi, zi] = POOL_EDGE[i]!;
    const [xj, zj] = POOL_EDGE[j]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
