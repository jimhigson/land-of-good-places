import { describe, expect, it } from 'vitest';
import { PerspectiveCamera } from 'three';

import {
  HORIZON_GROUND_CHECKED_M,
  HORIZON_GROUND_TOP_M,
  HORIZON_OCCLUDER_RADIUS,
  HORIZON_SPHERE_MARGIN_M,
  horizonHides,
  noteHorizonView,
  setHorizonGround,
} from '../../src/world/horizonCull.ts';
import { PLANET_CENTRE_WORLD_Y } from '../../src/world/geo/Geo.ts';
import { groundRadiusAt } from '../../src/world/terrain.ts';
import { BALL_PIT_DEPTH } from '../../src/world/building/ballPitSize.ts';

/**
 * **`horizonHides` held to brute force.** The test it makes is a closed form —
 * a sphere wholly past the plane of the horizon circle, wholly inside the
 * camera's tangent cone, and wholly over the drawn ground — and a closed form
 * can be wrong in a way that only shows when a child walks over the hill. So:
 *
 * - **Sound**: every sphere it calls hidden is sampled (its top, its rim, its
 *   centre, points on it) and every sample's sightline from the camera is
 *   shown to enter the occluding ball, **and to enter it under the drawn
 *   ground** — the ball is only an idea, and past the terrain's rim there is
 *   sky, not grass. One sample that misses either would be something drawn
 *   missing.
 * - **Not vacuous**: over the same random draw it must hide most of the points
 *   brute force says are hidden with room to spare, or a test that never
 *   hides anything would pass the first clause.
 * - **The ball is under the ground**: the drawn ground, sampled across the
 *   whole disc it is drawn over, never dips below the occluder, nor does the
 *   ball pit's floor scooped under it.
 */

/** Deterministic LCG, so a failure is the same failure next time. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const R = HORIZON_OCCLUDER_RADIUS;
/**
 * The drawn ground's rim, as `Game` passes it (`terrainEdgeRadius()`, the
 * solved park's widest plus its apron: about 128 m on park 5). Read off a
 * park it would need one loaded; the maths does not care which park, so it is
 * held to a narrow, a typical and a wide rim instead.
 */
const EDGES = [100, 130, 165] as const;
let EDGE: number = EDGES[1];

/**
 * Where the segment from `c` to `p` first enters the occluding ball (strictly
 * inside), or null if it never does.
 */
function entryIntoBall(c: readonly number[], p: readonly number[]): number[] | null {
  const cx = c[0]!, cy = c[1]! - PLANET_CENTRE_WORLD_Y, cz = c[2]!;
  const dx = p[0]! - c[0]!, dy = p[1]! - c[1]!, dz = p[2]! - c[2]!;
  const a = dx * dx + dy * dy + dz * dz;
  const b = 2 * (cx * dx + cy * dy + cz * dz);
  const k = cx * cx + cy * cy + cz * cz - R * R;
  const disc = b * b - 4 * a * k;
  if (disc <= 0) return null;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  if (t < 0 || t > 1) return null;
  return [c[0]! + dx * t, c[1]! + dy * t, c[2]! + dz * t];
}

/** Whether the drawn ground lies over `q` (a point on the ball): the column through it from the planet's centre meets the terrain disc. */
function underDrawnGround(q: readonly number[]): boolean {
  const up = q[1]! - PLANET_CENTRE_WORLD_Y;
  if (up <= 0) return false;
  // The terrain's rim stands at horizontal radius EDGE on the sphere; compare angles from the axis.
  const rimUp = Math.sqrt(groundRadiusAt(EDGE, 0) ** 2 - EDGE * EDGE);
  return Math.hypot(q[0]!, q[2]!) / up <= EDGE / rimUp;
}

/**
 * The point `lift` above the planet's sphere whose foot — its column down to
 * the sphere — stands at horizontal `(x, z)`, as the terrain's vertices are
 * laid out (`Garden.ts`: rings of horizontal radius, out to the rim).
 */
function standing(x: number, z: number, lift: number): number[] {
  const surface = 220;
  const up = Math.sqrt(surface * surface - x * x - z * z);
  const k = (surface + lift) / surface;
  return [x * k, up * k + PLANET_CENTRE_WORLD_Y, z * k];
}

/** A camera `altitude` above the planet's sphere, its foot at horizontal `(x, z)`. */
function cameraAt(x: number, z: number, altitude: number): { camera: PerspectiveCamera; at: number[] } {
  const at = standing(x, z, altitude);
  const camera = new PerspectiveCamera();
  camera.position.set(at[0]!, at[1]!, at[2]!);
  camera.updateMatrixWorld();
  return { camera, at };
}

/** Uniform in a disc of `radius` round the park's middle. */
function inDisc(next: () => number, radius: number): [number, number] {
  const r = Math.sqrt(next()) * radius;
  const a = next() * Math.PI * 2;
  return [Math.cos(a) * r, Math.sin(a) * r];
}

