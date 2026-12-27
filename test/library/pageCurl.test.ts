import { describe, expect, it } from 'vitest';
import { tangentRange, writeLeaf, type LeafGrid } from '../../src/world/library/reader/pageCurl.ts';

/**
 * **Does a turning page behave like paper?** (#717)
 *
 * `pageCurl.ts` claims three things about every frame of a turn, and a page
 * that broke any of them would look wrong in a way no screenshot reliably
 * catches — a stretch of a few percent, a corner dipping a millimetre into the
 * stack it is turning over. So they are measured here, on the positions the
 * reader actually writes into its mesh, at many points through the turn.
 */

const GRID: LeafGrid = { columns: 28, rows: 10, width: 0.45, height: 0.6 };
const Z_RIGHT = 0.02;
const Z_LEFT = 0.015;

function leafAt(t: number): Float32Array {
  const out = new Float32Array((GRID.columns + 1) * (GRID.rows + 1) * 3);
  writeLeaf(t, GRID, { z: Z_RIGHT }, { z: Z_LEFT }, out);
  return out;
}

function vertex(leaf: Float32Array, ix: number, iy: number): [number, number, number] {
  const i = (iy * (GRID.columns + 1) + ix) * 3;
  return [leaf[i] ?? NaN, leaf[i + 1] ?? NaN, leaf[i + 2] ?? NaN];
}

const STEPS = Array.from({ length: 41 }, (_, i) => i / 40);

