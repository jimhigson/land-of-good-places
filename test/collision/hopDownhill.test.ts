import { describe, expect, it } from 'vitest';
import { PLANET_CENTRE, RadialRamp } from '../../scripts/lib/radialRamp.mts';
import { Physics } from '../../src/physics/Physics.ts';
import type { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { GRAVITY, JUMP_SPEED, MAX_FRAME_DELTA, PLAYER_ACCELERATION, PLAYER_MAX_SPEED, PLAYER_SPRINT_MULTIPLIER } from '../../src/core/constants.ts';
import { frame, herBody, stand } from './physicsBench.ts';
import { Vector3 } from 'three';
import { GROUND_SPHERE_RADIUS } from '../../src/world/parkSize.ts';
import { terrainHeight } from '../../src/world/terrain.ts';

/**
 * **A hop while she walks downhill comes down, and a walk off a slope falling
 * away comes down on it** — on her body (#891).
 *
 * What this guarded was a mechanism: a fall stopped at the
 * ground under where the frame *began* held a hop that came down while she
 * walked down a slope at the height of the ground she had just left, so she
 * glided and never landed (`fallStoppedAt`, `landsOn`, `aheadOf`). Her body has none
 * of them: it casts her capsule along her fall and stops it on what it meets.
 * So this is now a test of the **outcome** they guarded, on her body
 * (`CharacterBody`, built as `Player` builds it, in a world that holds the
 * ramp and nothing else) and a ramp that is a solid
 * (`scripts/lib/radialRamp.mts`):
 *
 * 1. Walking down a ramp falling 0.3 a metre, a hop lands on the frame her own
 *    flight — her height along the planet's up, integrated exactly, against
 *    the ramp under where she has got to — meets it, give or take one frame,
 *    at every frame clock down to `MAX_FRAME_DELTA`.
 * 2. Walking (and sprinting) off a ramp falling away from the middle of the
 *    park, 45 and 140 m out, she is never in the air longer than a fall from
 *    rest takes to catch ground falling away at her speed (`2 · speed ·
 *    gradient / g`) and two frames.
 * 3. Put down a hair over a flat top with no speed, walking towards the middle
 *    of the park, she is on her feet after the first frame.
 *
 * Her body holds her to a slope it can (`snap`), so most walks in (2) never
 * leave the ramp; a last clause insists some do, or no landing was asked.
 *
 * **No planet under it.** `physicsBench.ts`'s `bench()` lays the whole planet
 * as a ball, which is the wrong floor here: a ramp falling away runs *under*
 * that ball's surface within a metre, and she would walk on the ball and never
 * on the ramp. The ramp is the only floor, as it was on the bare world these
 * cases used to run in, and a child who left it would fall for ever (the walk
 * clause below reads how far under the ramp she got).
 *
 * **What is not driven.** `Player.update` is not: her walk is set as the body's
 * walking velocity every frame (`PLAYER_MAX_SPEED`, sprinting × the sprint
 * multiplier, at once, not eased up to it — except the one frame from rest in
 * clause 3, which is what `PLAYER_ACCELERATION` gets her to in that frame), and
 * a hop is what `Player` does on a tap, `body.vUp = JUMP_SPEED` while she is
 * supported. Her input path and her animations are `check:walking`'s and the
 * movement tests'.
 *
 * ## Red on `CharacterBody.move` without its `up` copy
 *
 * `move` copies her up as the move *began*. Read through the vector the sweep
 * re-poses to her up at the **end** of the move (`const up = this.up`), `along`
 * — what she rose — is measured against a later up than the fall was asked
 * along; any travel across the ground reads as falling less than asked, and
 * her fall speed is reset to the frame's mean speed every frame: **she falls
 * at about half gravity whenever she is moving.** Then (1) fails at every
 * frame rate — she lands 1.417 s after the hop where her flight meets the ramp
 * at 1.033 s — and (2) fails sprinting off the gradient-1 ramp at 12 fps. See
 * the commit that put this on the bench for the transcript and the geometry.
 */

/** From the ground at plan `x` to the bare ball, metres: the bench stands its ramps on that, whatever hill the park has there. */
const offTheHill = (x: number): number => GROUND_SPHERE_RADIUS - new Vector3(x, terrainHeight(x, 0), 0).distanceTo(PLANET_CENTRE);

const nameFps = (dt: number): number => Math.round(1 / dt);

/** Her walk along world x (`sign`), as she walks it: `PLAYER_MAX_SPEED`, sprinting × the multiplier. */
function walkSpeed(sprint: boolean): number {
  return PLAYER_MAX_SPEED * (sprint ? PLAYER_SPRINT_MULTIPLIER : 1);
}

/** One frame of her walking along world x (`sign` ±1), the world stepped as the game steps it. */
function stride(physics: Physics, body: CharacterBody, dt: number, sign: 1 | -1, sprint: boolean, hop = false): void {
  body.velocity.set(sign * walkSpeed(sprint), 0, 0);
  // What `Player.update` does on a tap: a hop from anything holding her up.
  if (hop && body.supported) body.vUp = JUMP_SPEED;
  frame(physics, body, dt);
}

/** Her height over the ramp, radially, and her angle round the planet. */
function against(ramp: RadialRamp, feet: Vector3): { a: number; height: number } {
  const m = ramp.measure(feet);
  return { a: m.a, height: m.height };
}

describe('a hop while walking down a ramp', () => {
  const SLOPE = 0.3;
  for (const dt of [1 / 120, 1 / 60, 1 / 30, MAX_FRAME_DELTA]) {
    const fps = nameFps(dt);
    it(`comes down when her flight meets the ramp, at ${fps} fps`, () => {
      const physics = new Physics();
      const ramp = new RadialRamp({ x0: 0, rise: -SLOPE, length: 40, clearance: offTheHill(0), halfWidth: 4, thickness: 0.3 });
      ramp.build(physics);
      const start = ramp.surface(ramp.angleAlong(1), 0, -0.02);
      const body = herBody(physics);
      stand(physics, body, start.x, start.y, start.z, 0.5, dt);
      // Up to walking speed, down the ramp.
      for (let t = 0; t < 2; t += dt) stride(physics, body, dt, 1, false);
      expect(body.grounded, `${fps} fps: on the ramp before the hop`).toBe(true);
      // How high her feet stand over the ramp when stood on it (her skin, and
      // her rounded bottom on a slope): the height her flight lands at.
      const standing = against(ramp, body.feet).height;
      const takeOff = body.feet.distanceTo(PLANET_CENTRE);
      const fromA = against(ramp, body.feet).a;
      stride(physics, body, dt, 1, false, true);
      expect(body.vUp, `${fps} fps: the hop took`).toBeGreaterThan(0);
      let frames = 1;
      while (!body.grounded && frames < 5 / dt) {
        stride(physics, body, dt, 1, false);
        frames += 1;
      }
      // Her own flight, exactly as a body integrates gravity along her up,
      // carried round the planet at the pace she actually went, against the
      // ramp under where that puts her: the first frame it is down to the
      // height she stands over the ramp at is the frame she should land.
      const pace = (against(ramp, body.feet).a - fromA) / (frames * dt);
      let meets = Infinity;
      for (let k = 1; k < 10 / dt && meets === Infinity; k += 1) {
        const t = k * dt;
        const flight = takeOff + JUMP_SPEED * t - (GRAVITY * t * t) / 2;
        if (flight - ramp.radiusAt(fromA + pace * t) <= standing + 1e-4) meets = k;
      }
      process.stderr.write(
        `hopDownhill: at ${fps} fps, walking ${body.velocity.length().toFixed(2)} m/s down a ${SLOPE} ramp: ` +
          `landed after ${frames} frames (${(frames * dt).toFixed(3)} s), her flight meets the ramp at frame ${meets}\n`,
      );
      expect(body.grounded, `${fps} fps: still in the air after ${(frames * dt).toFixed(2)} s`).toBe(true);
      expect(Number.isFinite(meets), `${fps} fps: her flight never met the ramp`).toBe(true);
      expect(Math.abs(frames - meets), `${fps} fps: landed at frame ${frames}, her flight meets the ramp at ${meets}`).toBeLessThanOrEqual(1);
      physics.dispose();
    });
  }
});

/** What each walk off a falling-away ramp came to, for the coverage clause. */
const walksOff: { name: string; leaves: number }[] = [];

describe('a walk off a ramp falling away from the middle of the park', () => {
  const cases = [
    { x0: -45, gradient: 1, sprint: false },
    { x0: -45, gradient: 1, sprint: true },
    { x0: -140, gradient: 1, sprint: false },
    { x0: -140, gradient: 0.3, sprint: true },
  ];
  for (const { x0, gradient, sprint } of cases)
    for (const dt of [1 / 60, 1 / 30, MAX_FRAME_DELTA]) {
      const fps = nameFps(dt);
      const how = sprint ? 'sprinting' : 'walking';
      it(`comes down on it, ${how} out from ${-x0} m down a gradient ${gradient}, at ${fps} fps`, () => {
        const physics = new Physics();
        const ramp = new RadialRamp({ x0, rise: -gradient, length: 40, clearance: offTheHill(x0), halfWidth: 6, thickness: 0.3, direction: -1 });
        ramp.build(physics);
        const start = ramp.surface(ramp.angleAlong(1), 0, -0.02);
        const body = herBody(physics);
        stand(physics, body, start.x, start.y, start.z, 0.1, dt);
        let spell = 0;
        let longest = 0;
        let leaves = 0;
        let speed = 0;
        let lost = 0;
        for (let f = 0; f < 2 / dt; f += 1) {
          const was = body.grounded;
          stride(physics, body, dt, -1, sprint);
          if (was && !body.grounded) leaves += 1;
          spell = body.grounded ? 0 : spell + 1;
          longest = Math.max(longest, spell);
          speed = Math.max(speed, body.velocity.length());
          const m = ramp.measure(body.feet);
          if (m.over) lost = Math.max(lost, -m.height);
        }
        const catchUp = (2 * speed * gradient) / GRAVITY + 2 * dt;
        process.stderr.write(
          `hopDownhill: ${how} out from ${-x0} m down a gradient-${gradient} ramp at ${fps} fps: left it ${leaves} time(s), ` +
            `longest in the air ${(longest * dt).toFixed(3)} s (a fall catches it in ${catchUp.toFixed(3)} s); ` +
            `deepest under its top ${lost.toFixed(4)} m\n`,
        );
        walksOff.push({ name: `${how} out from ${-x0} m down ${gradient} at ${fps} fps`, leaves });
        expect(lost, `${fps} fps: her feet went ${lost.toFixed(3)} m under the ramp`).toBeLessThan(0.05);
        expect(longest * dt, `${fps} fps: ${(longest * dt).toFixed(3)} s in the air, where a fall from rest catches the ramp in ${catchUp.toFixed(3)} s`).toBeLessThanOrEqual(catchUp);
        physics.dispose();
      });
    }

  // Her body holds her to a slope it can (`snap`), so most of these never
  // leave the ramp and their clause holds without asking anything. Some must,
  // or nothing above measured a landing.
  it('left the ramp on some walk, so a landing was asked', () => {
    const left = walksOff.filter((w) => w.leaves > 0);
    process.stderr.write(`hopDownhill: ${left.length} of ${walksOff.length} walks off a falling-away ramp left it (${left.map((w) => w.name).join('; ')})\n`);
    expect(walksOff.length).toBe(12);
    expect(left.length, 'MEASURED NOTHING: no walk left the ramp').toBeGreaterThan(0);
  });
});

describe('a zero-speed drop onto a flat top, walking towards the middle of the park', () => {
  for (const dt of [1 / 60, 1 / 30, MAX_FRAME_DELTA]) {
    const fps = nameFps(dt);
    it(`is on her feet after the first frame, at ${fps} fps`, () => {
      // Flat in world y, 40 m out where a station platform is: walking in, each
      // column she steps into puts it a little nearer the planet's centre.
      const top = -7.59;
      const physics = new Physics();
      physics.addStatic(physics.R.ColliderDesc.cuboid(4, 0.5, 4).setTranslation(40, top - 0.5, -42), 'platform');
      physics.stepWorld();
      const body = herBody(physics);
      physics.flush();
      body.place(40, top + 0.002, -42);
      physics.step(0);
      const toward = Math.hypot(40, 42);
      // No speed to start: the one frame's walk is what `Player` has got up to from rest
      // in that frame (`PLAYER_ACCELERATION` · dt, never past walking speed), towards the middle.
      const first = Math.min(walkSpeed(false), PLAYER_ACCELERATION * dt);
      body.velocity.set((-40 / toward) * first, 0, (42 / toward) * first);
      frame(physics, body, dt);
      expect(body.grounded, `${fps} fps: ${(body.feet.y - top).toFixed(4)} m over the top after a frame`).toBe(true);
      physics.dispose();
    });
  }
});
