import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { profileBoundary, REFINE, type GardenBoundary } from '../../src/world/boundary.ts';
import { solverBoundary } from '../../procgen/world/boundarySearch.ts';
import { TAU } from '../../src/core/mathUtils.ts';
import { edgeCloserThan } from '../../src/world/boundaryEdgeTest.ts';
import { PLANET_RADIUS } from '../../src/world/geo/Geo.ts';
import { angleToSegmentUnits } from '../../src/world/geo/geodesic.ts';
import { arcFromCentre, directionOf, parkPoint, type ParkPoint } from '../../src/world/geo/parkPoint.ts';

/**
 * **`profileBoundary`'s distance query, on the sphere, held to brute force.**
 *
 * The park's edge is a ring of park points (radii are walks from the centre),
 * and `distanceToEdgeAt` is metres along the ground. It finds the nearest
 * polygon *vertex* and then does real point-to-arc work on the five segments
 * beside it. That coarse pass used to walk all 512 vertices, and walking them
 * was **80.7% of the whole park solve's CPU** — the rail generator asks this
 * once per sample of every candidate piece. It is a per-cell candidate list:
 * each cell of a grid cut in the chart remembers every vertex that could be
 * nearest *along the ground* anywhere inside it. The chart reads long, so the
 * cell keeps a vertex unless even `sin Θ / Θ` of its chart distance is too far.
 *
 * Provably is not measurably, so this measures it, two ways:
 *
 * - against the **full scan** in the same metric, which must agree **bit for
 *   bit** — anything less and the grid has dropped a winner;
 * - against **brute force over every segment**, the looser clause (the ±2
 *   refinement window is an approximation of its own, and this records how
 *   good it is) but the one that would catch a coarse pass that agrees with a
 *   broken full scan.
 *
 * And a control: the chart's own nearest vertex is **not** the ground's
 * nearest everywhere, so an oracle in chart metres would be a different
 * instrument — this counts where they part.
 *
 * A circle is in the profile list on purpose: every vertex is then equidistant
 * from the centre, which is the case the candidate list cannot usefully narrow
 * and where it must hand back to the full scan rather than get it wrong.
 */

const SAMPLES = 512;
const R = PLANET_RADIUS;

function units(boundary: GardenBoundary): Vector3[] {
  return boundary.outlineAt().map((p) => directionOf(p, new Vector3()));
}

/**
 * The pre-acceleration coarse pass, along the ground: the nearest vertex by a
 * full scan, then the same `REFINE` window. `REFINE` is **imported, never
 * re-typed** — a hand-copied `2` would keep passing the day `boundary.ts`
 * changed its window.
 */
function fullScanDistance(boundary: GardenBoundary) {
  const vertex = units(boundary);
  const count = vertex.length;
  const q = new Vector3();
  return (p: ParkPoint): number => {
    directionOf(p, q);
    let coarse = 0;
    let coarseBest = -Infinity;
    for (let i = 0; i < count; i += 1) {
      const d = q.dot(vertex[i] as Vector3);
      if (d > coarseBest) {
        coarseBest = d;
        coarse = i;
      }
    }
    let best = Infinity;
    for (let step = -REFINE; step <= REFINE; step += 1) {
      const i = (((coarse + step) % count) + count) % count;
      const d = angleToSegmentUnits(q, vertex[i] as Vector3, vertex[(i + 1) % count] as Vector3);
      if (d < best) best = d;
    }
    best *= R;
    return boundary.containsAt(p) ? best : -best;
  };
}

/** Every segment, measured along the ground — no coarse pass at all. */
function bruteForceDistance(boundary: GardenBoundary) {
  const vertex = units(boundary);
  const count = vertex.length;
  const q = new Vector3();
  return (p: ParkPoint): number => {
    directionOf(p, q);
    let best = Infinity;
    for (let i = 0; i < count; i += 1) {
      const d = angleToSegmentUnits(q, vertex[i] as Vector3, vertex[(i + 1) % count] as Vector3);
      if (d < best) best = d;
    }
    return best * R;
  };
}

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

/** Park points on a chart grid over the whole park and past it, plus the centre. */
function* queries(): Generator<ParkPoint> {
  yield parkPoint(0, 0);
  for (let ix = -55; ix <= 55; ix += 1) {
    for (let iz = -55; iz <= 55; iz += 1) yield parkPoint(ix * 2.27, iz * 2.27);
  }
}

