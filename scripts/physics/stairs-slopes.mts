/**
 * **Down and up stairs and slopes, she keeps her feet**: on her real body, a
 * bare physics world, at 30, 60 and 120 fps, a slow walk, half speed and a
 * sprint.
 *
 * - **Slopes** of 10°, 25°, 40° and 48° (her steepest is 50°), 6 m long, walked
 *   down and then up: down, she stays on the slope (no frame more than 3 cm
 *   over it); up, she gets to the top.
 * - **Stairs** of six steps, treads 0.35 m, risers 0.15, 0.3 and 0.5 m: down,
 *   she gets to the bottom with no more than one frame in the air per step
 *   (a stair is walked down, not jumped); up, she gets to the top.
 *
 * Her snap down onto the ground is what keeps her on a slope and a stair
 * going down (`CharacterBody.snapDown`): break it (`--control`, snap 0) and the
 * walks down must fail (62 of 126 on 8 Dec).
 *
 * **8 Dec, measured.** On fc575120 (Rapier's snap, gated to a move that began
 * supported and not rising): 16 of 126 wrong — a 30 fps sprint flew off every
 * slope (0.18 m over a 10° one, stuck 1.9 m up a 40° one), and a slow walk
 * could not get up a 48° slope. With her own snap: every slope right; a
 * 0.3 m-riser stair (the hotel's are 0.32 m) "in the air" 12-47 frames on six
 * steps at a walk, rolling over each nose, until an edge with a floor under
 * her within a step counted as her feet: 0. Still wrong, 6 of 126: the
 * 0.5 m-riser stair, 55° — steeper than her steepest slope and than any stair
 * in the park — at a walk and half speed, 14-93 frames in the air
 * (fc575120: the same, plus a 30 fps sprint that never got down).
 */
import { Physics } from '../../src/physics/Physics.ts';
import { loadPhysics } from '../../src/physics/rapier.ts';
import { CharacterBody, DEFAULT_RULES } from '../../src/physics/CharacterBody.ts';
import { PLAYER_MAX_SPEED, PLAYER_RADIUS, PLAYER_SPRINT_MULTIPLIER } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';

await loadPhysics();
const CONTROL = process.argv.includes('--control');
/** `--trace=riser,fps,speed`: her frames walking down that stair. */
const TRACE = process.argv.find((a) => a.startsWith('--trace='));
const RULES = CONTROL ? { ...DEFAULT_RULES, snap: 0 } : DEFAULT_RULES;
const FPS = [30, 60, 120];
const SPEEDS: readonly [string, number][] = [
  ['slow walk', 1],
  ['half speed', PLAYER_MAX_SPEED / 2],
  ['sprint', PLAYER_MAX_SPEED * PLAYER_SPRINT_MULTIPLIER],
];

/** A world with a top landing at height `top` from x = -4 to 0, `ramp(physics)` from 0 down to x = run, and a floor at 0 beyond. */
function world(top: number, build: (physics: Physics) => void): Physics {
  const physics = new Physics();
  const R = physics.R;
  physics.addStatic(R.ColliderDesc.cuboid(30, 0.5, 30).setTranslation(0, -0.5, 0), 'floor');
  physics.addStatic(R.ColliderDesc.cuboid(2, top / 2, 3).setTranslation(-2, top / 2, 0), 'landing');
  build(physics);
  physics.flush();
  physics.step(1 / 60);
  return physics;
}

/** The ground's height under x on this course. */
type Course = { name: string; top: number; run: number; heightAt: (x: number) => number; steps: number; physics: () => Physics };

function slope(deg: number): Course {
  const run = 6;
  const top = run * Math.tan((deg * Math.PI) / 180);
  return {
    name: `${deg}° slope`,
    top,
    run,
    steps: 0,
    heightAt: (x) => (x <= 0 ? top : x >= run ? 0 : top - x * Math.tan((deg * Math.PI) / 180)),
    physics: () =>
      world(top, (physics) => {
        const R = physics.R;
        const a = (deg * Math.PI) / 180;
        const len = run / Math.cos(a);
        // A slab 0.4 m thick whose top face runs from (0, top) to (run, 0).
        const cx = run / 2 - Math.sin(a) * 0.2;
        const cy = top / 2 - Math.cos(a) * 0.2;
        physics.addStatic(
          R.ColliderDesc.cuboid(len / 2, 0.2, 3)
            .setTranslation(cx, cy, 0)
            .setRotation({ x: 0, y: 0, z: Math.sin(-a / 2), w: Math.cos(-a / 2) }),
          'slope',
        );
      }),
  };
}

