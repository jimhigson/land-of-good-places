import { describe, expect, it } from 'vitest';

import { edgeGap, profileBoundary, REFINE } from '../../src/world/boundary.ts';
import { solverBoundary } from '../../procgen/world/boundarySearch.ts';
import { TAU } from '../../src/core/mathUtils.ts';
import { arcRadius } from '../../src/world/boundaryProfile.ts';
import { edgeCloserThan } from '../../src/world/boundaryEdgeTest.ts';

/**
 * **`profileBoundary`'s distance query, held to brute force.**
 *
 * `distanceToEdge` finds the nearest polygon *vertex* and then does real
 * point-to-segment work on the five segments beside it. That coarse pass used
 * to walk all 512 vertices, and walking them was **80.7% of the whole park
 * solve's CPU** — the rail generator asks this once per sample of every
 * candidate piece. It is a per-cell candidate list now: each grid cell
 * remembers every vertex that could be nearest anywhere inside it, which is
 * provably a superset of the winners, held in ascending index order so a tie
 * breaks the same way.
 *
 * Provably is not measurably, so this measures it, two ways:
 *
 * - against the **full scan**, which must agree **bit for bit** — anything
 *   less and the park a seed builds would quietly differ from the one it built
 *   yesterday;
 * - against **brute force over every segment**, which the file's own comment
 *   has claimed for weeks without a test existing to make it true. That is the
 *   looser clause (the ±2 refinement window is an approximation of its own,
 *   and this records how good it is) but it is the one that would catch a
 *   coarse pass that agrees with a broken full scan.
 *
 * A circle is in the profile list on purpose: every vertex is then equidistant
 * from the centre, which is the case the candidate list cannot usefully narrow
 * and where it must hand back to the full scan rather than get it wrong.
 */

const SAMPLES = 512;

/**
 * The pre-acceleration coarse pass: the nearest vertex by a full scan.
 *
 * `REFINE` is **imported, never re-typed**. A hand-copied `2` here would keep
 * passing the day `boundary.ts` changed its window — both oracles would have
 * moved together and agreed with each other about the wrong thing — which is
 * CLAUDE.md's "two definitions of one thing, kept in step by hand", the most
 * reported bug shape in this repo.
 */
function fullScanDistance(points: readonly (readonly [number, number])[], radii: readonly number[]) {
  const count = points.length;
  const radiusAt = (bearing: number): number => {
    const t = ((bearing % TAU) + TAU) % TAU;
    const scaled = (t / TAU) * count;
    const i = Math.floor(scaled) % count;
    const frac = scaled - Math.floor(scaled);
    const a = radii[i] as number;
    const b = radii[(i + 1) % count] as number;
    return a + (b - a) * frac;
  };
  return (x: number, z: number): number => {
    let coarse = 0;
    let coarseBest = Infinity;
    for (let i = 0; i < count; i += 1) {
      const [px, pz] = points[i] as readonly [number, number];
      const dx = x - px;
      const dz = z - pz;
      const d = dx * dx + dz * dz;
      if (d < coarseBest) {
        coarseBest = d;
        coarse = i;
      }
    }
    let best = Infinity;
    let qx = x;
    let qz = z;
    for (let step = -REFINE; step <= REFINE; step += 1) {
      const i = (((coarse + step) % count) + count) % count;
      const [ax, az] = points[i] as readonly [number, number];
      const [bx, bz] = points[(i + 1) % count] as readonly [number, number];
      const dx = bx - ax;
      const dz = bz - az;
      const lengthSq = dx * dx + dz * dz;
      let t = lengthSq > 0 ? ((x - ax) * dx + (z - az) * dz) / lengthSq : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
      if (d < best) {
        best = d;
        qx = ax + dx * t;
        qz = az + dz * t;
      }
    }
    // Along the ground to the plan-nearest point, by the one owner (`edgeGap`, imported, never re-typed).
    const gap = edgeGap(x, z, qx, qz);
    return Math.hypot(x, z) <= radiusAt(Math.atan2(z, x)) ? gap : -gap;
  };
}

