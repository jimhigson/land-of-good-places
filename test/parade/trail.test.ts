import { describe, expect, it } from 'vitest';
import { PlayerTrail } from '../../src/entities/parade/trail';

/** She walks `points` in 5 cm steps. */
function walked(...points: [number, number][]): PlayerTrail {
  const trail = new PlayerTrail();
  for (let i = 1; i < points.length; i += 1) {
    const [ax, az] = points[i - 1]!;
    const [bx, bz] = points[i]!;
    const steps = Math.round(Math.hypot(bx - ax, bz - az) / 0.05);
    for (let k = 0; k <= steps; k += 1) trail.push(ax + ((bx - ax) * k) / steps, 0, az + ((bz - az) * k) / steps);
  }
  return trail;
}

describe('the bends in the line she walked', () => {
  it('has none on the straight', () => {
    expect(walked([0, 0], [10, 0]).bends(5, 1, 0.12, [], 8)).toBe(0);
  });

  it('takes a corner at the corner', () => {
    const out: number[] = [];
    const count = walked([0, 0], [5, 0], [5, 5]).bends(8, 2, 0.12, out, 8);
    expect(count).toBeGreaterThan(0);
    const nearest = Math.min(...Array.from({ length: count }, (_, i) => Math.hypot(out[i * 2]! - 5, out[i * 2 + 1]!)));
    expect(nearest).toBeLessThan(0.3);
  });

  it('knows where on her latest pass a body stands', () => {
    const trail = walked([0, 0], [10, 0]);
    trail.distanceTo(4, 0.1);
    expect(trail.closestBehind).toBeGreaterThan(5.7);
    expect(trail.closestBehind).toBeLessThan(6.3);
  });
});
