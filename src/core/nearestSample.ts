/**
 * **Nearest of a fixed line of points, without looking at them all.**
 *
 * The park asks "where along this track am I?" hundreds of thousands of times
 * while it is built, and each answer used to be a scan of every sample: 1.8 s
 * of the 5.4 s blank screen in front of a deep link (27 Dec 2026) was one such
 * scan. The points of a track lie along a line, so {@link BLOCK} neighbours
 * share one small circle, and a block whose circle is further off than a point
 * already found cannot hold a nearer one.
 *
 * **The answer is the full scan's, bit for bit**: the same subtraction and the
 * same sum for every point it does look at, and the first index of the nearest
 * on a tie. A block is only passed over when it is further by more than any
 * rounding. `check:start-work` holds it to that against the full scan.
 */

/** Points to a circle: near the square root of a track's 720 to 2048 samples. */
const BLOCK = 32;

export class NearestSample {
  /** Points looked at since the page loaded, over every line: `check:start-work` counts them. */
  static looked = 0;

  private readonly xs: Float64Array;
  private readonly zs: Float64Array;
  private readonly middleX: Float64Array;
  private readonly middleZ: Float64Array;
  private readonly radius: Float64Array;

  constructor(xs: ArrayLike<number>, zs: ArrayLike<number>) {
    this.xs = Float64Array.from(xs);
    this.zs = Float64Array.from(zs);
    const blocks = Math.ceil(this.xs.length / BLOCK);
    this.middleX = new Float64Array(blocks);
    this.middleZ = new Float64Array(blocks);
    this.radius = new Float64Array(blocks);
    for (let b = 0; b < blocks; b += 1) {
      const from = b * BLOCK;
      const to = Math.min(this.xs.length, from + BLOCK);
      let x = 0;
      let z = 0;
      for (let i = from; i < to; i += 1) {
        x += this.xs[i]!;
        z += this.zs[i]!;
      }
      x /= to - from;
      z /= to - from;
      let radius = 0;
      for (let i = from; i < to; i += 1) radius = Math.max(radius, Math.hypot(this.xs[i]! - x, this.zs[i]! - z));
      this.middleX[b] = x;
      this.middleZ[b] = z;
      this.radius[b] = radius;
    }
  }

  /** The index of the point nearest `(x, z)`, the first of them on a tie; 0 of no points. */
  indexOf(x: number, z: number): number {
    const { xs, zs, middleX, middleZ, radius } = this;
    // Nothing beyond this can win: the nearest circle's middle, and right across it.
    let bound = Infinity;
    for (let b = 0; b < radius.length; b += 1) {
      const dx = middleX[b]! - x;
      const dz = middleZ[b]! - z;
      const furthest = Math.sqrt(dx * dx + dz * dz) + radius[b]!;
      if (furthest < bound) bound = furthest;
    }
    bound += 1e-6;
    let best = 0;
    let bestGap = Infinity;
    for (let b = 0; b < radius.length; b += 1) {
      const mx = middleX[b]! - x;
      const mz = middleZ[b]! - z;
      const reach = bound + radius[b]!;
      if (mx * mx + mz * mz > reach * reach) continue;
      const from = b * BLOCK;
      const to = Math.min(xs.length, from + BLOCK);
      NearestSample.looked += to - from;
      for (let i = from; i < to; i += 1) {
        const dx = xs[i]! - x;
        const dz = zs[i]! - z;
        const gap = dx * dx + dz * dz;
        if (gap < bestGap) {
          bestGap = gap;
          best = i;
        }
      }
      const found = Math.sqrt(bestGap) + 1e-6;
      if (found < bound) bound = found;
    }
    return best;
  }
}
