import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { CollisionWorld } from '../../src/world/Collision.ts';
import type { ParkBoundary } from '../../src/world/boundary.ts';
import { GROUND_SPHERE_RADIUS, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { planetRadiusAt, yAtRadius } from '../../src/world/terrain.ts';
import { carryReference, stepCeilingAt } from '../../src/world/building/stepReach.ts';

/**
 * **A step's reach goes with her when a push moves her** (#842, seed 14's
 * wooden wall at (-55.1, -8.9), check:solids clause 9).
 *
 * `resolve` asks the step's reach once, where it begins, and a push can then
 * move her. On the sphere the reach is a distance from the planet's centre, so
 * a push of `s` towards the middle stands it `s · tan θ` higher in `y`. Kept as
 * the `y` it was asked at, a top within her step where the push put her went
 * solid with her inside it. On seed 14 that pushed her out along the face of a
 * wall 0.587 m over where she met it, to where it stands 0.5905 m, and she was
 * hopped over a step.
 *
 * Here a post on her outer side pushes her 0.2 m in, 55 m out, where that is
 * 0.05 m of `y`. A box she is walking into stands on her inner side. Its top,
 * a radius as every outdoor top is, is 0.025 m under her reach: a step. Read
 * where the push put her, against the reach's `y` where she began, it stood
 * 0.026 m over it. Its control: a top 0.03 m over her reach still pushes her
 * out.
 */

const R = GROUND_SPHERE_RADIUS;
const X0 = 55;
const PUSH = 0.2;
const POST_RADIUS = 0.3;
const BOX_HALF = 1;
const INTO_BOX = 0.1;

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

/**
 * Where `resolve` leaves her, pushed by the post into a box whose top is
 * `overReach` over her reach, radially; and that top's `y` where the push puts
 * her, against the reach's `y` where she began.
 */
function pushedIntoStep(overReach: number): { x: number; z: number; reachYHere: number; reachYThere: number; topYThere: number } {
  const feet = yAtRadius(X0, 0, R);
  const step = (x: number, z: number): number => stepCeilingAt(x, z, carryReference(X0, 0, feet, x, z));
  const reachRadius = planetRadiusAt(X0, step(X0, 0), 0);
  const boxX = X0 - PLAYER_RADIUS - BOX_HALF + INTO_BOX;
  const world = boundless();
  // The post: no top to step onto, overlapping her outer side by PUSH.
  world.addCircle(X0 + PLAYER_RADIUS + POST_RADIUS - PUSH, 0, POST_RADIUS);
  // The box she is walking into, on her inner side, wide enough to stand on.
  world.addBox(boxX, 0, BOX_HALF, BOX_HALF, 0, 0, yAtRadius(boxX, 0, reachRadius + overReach), false, true);
  const position = new Vector3(X0, feet, 0);
  world.resolve(position, PLAYER_RADIUS, 0, Infinity, step, KID_HEIGHT, feet);
  return { x: position.x, z: position.z, reachYHere: step(X0, 0), reachYThere: step(X0 - PUSH, 0), topYThere: yAtRadius(X0 - PUSH, 0, reachRadius + overReach) };
}

describe('a step reach, carried where a push moves her', () => {
  it('the case is the one asked: read across the two columns, the step-high top stood over the reach', () => {
    const at = pushedIntoStep(-0.025);
    // The push of 0.2 m in, 55 m out, is 0.05 m of `y`…
    expect(at.reachYThere - at.reachYHere).toBeGreaterThan(0.045);
    expect(at.reachYThere - at.reachYHere).toBeLessThan(0.055);
    // …so the top, a step where she is pushed to, stood over the reach as it was asked.
    expect(at.topYThere - at.reachYHere).toBeGreaterThan(0.02);
  });

  it('a top within her reach stays a step after the push: only the post moves her', () => {
    const at = pushedIntoStep(-0.025);
    process.stderr.write(`stepReachCarried: top 0.025 m under her reach, ${(at.topYThere - at.reachYHere).toFixed(4)} m over the reach's y where she began; she ends ${(at.x - (X0 - PUSH)).toFixed(6)} m from where the post alone puts her\n`);
    expect(Math.abs(at.x - (X0 - PUSH))).toBeLessThan(1e-6);
    expect(Math.abs(at.z)).toBeLessThan(1e-9);
  });

  it('control: a top over her reach is a side, and pushes her out', () => {
    const at = pushedIntoStep(0.03);
    process.stderr.write(`stepReachCarried: control, top 0.03 m over her reach; she ends ${(at.x - (X0 - PUSH)).toFixed(4)} m from where the post alone puts her\n`);
    expect(at.x - (X0 - PUSH)).toBeGreaterThan(0.05);
  });
});
