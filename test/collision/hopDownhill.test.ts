import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../../src/world/Collision.ts';
import type { ParkBoundary } from '../../src/world/boundary.ts';
import { GROUND_SPHERE_RADIUS, MAX_FRAME_DELTA } from '../../src/core/constants.ts';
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
 * **Today, either of two things lands this hop.** That glide was measured
 * before `landsOn` took the unspent part of the fall. A fall stopped at the
 * ground under where the frame began now still lands, on the same frame,
 * because the gap left is within the part of the fall held back. So this test
 * is red only when both are removed: the hop then spends 5.28–5.33 s in the
 * air. Each alone is guarded elsewhere:
 * - the ground ahead in `fallStoppedAt` by `gravity.test.ts`;
 * - `landsOn`'s give by the ramp falling away below.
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
 * **…a walk off a ramp falling away from the middle of the park comes down on
 * it** (`landsOn`). Off the origin, a fall along her up also moves her in
 * towards the middle of the park. The surface ahead is asked where the
 * **whole** fall she was asked to make would take her (`aheadOf`). So on the
 * frame her fall is stopped at that surface, the part held back is sideways
 * travel she never makes, and the step ends that much further out than the
 * place that was asked.
 *
 * On a ramp falling away outward, that leaves her over lower ground than the
 * ground she was stopped at. Asked `y <= groundY` alone, she hangs there, her
 * speed growing, and never comes down for the rest of the ramp:
 * - a gradient-1 ramp 35 m out, walking at 12 fps;
 * - the frame her fall is stopped holds back 0.350 m;
 * - she ends 0.048 m past the place asked, and 0.048 m over the ramp.
 *
 * A ramp whose radius falls `gradient` metres for every metre walked out
 * along −x, from `start`; she walks down it for 2 s. Each time she leaves it,
 * she must be back on it within the time a fall from rest takes to catch
 * ground falling away at her speed (`2 · speed · gradient / g`), plus two
 * frames for the frame clock. With `landsOn` asked `y <= groundY` alone, every
 * case below spends the rest of the run in the air.
 */
const R = GROUND_SPHERE_RADIUS;

function rampFallingAway(start: number, gradient: number): (x: number, z: number) => number {
  return (x, z) => {
    const r = R + gradient * (x - start);
    return Math.sqrt(r * r - x * x - z * z) - R;
  };
}

describe('a walk off a ramp falling away from the middle of the park', () => {
  const cases = [
    { start: -45, gradient: 1, sprint: false },
    { start: -45, gradient: 1, sprint: true },
    { start: -140, gradient: 1, sprint: false },
    { start: -140, gradient: 0.3, sprint: true },
  ];
  for (const { start, gradient, sprint } of cases)
    for (const dt of [1 / 60, 1 / 30, MAX_FRAME_DELTA]) {
      const fps = Math.round(1 / dt);
      const how = sprint ? 'sprinting' : 'walking';
      it(`comes down on it, ${how} out from ${-start} m down a gradient ${gradient}, at ${fps} fps`, () => {
        const sim = new SimPlayer(boundless(), { ground: rampFallingAway(start, gradient) });
        sim.placeOnGround(start, 0);
        let spell = 0;
        let longest = 0;
        let leaves = 0;
        let speed = 0;
        for (let frame = 0; frame < 2 / dt; frame += 1) {
          const was = sim.airborne;
          sim.step(dt, -1, 0, sprint);
          if (!was && sim.airborne) leaves += 1;
          spell = sim.airborne ? spell + 1 : 0;
          longest = Math.max(longest, spell);
          speed = Math.max(speed, Math.hypot(sim.velocity.x, sim.velocity.z));
        }
        const catchUp = (2 * speed * gradient) / GRAVITY + 2 * dt;
        process.stderr.write(
          `hopDownhill: ${how} out from ${-start} m down a gradient-${gradient} ramp at ${fps} fps: left it ${leaves} time(s), longest in the air ${(longest * dt).toFixed(3)} s (a fall catches it in ${catchUp.toFixed(3)} s)\n`,
        );
        expect(leaves, `MEASURED NOTHING: at ${fps} fps she never left the ramp, so its landing was never asked`).toBeGreaterThan(0);
        expect(longest * dt, `${fps} fps: ${(longest * dt).toFixed(3)} s in the air, where a fall from rest catches the ramp in ${catchUp.toFixed(3)} s`).toBeLessThanOrEqual(catchUp);
      });
    }
});

/**
 * **…and a drop onto a flat top lands, walking towards the middle of the
 * park.** A put-down stands her a hair over the surface with no speed
 * (`launch(0)`). She walks towards the origin, so each column she steps into
 * puts a top that is flat in world `y` a little nearer the planet's centre
 * than the same height in the column she left. Out where the station
 * platform is: 40 m.
 *
 * This once hung her 2 mm over a station platform, her speed growing, until
 * the hover rescue lifted her out (`check:exits`, three misfires on ordinary
 * walks). **Two things now land her here, and either one alone is enough:**
 * - the ground ahead asked in her own column (`groundAhead`), so the fall
 *   stops at the top where the step takes her;
 * - `landsOn`'s give, so a fall stopped at the top under her column still
 *   lands.
 *
 * So the test is red only when both are removed, as on main before #842.
 * Each alone is guarded elsewhere:
 * - the ground ahead by `check:radial-hop` and `check:npc-hop`;
 * - `landsOn`'s give by the ramp above and by `check:deck-fallthrough`.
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
