import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../../src/world/Collision.ts';
import type { ParkBoundary } from '../../src/world/boundary.ts';
import { MAX_FRAME_DELTA } from '../../src/core/constants.ts';
import { FLAT_UP } from '../../src/entities/movement/gravity.ts';
import { carryReference } from '../../src/world/building/surfaces.ts';
import { GRAVITY, JUMP_SPEED, SimPlayer } from '../../scripts/playerSim.mts';

/**
 * **A hop while she walks downhill comes down** (`fallStoppedAt`).
 *
 * A fall is stopped at the surface it is falling to, along the up, so it never
 * overshoots and is clamped back up her column beside a leaning solid. Stopped
 * at the ground under where the frame *began* alone, a hop that came down
 * while she walked down a slope was held, frame after frame, at the height of
 * the ground she had just left, and never landed: on main's park
 * `check:exits` saw the hover rescue lift her out of that glide four times on
 * ordinary walks. The fall stops at the lower of that and the ground under
 * where the step is taking her (`aheadOf`).
 *
 * A plain ramp, 0.3 down for every metre along +x, in a world whose up is +Y
 * (so the hop is plain `y`; the step's carry is still the planet's, and the
 * flight it is measured against carries the same way). She walks down it, hops, and must
 * come down within a frame of when her own flight (the same integration, set
 * against the ramp under where she has got to) meets it — at every frame
 * clock down to `MAX_FRAME_DELTA`.
 */

const SLOPE = 0.3;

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

describe('a hop while walking down a ramp', () => {
  for (const dt of [1 / 120, 1 / 60, 1 / 30, MAX_FRAME_DELTA]) {
    const fps = Math.round(1 / dt);
    it(`comes down when her flight meets the ground, at ${fps} fps`, () => {
      const sim = new SimPlayer(boundless(), { ground: (x) => -SLOPE * x, up: FLAT_UP });
      sim.placeOnGround(0, 0);
      // Up to walking speed, down the ramp.
      for (let t = 0; t < 2; t += dt) sim.step(dt, 1, 0, false);
      expect(sim.airborne).toBe(false);
      const speed = sim.velocity.x;
      expect(speed).toBeGreaterThan(1);
      sim.verticalVelocity = JUMP_SPEED;
      sim.airborne = true;
      const fromX = sim.position.x;
      const fromY = sim.position.y;
      let frames = 0;
      let meets = Infinity;
      // Her own flight, frame by frame as the sim integrates it (gravity, the
      // rise, then the step, which carries her height at her distance from the
      // planet's centre: the sim is given a ground, so it is on the planet for
      // that), set against the ramp under where she has got to: the first
      // frame it is at or under the ramp is the frame she should come down.
      let v = JUMP_SPEED;
      let y = fromY;
      let x = fromX;
      while (sim.airborne && frames < 10 / dt) {
        const before = sim.position.x;
        sim.step(dt, 1, 0, false);
        frames += 1;
        v -= GRAVITY * dt;
        const to = x + sim.position.x - before;
        y = carryReference(x, 0, y + v * dt, to, 0);
        x = to;
        if (meets === Infinity && y <= -SLOPE * x) meets = frames * dt;
      }
      const across = sim.position.x - fromX;
      // Landed a frame early, by the hair the fall stops past the ramp: her
      // own flight meets it on the next frame, at the speed she landed with.
      for (let k = frames + 1; meets === Infinity && k < frames + 3; k += 1) {
        v -= GRAVITY * dt;
        y = carryReference(x, 0, y + v * dt, x + speed * dt, 0);
        x += speed * dt;
        if (y <= -SLOPE * x) meets = k * dt;
      }
      process.stderr.write(
        `hopDownhill: at ${fps} fps, walking ${speed.toFixed(2)} m/s down a ${SLOPE} ramp: in the air ${(frames * dt).toFixed(3)} s over ${across.toFixed(2)} m, her flight meets the ramp at ${meets.toFixed(3)} s\n`,
      );
      expect(sim.airborne, `${fps} fps: still in the air after ${(frames * dt).toFixed(2)} s`).toBe(false);
      expect(Number.isFinite(meets)).toBe(true);
      expect(Math.abs(frames * dt - meets)).toBeLessThanOrEqual(dt + 1e-9);
    });
  }
});

/**
 * **…and a drop onto a flat top lands, walking towards the middle of the
 * park** (`landsOn`). A put-down stands her a hair over the surface with no
 * speed (`launch(0)`); the fall stops at the surface under her column, and the
 * step then carries her height at her distance from the planet's centre,
 * which over a top flat in world `y` lifts her as she walks towards the
 * origin. Asked `y <= groundY` alone she hung 2 mm over a station platform,
 * her speed growing, until the hover rescue lifted her out (`check:exits`,
 * three misfires on ordinary walks). Out where the platform is: 40 m.
 */
describe('a zero-speed drop onto a flat top, walking towards the middle of the park', () => {
  for (const dt of [1 / 60, 1 / 30, MAX_FRAME_DELTA]) {
    const fps = Math.round(1 / dt);
    it(`lands on the frame it starts, at ${fps} fps`, () => {
      const top = -7.59;
      const sim = new SimPlayer(boundless(), { ground: () => top });
      sim.position.set(40, top, -42);
      sim.previousPosition.copy(sim.position);
      sim.groundHeight = top;
      sim.groundY = top;
      sim.airborne = true;
      sim.verticalVelocity = 0;
      const toward = Math.hypot(40, 42);
      let frames = 0;
      while (sim.airborne && frames < 2 / dt) {
        sim.step(dt, -40 / toward, 42 / toward, false);
        frames += 1;
      }
      expect(sim.airborne, `${fps} fps: still in the air after ${frames} frames, ${(sim.position.y - top).toFixed(4)} m over the top`).toBe(false);
      expect(frames).toBe(1);
    });
  }
});
