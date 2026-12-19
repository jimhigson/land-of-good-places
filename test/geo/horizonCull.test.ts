import { describe, expect, it } from 'vitest';
import { PerspectiveCamera } from 'three';

import { HORIZON_OCCLUDER_RADIUS, HORIZON_SPHERE_MARGIN_M, horizonHides, noteHorizonView } from '../../src/world/horizonCull.ts';
import { PLANET_CENTRE_WORLD_Y } from '../../src/world/geo/Geo.ts';
import { groundRadiusAt } from '../../src/world/terrain.ts';

/**
 * **`horizonHides` held to brute force.** The test it makes is a closed form —
 * a sphere wholly past the plane of the horizon circle and wholly inside the
 * camera's tangent cone — and a closed form can be wrong in a way that only
 * shows when a child walks over the hill. So:
 *
 * - **Sound**: every sphere it calls hidden is sampled (its top, its rim, its
 *   centre, points through it) and every sample's sightline from the camera is
 *   shown to pass through the occluding ball. One sample that clears the ball
 *   would be something drawn missing.
 * - **Not vacuous**: over the same random draw it must hide most of the points
 *   brute force says are hidden with room to spare, or a test that never
 *   hides anything would pass the first clause.
 * - **The ball is under the ground**: the drawn ground, sampled across and
 *   past the park, never dips below the occluder, so a sightline grazing a
 *   hollow cannot see what the ball says it cannot.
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

/** Whether the segment from `c` to `p` passes through the occluding ball (strictly inside). */
function segmentHitsBall(c: readonly number[], p: readonly number[]): boolean {
  const cx = c[0]!, cy = c[1]! - PLANET_CENTRE_WORLD_Y, cz = c[2]!;
  const dx = p[0]! - c[0]!, dy = p[1]! - c[1]!, dz = p[2]! - c[2]!;
  const len2 = dx * dx + dy * dy + dz * dz;
  const t = Math.max(0, Math.min(1, -(cx * dx + cy * dy + cz * dz) / len2));
  const qx = cx + dx * t, qy = cy + dy * t, qz = cz + dz * t;
  return qx * qx + qy * qy + qz * qz < R * R;
}

/** A camera `altitude` above the planet's surface over `(x, z)`. */
function cameraAt(x: number, z: number, altitude: number): { camera: PerspectiveCamera; at: number[] } {
  const surface = 220;
  const len = Math.hypot(x, surface, z);
  const r = surface + altitude;
  const at = [(x / len) * r, (surface / len) * r + PLANET_CENTRE_WORLD_Y, (z / len) * r];
  const camera = new PerspectiveCamera();
  camera.position.set(at[0]!, at[1]!, at[2]!);
  camera.updateMatrixWorld();
  return { camera, at };
}

describe('horizonHides', () => {
  it('hides nothing a sightline can reach, and most of what none can', () => {
    const next = random(19_12_2026);
    let calledHidden = 0;
    let samplesChecked = 0;
    let bruteHidden = 0;
    let bruteHiddenCaught = 0;
    for (let trial = 0; trial < 400; trial += 1) {
      const { camera, at } = cameraAt((next() - 0.5) * 240, (next() - 0.5) * 240, 0.5 + next() ** 2 * 300);
      noteHorizonView(camera);
      for (let s = 0; s < 60; s += 1) {
        // A sphere somewhere round the park, standing on or above the ground.
        const gx = (next() - 0.5) * 700;
        const gz = (next() - 0.5) * 700;
        const lift = next() * 30;
        const radius = 0.05 + next() ** 2 * 25;
        const len = Math.hypot(gx, 220, gz);
        const rr = 220 + lift + radius;
        const centre = [(gx / len) * rr, (220 / len) * rr + PLANET_CENTRE_WORLD_Y, (gz / len) * rr];
        if (horizonHides(centre[0]!, centre[1]!, centre[2]!, radius)) {
          calledHidden += 1;
          // Its centre, the six poles of its sphere (the top among them), and a
          // scatter of points on its surface — all must be behind the ball.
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
            if (!segmentHitsBall(at, p)) {
              throw new Error(
                `horizonHides hid a sphere at (${centre.map((v) => v.toFixed(2)).join(', ')}) r ${radius.toFixed(2)} ` +
                  `from a camera at (${at.map((v) => v.toFixed(2)).join(', ')}), but (${p.map((v) => v.toFixed(2)).join(', ')}) on it is in plain sight`,
              );
            }
          }
        }
        // Completeness, on points (a radius-0 sphere): one that brute force
        // hides even raised two metres, so it is hidden with room to spare.
        const len2 = Math.hypot(centre[0]!, centre[1]! - PLANET_CENTRE_WORLD_Y, centre[2]!);
        const k = (len2 + 2) / len2;
        const raised = [centre[0]! * k, (centre[1]! - PLANET_CENTRE_WORLD_Y) * k + PLANET_CENTRE_WORLD_Y, centre[2]! * k];
        if (segmentHitsBall(at, raised)) {
          bruteHidden += 1;
          if (horizonHides(centre[0]!, centre[1]!, centre[2]!, 0)) bruteHiddenCaught += 1;
        }
      }
    }
    process.stderr.write(
      `horizonHides: ${calledHidden} spheres hidden, ${samplesChecked} points on them all behind the ball; ` +
        `${bruteHiddenCaught} of ${bruteHidden} points brute force hides were hidden\n`,
    );
    expect(calledHidden).toBeGreaterThan(1000);
    expect(bruteHiddenCaught / bruteHidden).toBeGreaterThan(0.9);
  });

  it('hides nothing from a camera inside the ball', () => {
    const { camera } = cameraAt(0, 0, -5);
    noteHorizonView(camera);
    expect(horizonHides(0, -100, 150, 0.1)).toBe(false);
  });
});

describe('the occluding ball', () => {
  it('is under the drawn ground everywhere a sightline can graze it', () => {
    let lowest = Infinity;
    let where = '';
    for (let x = -200; x <= 200; x += 1.5) {
      for (let z = -200; z <= 200; z += 1.5) {
        if (Math.hypot(x, z) > 200) continue;
        const r = groundRadiusAt(x, z);
        if (r < lowest) {
          lowest = r;
          where = `(${x}, ${z})`;
        }
      }
    }
    process.stderr.write(`occluding ball: radius ${R}, the ground's lowest ${lowest.toFixed(3)} at ${where}\n`);
    expect(lowest - R).toBeGreaterThan(0.5);
  });
});