/** Every segment, projected onto properly — no coarse pass at all — then along the ground to the winner. */
function bruteForceDistance(points: readonly (readonly [number, number])[]) {
  const count = points.length;
  return (x: number, z: number): number => {
    let best = Infinity;
    let qx = x;
    let qz = z;
    for (let i = 0; i < count; i += 1) {
      const [ax, az] = points[i] as readonly [number, number];
      const [bx, bz] = points[(i + 1) % count] as readonly [number, number];
      const dx = bx - ax;
      const dz = bz - az;
      const lengthSq = dx * dx + dz * dz;
      let t = lengthSq > 0 ? ((x - ax) * dx + (z - az) * dz) / lengthSq : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
      if (d < best) {
        best = d;
        qx = ax + dx * t;
        qz = az + dz * t;
      }
    }
    return edgeGap(x, z, qx, qz);
  };
}

/** A circle at `kind` 0, then four star profiles of rising eccentricity. */
function profile(kind: number): number[] {
  const radii: number[] = [];
  for (let i = 0; i < SAMPLES; i += 1) {
    const a = (i / SAMPLES) * TAU;
    const wiggle =
      kind === 0
        ? 0
        : 0.08 * kind * Math.sin(2 * a + kind) +
          0.05 * kind * Math.cos(3 * a + 2 * kind) +
          0.03 * kind * Math.sin(5 * a);
    radii.push(80 * (1 + wiggle));
  }
  return radii;
}

/** Inside, across the edge, outside, and the degenerate query at the origin. */
function* queries(): Generator<readonly [number, number]> {
  yield [0, 0];
  for (let ix = -55; ix <= 55; ix += 1) {
    for (let iz = -55; iz <= 55; iz += 1) yield [ix * 2.27, iz * 2.27];
  }
}

describe('profileBoundary.distanceToEdge', () => {
  it('is bit-identical to the full 512-vertex scan it accelerates', () => {
    let checked = 0;
    for (let kind = 0; kind < 5; kind += 1) {
      const radii = profile(kind);
      const boundary = profileBoundary(radii);
      const reference = fullScanDistance(boundary.outline(), radii);
      for (const [x, z] of queries()) {
        checked += 1;
        // Not `toBeCloseTo`: a park is a deterministic function of these
        // doubles, so "close" is a different park.
        expect(boundary.distanceToEdge(x, z)).toBe(reference(x, z));
      }
    }
    process.stderr.write(`boundary distance: ${checked} points agree bit-for-bit with the full scan\n`);
  });

  it('measures true metres along the ground, not plan metres', () => {
    // On a circle the edge is straight out along the bearing, where the true
    // gap is the difference of the two arc radii; the plan gap reads short.
    const boundary = profileBoundary(profile(0));
    const edge = profile(0)[0] as number;
    let worst = 0;
    for (const r of [0, 20, 50, 70, 79]) {
      for (const bearing of [0.3, 1.9, 4.1]) {
        const mine = boundary.distanceToEdge(r * Math.cos(bearing), r * Math.sin(bearing));
        worst = Math.max(worst, Math.abs(mine - (arcRadius(edge) - arcRadius(r))));
      }
    }
    const plan = boundary.distanceToEdge(70, 0);
    process.stderr.write(`boundary distance: true metres to within ${worst.toFixed(6)} m of the arc; 10 m in plan at 70 m out reads ${plan.toFixed(3)} m\n`);
    // 512 chords stand in for the circle: a few millimetres in from its arc.
    expect(worst).toBeLessThan(0.01);
    expect(plan).toBeGreaterThan(10.5);
  });

  it('agrees with brute force over every segment, inside the park', () => {
    let checked = 0;
    let worst = 0;
    for (let kind = 0; kind < 5; kind += 1) {
      const boundary = profileBoundary(profile(kind));
      const brute = bruteForceDistance(boundary.outline());
      for (const [x, z] of queries()) {
        const mine = boundary.distanceToEdge(x, z);
        if (mine <= 0) continue; // outside: the sign is the profile's business, tested above
        checked += 1;
        const apart = Math.abs(mine - brute(x, z));
        if (apart > worst) worst = apart;
      }
    }
    process.stderr.write(
      `boundary distance: ${checked} interior points, worst gap from brute force ${worst.toFixed(6)} m\n`,
    );
    // The ±2 refinement window is the only approximation left. It has never
    // been measured before; 1 cm is a ceiling far above what it does (under a
    // micrometre on these profiles) and far below anything the park asks.
    expect(worst).toBeLessThan(0.01);
  });
});

