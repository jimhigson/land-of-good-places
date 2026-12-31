import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { PLANET_CENTRE, RadialRamp } from '../../scripts/lib/radialRamp.mts';
import { Physics } from '../../src/physics/Physics.ts';
import { MAX_FRAME_DELTA, PLAYER_MAX_SPEED, PLAYER_RADIUS, PLAYER_SPRINT_MULTIPLIER } from '../../src/core/constants.ts';
import { GROUND_SPHERE_RADIUS } from '../../src/world/parkSize.ts';
import { terrainHeight } from '../../src/world/terrain.ts';
import { frame, herBody, stand } from './physicsBench.ts';

/**
 * **Down a stair's slope with her shoulder to a wall, she stays on it.**
 *
 * Each frame she is put back down onto what is under her
 * (`CharacterBody.snapDown`). Pressed to a wall that leans the least bit
 * against her up, as every wall does that is not under her own up, the way
 * down met the wall's side before the slope and was refused for it: she left
 * the Rollercoaster's stairs at a run, and went over their rail (31 Dec 2026).
 *
 * The slope is those stairs' own, 0.22 in 0.32; the wall is a slab down its
 * side whose face leans a little out from her, not at all, and a little over her.
 */
const SLOPE = 0.22 / 0.32;
/** Her feet over the slope when stood on it: her skin, and her rounded bottom on its grade, 0.13 m. */
const ON_IT = 0.2;

describe('down a slope with her shoulder to a wall', () => {
  for (const lean of [-0.02, -0.004, -0.0005, 0, 0.0005, 0.004, 0.02]) {
    it(`stays on the slope, the wall leaning ${lean} rad`, () => {
      const left: string[] = [];
      let frames = 0;
      let pressed = 0;
      for (const dt of [1 / 120, 1 / 60, 1 / 30, MAX_FRAME_DELTA]) {
        for (const across of [0.4, 0.9, 2]) {
          const physics = new Physics();
          const hill = GROUND_SPHERE_RADIUS - new Vector3(0, terrainHeight(0, 0), 0).distanceTo(PLANET_CENTRE);
          const ramp = new RadialRamp({ x0: 0, rise: -SLOPE, length: 14, clearance: hill, halfWidth: 4, thickness: 0.3 });
          ramp.build(physics);
          const [face, thick] = [1.5, 0.1];
          const turn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), lean);
          const middle = new Vector3(0, 0, face + thick).applyQuaternion(turn);
          physics.addStatic(physics.R.ColliderDesc.cuboid(30, 30, thick).setTranslation(middle.x, middle.y, middle.z).setRotation(turn), 'wall');
          physics.stepWorld();
          const body = herBody(physics);
          const start = ramp.surface(ramp.angleAlong(1), 0.5, -0.02);
          stand(physics, body, start.x, start.y, start.z, 0.5, dt);
          const speed = PLAYER_MAX_SPEED * PLAYER_SPRINT_MULTIPLIER;
          const long = Math.hypot(1, across);
          while (ramp.along(ramp.measure(body.feet).a) < 11 && frames < 20000) {
            body.velocity.set(speed / long, 0, (speed * across) / long);
            frame(physics, body, dt);
            frames += 1;
            const { height } = ramp.measure(body.feet);
            if (body.feet.z > face - PLAYER_RADIUS - 0.3) pressed += 1;
            if (!body.grounded || height > ON_IT) left.push(`${Math.round(1 / dt)} fps, ${across} into it: ${height.toFixed(2)} m over the slope`);
          }
          physics.dispose();
        }
      }
      process.stderr.write(`downBesideWall: ${lean} rad: ${frames} frames, ${pressed} of them against the wall, off the slope on ${left.length}\n`);
      expect(pressed, 'she was against the wall').toBeGreaterThan(300);
      expect(left.slice(0, 5)).toEqual([]);
    });
  }
});