describe('profileBoundary.distanceToEdgeAt', () => {
  it('is bit-identical to the full 512-vertex scan it accelerates', () => {
    let checked = 0;
    for (let kind = 0; kind < 5; kind += 1) {
      const boundary = profileBoundary(profile(kind));
      const reference = fullScanDistance(boundary);
      for (const p of queries()) {
        checked += 1;
        expect(boundary.distanceToEdgeAt(p)).toBe(reference(p));
      }
    }
    process.stderr.write(`boundary distance: ${checked} points agree bit-for-bit with the full scan\n`);
  });

  it('agrees with brute force over every segment, inside the park', () => {
    let checked = 0;
    let worst = 0;
    for (let kind = 0; kind < 5; kind += 1) {
      const boundary = profileBoundary(profile(kind));
      const brute = bruteForceDistance(boundary);
      for (const p of queries()) {
        const mine = boundary.distanceToEdgeAt(p);
        if (mine <= 0) continue; // outside: the sign is the profile's business
        checked += 1;
        const apart = Math.abs(mine - brute(p));
        if (apart > worst) worst = apart;
      }
    }
    process.stderr.write(`boundary distance: ${checked} interior points, worst gap from brute force ${worst.toFixed(6)} m\n`);
    expect(checked).toBeGreaterThan(15000);
    expect(worst).toBeLessThan(0.01);
  });

  it('control: the chart\'s nearest vertex is not the ground\'s nearest everywhere', () => {
    let parted = 0;
    for (let kind = 1; kind < 5; kind += 1) {
      const boundary = profileBoundary(profile(kind));
      const outline = boundary.outlineAt();
      const vertex = units(boundary);
      const q = new Vector3();
      for (const p of queries()) {
        directionOf(p, q);
        let chart = 0;
        let chartBest = Infinity;
        let ground = 0;
        let groundBest = -Infinity;
        for (let i = 0; i < outline.length; i += 1) {
          const v = outline[i] as ParkPoint;
          // flat-ok: the control's whole point is the chart's own (wrong) metric
          const d = (p.parkX - v.parkX) ** 2 + (p.parkZ - v.parkZ) ** 2;
          if (d < chartBest) {
            chartBest = d;
            chart = i;
          }
          const g = q.dot(vertex[i] as Vector3);
          if (g > groundBest) {
            groundBest = g;
            ground = i;
          }
        }
        if (chart !== ground) parted += 1;
      }
    }
    process.stderr.write(`boundary distance control: chart and ground disagree on the nearest vertex at ${parted} points\n`);
    expect(parted).toBeGreaterThan(100);
  });

  it('encloses its area on the ground, not on the chart', () => {
    for (let kind = 0; kind < 5; kind += 1) {
      const radii = profile(kind);
      const boundary = profileBoundary(radii);
      // A wedge of walk r holds R²(1 − cos(r/R)) dθ of the sphere.
      let integral = 0;
      let plane = 0;
      for (const r of radii) {
        integral += R * R * (1 - Math.cos(r / R)) * (TAU / radii.length);
        plane += 0.5 * r * r * (TAU / radii.length);
      }
      expect(Math.abs(boundary.area - integral) / integral).toBeLessThan(1e-4);
      // control: the chart's area — what the plane formula gives — is a different number
      expect((plane - boundary.area) / boundary.area).toBeGreaterThan(0.01);
    }
  });

  it('signs by its own profile', () => {
    for (let kind = 0; kind < 5; kind += 1) {
      const boundary = profileBoundary(profile(kind));
      for (const p of queries()) {
        const inside = arcFromCentre(p) <= boundary.radiusAtAngle(Math.atan2(p.parkZ, p.parkX));
        expect(boundary.containsAt(p)).toBe(inside);
        expect(boundary.distanceToEdgeAt(p) >= 0).toBe(inside);
      }
    }
  });
});

describe('closerThanAt', () => {
  it('gives the same boolean as distanceToEdgeAt < margin', () => {
    let checked = 0;
    let disagreements = 0;
    for (let kind = 0; kind < 5; kind += 1) {
      const boundary = profileBoundary(profile(kind));
      const radii = profile(kind);
      for (const margin of [-3, -0.5, 0, 0.5, 1.8, 2.4, 6, 15]) {
        const ask = (p: ParkPoint): void => {
          checked += 1;
          if (boundary.closerThanAt(p, margin) !== boundary.distanceToEdgeAt(p) < margin) disagreements += 1;
        };
        for (const p of queries()) ask(p);
        // Hard by the edge, either side of the margin: along each vertex's own ray.
        for (let i = 0; i < radii.length; i += 1) {
          const angle = (i / radii.length) * TAU;
          const r = radii[i] as number;
          for (const k of [-margin - 0.01, -margin, -margin + 0.01, margin - 0.01, margin, margin + 0.01]) {
            ask(parkPoint(Math.cos(angle) * (r - k), Math.sin(angle) * (r - k)));
          }
        }
      }
    }
    process.stderr.write(`closerThanAt: ${checked} queries, ${disagreements} disagree with distanceToEdgeAt < margin\n`);
    expect(disagreements).toBe(0);
    expect(checked).toBeGreaterThan(500000);
  });
});

describe('edgeCloserThan on the world-column face', () => {
  it('gives the same boolean as distanceToEdge < margin', () => {
    let checked = 0;
    let disagreements = 0;
    for (let kind = 0; kind < 5; kind += 1) {
      const boundary = profileBoundary(profile(kind));
      const fast = edgeCloserThan(boundary);
      for (const margin of [-3, 0, 1.8, 6]) {
        for (let ix = -40; ix <= 40; ix += 1) {
          for (let iz = -40; iz <= 40; iz += 1) {
            checked += 1;
            const x = ix * 2.6;
            const z = iz * 2.6;
            if (fast(x, z, margin) !== boundary.distanceToEdge(x, z) < margin) disagreements += 1;
          }
        }
      }
    }
    process.stderr.write(`edgeCloserThan (columns): ${checked} queries, ${disagreements} disagree\n`);
    expect(disagreements).toBe(0);
  });
});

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
        for (let ix = -55; ix <= 55; ix += 1) {
          for (let iz = -55; iz <= 55; iz += 1) ask(ix * 2.27, iz * 2.27);
        }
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