describe('horizonHides', () => {
  it('hides nothing a sightline can reach, and most of what none can', () => {
    const next = random(19_12_2026);
    let calledHidden = 0;
    let samplesChecked = 0;
    let bruteHidden = 0;
    let bruteHiddenCaught = 0;
    for (let trial = 0; trial < 1500; trial += 1) {
      EDGE = EDGES[trial % EDGES.length]!;
      setHorizonGround(EDGE);
      // Cameras over the park (and some past its rim, which must hide nothing),
      // from a child's eye to far above the ferris wheel.
      const [camX, camZ] = inDisc(next, Math.min(EDGE * 1.4, 215));
      const altitude = 0.5 + next() ** 2 * 300;
      const { camera, at } = cameraAt(camX, camZ, altitude);
      noteHorizonView(camera);
      for (let s = 0; s < 60; s += 1) {
        // A sphere somewhere round the park — most on it, some past its rim.
        const [gx, gz] = inDisc(next, Math.min(EDGE * 1.6, 215));
        const lift = next() * 30;
        const radius = 0.05 + next() ** 2 * 25;
        const centre = standing(gx, gz, lift + radius);
        if (horizonHides(centre[0]!, centre[1]!, centre[2]!, radius)) {
          calledHidden += 1;
          // Its centre, the six poles of its sphere (the top among them), and a
          // scatter of points on its surface — every one behind drawn ground.
          const padded = radius + HORIZON_SPHERE_MARGIN_M;
          const points: number[][] = [centre];
          for (const [ax, ay, az] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
            points.push([centre[0]! + ax! * padded, centre[1]! + ay! * padded, centre[2]! + az! * padded]);
          }
          for (let k = 0; k < 24; k += 1) {
            const u = next() * 2 - 1;
            const phi = next() * Math.PI * 2;
            const ring = Math.sqrt(1 - u * u);
            points.push([centre[0]! + ring * Math.cos(phi) * padded, centre[1]! + u * padded, centre[2]! + ring * Math.sin(phi) * padded]);
          }
          for (const p of points) {
            samplesChecked += 1;
            const entry = entryIntoBall(at, p);
            const where = `a sphere at (${centre.map((v) => v.toFixed(2)).join(', ')}) r ${radius.toFixed(2)} from a camera at (${at.map((v) => v.toFixed(2)).join(', ')})`;
            if (!entry) {
              throw new Error(`horizonHides hid ${where}, but (${p.map((v) => v.toFixed(2)).join(', ')}) on it is in plain sight`);
            }
            if (!underDrawnGround(entry)) {
              throw new Error(
                `horizonHides hid ${where}, but the sightline to (${p.map((v) => v.toFixed(2)).join(', ')}) enters the ball at ` +
                  `(${entry.map((v) => v.toFixed(2)).join(', ')}), past the drawn ground's rim, where there is only sky`,
              );
            }
          }
        }
        // Completeness, on points (a radius-0 sphere) over the drawn ground,
        // seen from a camera over it and above its highest (from lower, a
        // sightline need not cross it, and nothing is culled by design): one
        // brute force hides under drawn ground even raised two metres, so it
        // is hidden with room to spare.
        if (Math.hypot(camX, camZ) > EDGE - 4 || Math.hypot(gx, gz) > EDGE - 4 || altitude <= HORIZON_GROUND_TOP_M + 0.05) continue;
        const raised = standing(gx, gz, lift + radius + 2);
        const entry = entryIntoBall(at, raised);
        if (entry && underDrawnGround(entry) && at[1]! - PLANET_CENTRE_WORLD_Y > 0) {
          bruteHidden += 1;
          if (horizonHides(centre[0]!, centre[1]!, centre[2]!, 0)) bruteHiddenCaught += 1;
        }
      }
    }
    process.stderr.write(
      `horizonHides: ${calledHidden} spheres hidden, ${samplesChecked} points on them all behind drawn ground ` +
        `(rims ${EDGES.join(', ')} m); ${bruteHiddenCaught} of ${bruteHidden} points brute force hides were hidden\n`,
    );
    expect(calledHidden).toBeGreaterThan(1000);
    expect(bruteHiddenCaught / bruteHidden).toBeGreaterThan(0.9);
  });

  it('hides nothing from a camera past the drawn ground, or under it', () => {
    EDGE = 130;
    setHorizonGround(EDGE);
    const behind = standing(-60, 0, 1);
    // Past the rim, high: the park's far side is behind the ball, but the
    // sightline would enter it where no ground is drawn.
    noteHorizonView(cameraAt(EDGE + 20, 0, 40).camera);
    expect(horizonHides(behind[0]!, behind[1]!, behind[2]!, 0.1)).toBe(false);
    // Over the park, but no higher than the ground's waves reach.
    noteHorizonView(cameraAt(60, 0, 0.3).camera);
    expect(horizonHides(behind[0]!, behind[1]!, behind[2]!, 0.1)).toBe(false);
    // Control: the same point from a camera over the park, a few metres up, is hidden.
    noteHorizonView(cameraAt(60, 0, 3).camera);
    expect(horizonHides(behind[0]!, behind[1]!, behind[2]!, 0.1)).toBe(true);
  });
});

describe('the occluding ball', () => {
  it('is under the drawn ground everywhere it is trusted to be drawn, the ball pit floor included', () => {
    const reach = HORIZON_GROUND_CHECKED_M;
    let lowest = Infinity;
    let where = '';
    for (let x = -reach; x <= reach; x += 1.5) {
      for (let z = -reach; z <= reach; z += 1.5) {
        if (Math.hypot(x, z) > reach) continue;
        const r = groundRadiusAt(x, z);
        if (r < lowest) {
          lowest = r;
          where = `(${x}, ${z})`;
        }
      }
    }
    process.stderr.write(
      `occluding ball: radius ${R}, the drawn ground's lowest ${lowest.toFixed(3)} at ${where}, out to ${reach} m from the axis; ` +
        `less the ball pit's ${BALL_PIT_DEPTH} m, ${(lowest - BALL_PIT_DEPTH).toFixed(3)}\n`,
    );
    expect(lowest - BALL_PIT_DEPTH - R).toBeGreaterThan(0.2);
  });
});