/**
 * **`edgeCloserThan` is `distanceToEdge(x, z) < margin`, for every input.**
 *
 * The rail generator asks only that boolean, and the fast test decides most
 * queries from a per-cell lower bound without measuring a distance. It must
 * never differ: a single flipped sample rejects or admits a different piece
 * and every park after it is a different park. So it is asked on a fine grid
 * (the origin, inside, across and beyond the edge) and on rings hugging the
 * edge at the margin itself, at margins from negative through zero to well
 * past a cell's width, and compared to the measured answer every time.
 *
 * Proved able to fail (fix/sb-trainsearch, these five profiles): with the
 * shortcut's sign inverted in `boundary.ts`, 195056 of 615760 queries
 * disagree; with the bound taken as the cell centre's own distance (no
 * half-diagonal, no rounding shave), 17810 do; with the certainly-inside
 * radius taken as the largest sample instead of the smallest, 34404 do.
 */
describe('edgeCloserThan', () => {
  it('gives the same boolean as distanceToEdge < margin', () => {
    let checked = 0;
    let disagreements = 0;
    for (let kind = 0; kind < 5; kind += 1) {
      const boundary = profileBoundary(profile(kind));
      const fast = edgeCloserThan(boundary);
      const outline = boundary.outline();
      for (const margin of [-3, -0.5, 0, 0.5, 1.8, 2.4, 6, 15]) {
        const ask = (x: number, z: number): void => {
          checked += 1;
          if (fast(x, z, margin) !== boundary.distanceToEdge(x, z) < margin) disagreements += 1;
        };
        for (const [x, z] of queries()) ask(x, z);
        for (let i = 0; i < outline.length; i += 1) {
          const [vx, vz] = outline[i] as readonly [number, number];
          const r = Math.hypot(vx, vz);
          for (const k of [-margin - 0.01, -margin, -margin + 0.01, margin - 0.01, margin, margin + 0.01]) {
            ask((vx / r) * (r - k), (vz / r) * (r - k));
          }
        }
      }
    }
    process.stderr.write(`edgeCloserThan: ${checked} queries, ${disagreements} disagree with distanceToEdge < margin\n`);
    expect(disagreements).toBe(0);
    expect(checked).toBeGreaterThan(500000);
  });
});

/**
 * **The same promise for `solverBoundary`'s fast test**, whose distance is a
 * formula over two interpolated tables rather than a geometric distance, so
 * its bracket is a different argument (`solverCloserThan` in `boundary.ts`).
 * Asked the same way: a grid through the origin cell, inside, across and
 * beyond the edge, and rings hugging the edge at the margin itself.
 *
 * Proved able to fail (fix/sb-trainsearch2, these five profiles): the lower
 * bound taken from the cell's nearest point instead of its farthest, 26561 of
 * 615760 disagree; the upper bound from the farthest instead of the nearest,
 * 23184; the sample range not widened past the corners' own indices, 3337.
 */
describe('edgeCloserThan on solverBoundary', () => {
  it('gives the same boolean as distanceToEdge < margin', () => {
    let checked = 0;
    let disagreements = 0;
    for (let kind = 0; kind < 5; kind += 1) {
      const exact = profileBoundary(profile(kind));
      const boundary = solverBoundary(exact);
      const fast = edgeCloserThan(boundary);
      const outline = exact.outline();
      for (const margin of [-3, -0.5, 0, 0.5, 1.8, 2.4, 6, 15]) {
        const ask = (x: number, z: number): void => {
          checked += 1;
          if (fast(x, z, margin) !== boundary.distanceToEdge(x, z) < margin) disagreements += 1;
        };
        for (const [x, z] of queries()) ask(x, z);
        for (let i = 0; i < outline.length; i += 1) {
          const [vx, vz] = outline[i] as readonly [number, number];
          const r = Math.hypot(vx, vz);
          for (const k of [-margin - 0.01, -margin, -margin + 0.01, margin - 0.01, margin, margin + 0.01]) {
            ask((vx / r) * (r - k), (vz / r) * (r - k));
          }
        }
      }
    }
    process.stderr.write(`edgeCloserThan (solver view): ${checked} queries, ${disagreements} disagree\n`);
    expect(disagreements).toBe(0);
    expect(checked).toBeGreaterThan(500000);
  });
});