describe('a turning page', () => {
  it('lies flat on the right at the start and flat on the left at the end', () => {
    const start = leafAt(0);
    const end = leafAt(1);
    for (let iy = 0; iy <= GRID.rows; iy += 1) {
      for (let ix = 0; ix <= GRID.columns; ix += 1) {
        const s = (ix / GRID.columns) * GRID.width;
        const [x0, , z0] = vertex(start, ix, iy);
        const [x1, , z1] = vertex(end, ix, iy);
        expect(x0, `start x at column ${ix}`).toBeCloseTo(s, 6);
        expect(z0, `start z at column ${ix}`).toBeCloseTo(Z_RIGHT, 6);
        expect(x1, `end x at column ${ix}`).toBeCloseTo(-s, 6);
        expect(z1, `end z at column ${ix}`).toBeCloseTo(Z_LEFT, 6);
      }
    }
  });

  it('never stretches: every row stays exactly one page wide, all the way through', () => {
    let worst = 0;
    for (const t of STEPS) {
      const leaf = leafAt(t);
      for (let iy = 0; iy <= GRID.rows; iy += 1) {
        let length = 0;
        for (let ix = 0; ix < GRID.columns; ix += 1) {
          const [ax, ay, az] = vertex(leaf, ix, iy);
          const [bx, by, bz] = vertex(leaf, ix + 1, iy);
          length += Math.hypot(bx - ax, by - ay, bz - az);
        }
        worst = Math.max(worst, Math.abs(length - GRID.width) / GRID.width);
      }
    }
    // Real numbers, not a NaN that compares false to everything.
    expect(Number.isFinite(worst)).toBe(true);
    expect(worst, `worst row stretch ${(worst * 100).toFixed(4)}%`).toBeLessThan(1e-5);
  });

  it('never dips below the paper it is turning over', () => {
    let lowest = Infinity;
    for (const t of STEPS) {
      const leaf = leafAt(t);
      for (let i = 2; i < leaf.length; i += 3) lowest = Math.min(lowest, leaf[i] ?? NaN);
      const { min, max } = tangentRange(t);
      expect(min, `tangent at t=${t}`).toBeGreaterThanOrEqual(0);
      expect(max, `tangent at t=${t}`).toBeLessThanOrEqual(Math.PI);
    }
    expect(lowest).toBeGreaterThanOrEqual(Math.min(Z_LEFT, Z_RIGHT) - 1e-9);
  });

  it('never goes through the page in the air before it, a tenth of a turn ahead', () => {
    // Along the ray out from the spine at each angle, the one ahead is always past the one behind it.
    let least = Infinity;
    for (const t of STEPS.filter((each) => each >= 0.02 && each <= 0.88)) {
      const [behind, ahead] = [leafAt(t), leafAt(t + 0.1)];
      for (const iy of [0, GRID.rows / 2, GRID.rows]) {
        for (let ix = 4; ix <= GRID.columns; ix += 1) {
          const [bx, , bz] = vertex(behind, ix, iy);
          const [ax, , az] = vertex(ahead, ix, iy);
          least = Math.min(least, Math.atan2(az - Z_LEFT, ax) - Math.atan2(bz - Z_LEFT, bx));
        }
      }
    }
    expect(least).toBeGreaterThan(0);
  });

  it('really curls mid-turn, and lifts the bottom corner first', () => {
    // A rigid swing would leave the fore-edge on the straight line through the
    // spine; paper bends away from it. Measured at the quarter turn.
    const leaf = leafAt(0.25);
    const [sx, , sz] = vertex(leaf, 1, GRID.rows);
    const [ex, , ez] = vertex(leaf, GRID.columns, GRID.rows);
    const spineAngle = Math.atan2(sz - Z_RIGHT, sx);
    const edgeAngle = Math.atan2(ez - Z_RIGHT, ex);
    expect(edgeAngle - spineAngle, 'the fore-edge leads the spine by a real bend').toBeGreaterThan(0.3);
    const [, , bottomZ] = vertex(leaf, GRID.columns, GRID.rows);
    const [, , topZ] = vertex(leaf, GRID.columns, 0);
    expect(bottomZ, 'the bottom corner is higher than the top one').toBeGreaterThan(topZ);
  });

  it('bends without stretching when only its corner is lifted, on either side, and stays above the paper', () => {
    for (const [t, base] of [[0, Z_RIGHT], [1, Z_LEFT]] as const) {
      const flat = leafAt(t);
      const leaf = new Float32Array(flat.length);
      writeLeaf(t, GRID, { z: Z_RIGHT }, { z: Z_LEFT }, leaf, 1);
      const [, , corner] = vertex(leaf, GRID.columns, GRID.rows);
      expect(corner, 'the corner is well off the paper').toBeGreaterThan(base + 0.03);
      let longest = 0;
      let shortest = Infinity;
      for (let iy = 0; iy <= GRID.rows; iy += 1) {
        for (let ix = 0; ix < GRID.columns; ix += 1) {
          const [ax, ay, az] = vertex(leaf, ix, iy);
          const [bx, by, bz] = vertex(leaf, ix + 1, iy);
          const length = Math.hypot(bx - ax, by - ay, bz - az) / (GRID.width / GRID.columns);
          longest = Math.max(longest, length);
          shortest = Math.min(shortest, length);
          expect(bz).toBeGreaterThanOrEqual(base - 1e-7);
        }
      }
      expect(longest).toBeLessThan(1.001);
      // A straight edge across a bend is a little shorter than the paper.
      expect(shortest).toBeGreaterThan(0.99);
    }
  });

  it('lies along sloping boards and bends into the spine at rest, never stretching on its way between them', () => {
    const right = { z: Z_RIGHT, slope: -0.02, dip: 0.01 };
    const left = { z: Z_LEFT, slope: 0.15, dip: 0.01 };
    const at = (t: number): Float32Array => {
      const out = new Float32Array((GRID.columns + 1) * (GRID.rows + 1) * 3);
      writeLeaf(t, GRID, right, left, out);
      return out;
    };
    for (const [t, side, rest] of [[0, 1, right], [1, -1, left]] as const) {
      const leaf = at(t);
      expect(vertex(leaf, 0, 5)[2]).toBeCloseTo(rest.z - rest.dip, 6);
      const [x, , z] = vertex(leaf, GRID.columns, 5);
      expect(x).toBeCloseTo(side * GRID.width * Math.cos(rest.slope), 5);
      expect(z).toBeCloseTo(rest.z - GRID.width * Math.sin(rest.slope), 5);
    }
    for (const t of STEPS) {
      const out = new Float32Array((GRID.columns + 1) * (GRID.rows + 1) * 3);
      writeLeaf(t, GRID, { z: right.z, slope: right.slope }, { z: left.z, slope: left.slope }, out);
      let length = 0;
      for (let ix = 0; ix < GRID.columns; ix += 1) {
        const [a, b] = [vertex(out, ix, 5), vertex(out, ix + 1, 5)];
        length += Math.hypot(a[0] - b[0], a[2] - b[2]);
      }
      expect(length, `at t=${t}`).toBeCloseTo(GRID.width, 5);
    }
  });
});
