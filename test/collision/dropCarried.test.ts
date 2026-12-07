import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../../src/world/Collision.ts';
import type { ParkBoundary } from '../../src/world/boundary.ts';
import { BUILDING_STEP_UP, GROUND_SPHERE_RADIUS, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { yAtRadius } from '../../src/world/terrain.ts';
import { stepCeilingAt } from '../../src/world/building/stepReach.ts';
import { dropWedges, feetSampler } from '../../src/world/standing.ts';

/**
 * **A drop she does not fit is judged at her height where the push puts her**
 * (#842, seed 2's Bluebell Halt, check:solids clause 13).
 *
 * `dropWedges` stands her body on the ground below and lets `resolve` push it
 * about, frame after frame, to see whether it settles clear. On the sphere a
 * push of `s` towards the rim lowers the ground under her by `s · tan θ`. Kept
 * as the `y` asked where she began, her feet floated that much over the ground
 * she was pushed onto, and every top round her stood that much lower over
 * them. Seed 2: off a carriage's far side, 68 m out, its floor pushed her
 * 0.58 m out into the slot before the line's fence; the fence, 0.70 m over the
 * ground there, read 0.56 m over her floating feet — a step, holding nobody —
 * so the drop was let her, and she stood in the slot wedged 0.26 m deep until
 * the wedge rescue put her back on the platform.
 *
 * Here, 68 m out along +x: a carriage's floor, {@link FLOOR} m over the ground,
 * in her inner side by {@link INTO}; beyond its face a slot {@link SLOT} m
 * wide, under her 1.24 m; then a fence {@link FENCE} m over the ground — more
 * than a step, so it holds her. Its control: the same fence, past a slot she
 * fits.
 */

const R = GROUND_SPHERE_RADIUS;
const X0 = 68;
/** How far the carriage's floor is into her inner side, metres: the push. */
const INTO = 0.5;
/** The carriage floor's top over the ground, radially: over her step, so it pushes. */
const FLOOR = 1;
/** The slot between the carriage's face and the fence, metres. */
const SLOT = 1;
/** The fence's top over the ground, radially: over her step. */
const FENCE = 0.7;
const FENCE_HALF = 0.05;

function boundless(): CollisionWorld {
  const world = new CollisionWorld();
  const edge: ParkBoundary = {
    contains: () => true,
    distanceToEdge: () => 1e6,
    area: Infinity,
    perimeter: Infinity,
    maxRadius: 1e6,
    extent: { minX: -1e6, maxX: 1e6, minZ: -1e6, maxZ: 1e6 },
    outline: () => [],
  };
  world.setPlayBounds(edge);
  return world;
}

/** Does stepping down at `X0` wedge her, with this slot and this fence? */
function wedges(slot: number, fence: number): boolean {
  const world = boundless();
  const face = X0 - PLAYER_RADIUS + INTO;
  const carriageX = face - 1;
  world.addBox(carriageX, 0, 1, 3, 0, 0, yAtRadius(carriageX, 0, R + FLOOR), false, true);
  // The line's fence is a capsule, as the park's is, so the carriage — a box —
  // is the last to push her, as at the halt.
  const fenceX = face + slot + FENCE_HALF;
  world.addWall(fenceX, -5, fenceX, 5, FENCE_HALF, yAtRadius(fenceX, 0, R + fence), true, true);
  // Her feet, as `Player` hands them: where a push out of the carriage ends
  // is asked of them (`landsBeside`).
  const feet = feetSampler((x, z) => yAtRadius(x, z, R), world);
  return dropWedges(world, X0, 0, yAtRadius(X0, 0, R), yAtRadius(X0, 0, R), feet);
}

describe('a drop judged at her height where the push puts her', () => {
  it('the case is the one asked: read from her feet as asked where she began, the fence is a step where the push puts her', () => {
    const feet = yAtRadius(X0, 0, R);
    const pushed = X0 + INTO;
    const fenceTop = yAtRadius(pushed, 0, R + FENCE);
    // Her feet carried there: the fence stands over her reach, and holds her…
    expect(fenceTop).toBeGreaterThan(stepCeilingAt(pushed, 0, yAtRadius(pushed, 0, R)));
    // …but from the `y` her feet were asked at, it is within her reach.
    expect(fenceTop).toBeLessThan(stepCeilingAt(pushed, 0, feet));
    process.stderr.write(`dropCarried: pushed ${INTO} m out at ${X0} m, the fence ${(fenceTop - yAtRadius(pushed, 0, R)).toFixed(3)} m over her carried feet, ${(fenceTop - feet).toFixed(3)} m over her feet as asked; her step ${BUILDING_STEP_UP} m\n`);
  });

  it('a slot narrower than she is, with a fence over her step, is a drop she does not take', () => {
    expect(wedges(SLOT, FENCE)).toBe(true);
  });

  it('control: a slot she fits is a drop she takes', () => {
    expect(wedges(1.4, FENCE)).toBe(false);
  });
});
