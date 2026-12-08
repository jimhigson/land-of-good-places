import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { GROUND_SPHERE_RADIUS } from '../../src/core/constants';
import { upAt } from '../../src/world/terrain';
import { altitudeOver, bench, depthInto, groundAt, herBody, plantBox, stand, walk } from './physicsBench';

/**
 * **Off a carriage's far side, 68 m out, into a slot she does not fit**
 * (#842, seed 2's Bluebell Halt; on her body — #891).
 *
 * Seed 2: off a carriage's far side, 68 m out, where the planet leans 18
 * degrees, its floor pushed her out into the slot before the line's fence; the
 * fence, 0.70 m over the ground there, read 0.56 m over her feet — a step,
 * holding nobody — so the drop was let her, and she stood in the slot wedged
 * 0.26 m deep until the wedge rescue put her back on the platform. On the old
 * engine this was a question of which `y` the push was judged at
 * (`dropWedges`); her body has no such judging, it is a capsule swept along
 * her walk, so what is left to ask is the outcome.
 *
 * Here, 68 m out along +x, her walk: a carriage's floor {@link FLOOR} m over
 * the ground, standing on the planet's own up as the park's solids do; beyond
 * its face a slot {@link SLOT} m wide, under her 1.24 m; then a fence that
 * holds her. She walks off the floor's edge at the slot. She stays up on the
 * floor, is never in anything, and walks back. Its control: the same fence
 * past a slot she fits, which she walks down into. The same scene on the flat
 * at the origin is `refusedDrop.test.ts`'s ledge.
 *
 * **The fence is {@link FENCE} m, not seed 2's 0.70 m, and that is deliberate.**
 * Seed 2's fence is lower than the floor she walks off, so her body bridges the
 * slot, steps down onto it and walks on over it; and from the slot floor a
 * 0.70 m fence is walked up onto, which is `scripts/measure-hop-clearance.mts`'s
 * open finding (her body walks onto walls 0.645–0.805 m with no jump, on the
 * planet's up), not something this file may paper over by asserting round it.
 * A fence taller than the floor is one nothing can step onto, so what is left
 * is what this guards: where she cannot stand she is not left.
 */

const R = GROUND_SPHERE_RADIUS;
/** Where the carriage's floor is centred, plan x. */
const FLOOR_X = 66.5;
const FLOOR_HALF = 1;
/** The carriage floor's top over the ground, along its up: over her step, so it pushes. */
const FLOOR = 1;
/** The slot between the carriage's face and the fence, metres. */
const SLOT = 1;
/** The fence's top over the ground, along its up: higher than the floor, so no step reaches it. */
const FENCE = 2;
const FENCE_HALF = 0.05;
const SPEED = 4;

/** Plan x of the point `arc` metres along the ground from plan `x`, outward. */
function along(x: number, arc: number): number {
  return R * Math.sin(Math.asin(x / R) + arc / R);
}

interface Walk {
  /** How high her feet were over the ground where she ended, metres. */
  altitude: number;
  /** How far past the floor's face her middle was at the end (plan, positive: off it). */
  pastFace: number;
  /** The deepest she was into anything over the whole walk out and back, metres. */
  inside: number;
  /** Where walking back ended her: plan x. */
  backX: number;
}

function walkOffCarriage(slot: number): Walk {
  const { physics } = bench();
  plantBox(physics, FLOOR_X, 0, { halfX: FLOOR_HALF, halfZ: 2, height: FLOOR }, 'carriage floor');
  const fenceX = along(FLOOR_X, FLOOR_HALF + slot + FENCE_HALF);
  plantBox(physics, fenceX, 0, { halfX: FENCE_HALF, halfZ: 5, height: FENCE }, 'fence');
  const her = herBody(physics);
  // On the floor's top, a skin up, at its middle.
  const up = upAt(FLOOR_X, groundAt(FLOOR_X, 0), 0, new Vector3());
  const top = new Vector3(FLOOR_X, groundAt(FLOOR_X, 0), 0).addScaledVector(up, FLOOR + 0.02);
  stand(physics, her, top.x, top.y, top.z);
  expect(her.grounded).toBe(true);
  const faceX = along(FLOOR_X, FLOOR_HALF);
  let inside = 0;
  const watch = (): void => {
    inside = Math.max(inside, depthInto(physics, her));
  };
  walk(physics, her, 1, 0, SPEED, 1.5, watch);
  const end = { altitude: altitudeOver(her.feet.x, her.feet.y, her.feet.z), pastFace: her.feet.x - faceX };
  walk(physics, her, -1, 0, SPEED, 1.5, watch);
  return { ...end, inside, backX: her.feet.x };
}

describe('off a carriage\'s far side at 68 m, into a slot narrower than she is', () => {
  it('she stays up on the floor, is never in anything, and walks back off it', () => {
    const walked = walkOffCarriage(SLOT);
    process.stderr.write(
      `dropCarried: slot ${SLOT} m, ${FLOOR_X} m out: she ends ${walked.altitude.toFixed(3)} m over the ground ` +
        `(floor ${FLOOR}), ${walked.pastFace.toFixed(3)} m past the floor's face; deepest into anything ${walked.inside.toFixed(4)} m; ` +
        `walking back she ends at x ${walked.backX.toFixed(2)}\n`,
    );
    expect(walked.altitude).toBeGreaterThan(FLOOR - 0.2);
    expect(walked.inside).toBeLessThan(0.005);
    expect(walked.backX).toBeLessThan(FLOOR_X);
  });

  it('control: a slot she fits, the same walk takes her down into', () => {
    const walked = walkOffCarriage(1.5);
    process.stderr.write(`dropCarried: control, slot 1.5 m: she ends ${walked.altitude.toFixed(3)} m over the ground, ${walked.pastFace.toFixed(3)} m past the face\n`);
    expect(walked.altitude).toBeLessThan(0.1);
    expect(walked.pastFace).toBeGreaterThan(0.3);
    expect(walked.inside).toBeLessThan(0.005);
  });
});