function stairs(riser: number): Course {
  const n = 6;
  const tread = 0.35;
  const top = n * riser;
  return {
    name: `stairs, ${riser} m risers`,
    top,
    run: n * tread,
    steps: n,
    heightAt: (x) => (x <= 0 ? top : x >= n * tread ? 0 : top - Math.min(n, Math.ceil(x / tread)) * riser),
    physics: () =>
      world(top, (physics) => {
        const R = physics.R;
        for (let i = 1; i < n; i += 1) {
          // Step i: its top at top - i * riser, from x = (i - 1) * tread to i * tread.
          const h = top - i * riser;
          physics.addStatic(R.ColliderDesc.cuboid(tread / 2, h / 2, 3).setTranslation((i - 0.5) * tread, h / 2, 0), `step ${i}`);
        }
      }),
  };
}

/** Walks the course down (from the landing, +x) or up (from the floor, -x). */
function walk(course: Course, fps: number, speed: number, down: boolean): { ok: boolean; why: string } {
  const physics = course.physics();
  const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'her', RULES);
  const dt = 1 / fps;
  const startX = down ? -1.5 : course.run + 1.5;
  body.place(startX, (down ? course.top : 0) + 0.02, 0);
  for (let i = 0; i < fps / 2; i += 1) {
    body.velocity.set(0, 0, 0);
    body.move(dt);
    physics.step(dt);
  }
  const dir = down ? 1 : -1;
  const goal = down ? course.run + 0.8 : -0.8;
  let airborne = 0;
  let worstOver = 0;
  const limit = (Math.abs(goal - startX) / speed) * 2 + 1;
  for (let t = 0; t < limit; t += dt) {
    body.velocity.set(dir * speed, 0, 0);
    body.move(dt);
    physics.step(dt);
    const x = body.feet.x;
    if (!body.grounded) airborne += 1;
    if (TRACE) console.log(`  t ${t.toFixed(3)} x ${x.toFixed(3)} feet ${body.feet.y.toFixed(3)} ground ${course.heightAt(x).toFixed(2)} ${body.grounded ? 'grounded' : 'AIR'} vUp ${body.vUp.toFixed(2)}`);
    // How far over the course her body's lowest point is: on a slope her
    // rounded bottom touches it uphill of her feet, so measure against the
    // highest ground under her body.
    let under = -Infinity;
    for (let k = -PLAYER_RADIUS; k <= PLAYER_RADIUS; k += 0.05) under = Math.max(under, course.heightAt(x + k) - (PLAYER_RADIUS - Math.sqrt(PLAYER_RADIUS * PLAYER_RADIUS - k * k)));
    if (x > 0.3 && x < course.run - 0.3) worstOver = Math.max(worstOver, body.feet.y - under);
    if ((down && x > goal) || (!down && x < goal)) break;
  }
  // flat-ok: the lab's own flat staircase and ramp (`course`), where up is +Y and the floor is at y = 0
  const arrived = down ? body.feet.x > goal - 0.05 && body.feet.y < 0.05 : body.feet.x < goal + 0.05 && body.feet.y > course.top - 0.05;
  physics.dispose();
  if (!arrived) return { ok: false, why: `did not get ${down ? 'down' : 'up'} (feet at ${body.feet.x.toFixed(2)}, ${body.feet.y.toFixed(2)})` };
  if (down && course.steps === 0 && worstOver > 0.03) return { ok: false, why: `left the slope: ${worstOver.toFixed(3)} m over it` };
  if (down && course.steps > 0 && airborne > course.steps + 1) return { ok: false, why: `${airborne} frames in the air on ${course.steps} steps` };
  return { ok: true, why: '' };
}

if (TRACE) {
  const [riser, fps, speed] = TRACE.split('=')[1]!.split(',').map(Number);
  console.log(walk(stairs(riser!), fps!, speed!, true));
  process.exit(0);
}
const COURSES = [slope(10), slope(25), slope(40), slope(48), stairs(0.15), stairs(0.3), stairs(0.5)];
let wrong = 0;
let asked = 0;
for (const course of COURSES) {
  for (const down of [true, false]) {
    const misses: string[] = [];
    for (const fps of FPS) {
      for (const [name, speed] of SPEEDS) {
        asked += 1;
        const r = walk(course, fps, speed, down);
        if (!r.ok) {
          wrong += 1;
          misses.push(`${fps} fps ${name}: ${r.why}`);
        }
      }
    }
    console.log(`  ${course.name}, ${down ? 'down' : 'up'}: ${misses.length ? `WRONG — ${misses.join('; ')}` : 'kept her feet every time'}`);
  }
}
console.log(`${CONTROL ? 'CONTROL (snap 0): ' : ''}${wrong} of ${asked} walks down and up stairs and slopes went wrong`);
process.exit(CONTROL ? (wrong > 0 ? 0 : 1) : wrong === 0 ? 0 : 1);
