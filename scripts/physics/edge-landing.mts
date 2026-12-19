/**
 * **Out of the air, she lands only on what is under her — and is never left
 * hanging.** Since #891 a top's edge up her rounded side is slid off, not
 * stood on (her jump reaches 1.3 m, not 1.5). The risk of that rule is a body
 * held up by edges it may not stand on: so two cases, her body on a bare
 * floor, 60 fps.
 *
 * - **Straddling a gap** between two tops (0.2-0.8 m wide, 0.5 and 1.0 m
 *   tall), dropped onto its middle: she must walk out, and must jump out.
 * - **Between an edge and a wall** (a 1.0 m top, a 3 m wall 0.3-0.9 m beyond
 *   its edge, and 0.95 m beyond it turned 10° and 30°), dropped in: on her
 *   feet within 3 s — wedged in the slot, or slid along it and out.
 * - **Off a lip** (a floor slab's end over a 3 m drop), let go with her middle
 *   0.1, 0.3, 0.45 m past it: within 3 s she is on her feet (on the slab, or
 *   on the floor below), never still held up in the air.
 * - **Held up in a slot narrower than her**: a standing carriage's 1.11 m
 *   side and the railway fence's knee-high rail (0.67 m, 0.09 m wide, posts
 *   every 2.4 m) 1.135 m beyond it — dropped in against the side she came to
 *   rest on the rail's inner edge 0.43 m up. She must walk out over the rail
 *   in 2 s. Since 19 Dec a narrow rail's edge is never somewhere she rests
 *   (`CharacterBody.leavePerch`): she is put down on the ground beyond the
 *   rail, and walks on from there. Along the slot is reported, not asked.
 *   This lab walks her at full speed every frame; the real `Player`, held up,
 *   starts each frame's walk from nothing (0.013 m a frame), and in the park
 *   on seed 5's bends no walk took her out of the rest at all — see
 *   check:solids-line's slot drops.
 *
 * **Control**: stood on the floor of a well 1.6 m across with 3 m walls, she
 * must NOT walk or jump out — the instrument can say "stuck".
 *
 * Run: `node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs
 * scripts/physics/edge-landing.mts [--control]`. Exits 1 when wrong.
 *
 * **9 Dec, measured**: 8 of 8 gaps walked and jumped out of; 3 of 3 edge-and-
 * wall slots on her feet in 0.25 s; the 10° slot slid along and out onto the
 * floor in 1.40 s; 9 of 9 lips on her feet within 1.5 s (a 3 m drop
 * included); control: stuck in the well. With the controller left to slide
 * her, the 10° slot held her at 0.93 m for good and a lip let her go in up
 * to 2.8 s. On df6a2b89 (a wall not counted against sliding off) the
 * 0.9 m slot held her at 0.95 m, off her feet, for good — check:hotel probe
 * 33 found that trap in the garden, corridor and suite. With edges counted
 * as ground from the air and no wedge rule, 5 of the 8 gaps held her where she
 * could neither walk nor jump.
 */
import { Physics } from '../../src/physics/Physics.ts';
import { loadPhysics } from '../../src/physics/rapier.ts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { JUMP_SPEED, PLAYER_MAX_SPEED, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';

await loadPhysics();
const DT = 1 / 60;
const CONTROL = process.argv.includes('--control');

/** Two tops `gap` apart, her dropped onto the middle from `fromY` (a 1.6 m well with 3 m walls for the control): does she walk out, and jump out? */
function straddle(gap: number, h: number, fromY = h + 0.6): { walked: boolean; jumped: boolean } {
  const physics = new Physics();
  const R = physics.R;
  physics.addStatic(R.ColliderDesc.cuboid(30, 0.5, 30).setTranslation(0, -0.5, 0), 'floor');
  physics.addStatic(R.ColliderDesc.cuboid(1, h / 2, 2).setTranslation(-1 - gap / 2, h / 2, 0), 'a');
  physics.addStatic(R.ColliderDesc.cuboid(1, h / 2, 2).setTranslation(1 + gap / 2, h / 2, 0), 'b');
  if (CONTROL) {
    physics.addStatic(R.ColliderDesc.cuboid(3, h / 2, 1).setTranslation(0, h / 2, -1 - gap / 2), 'c');
    physics.addStatic(R.ColliderDesc.cuboid(3, h / 2, 1).setTranslation(0, h / 2, 1 + gap / 2), 'd');
    // The well is walled all round: the two tops run 2 m along z, the ends close it.
  }
  physics.flush();
  const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'her');
  const run = (jump: boolean): boolean => {
    body.place(0, fromY, 0);
    body.vUp = 0;
    for (let f = 0; f < 120; f += 1) {
      body.velocity.set(0, 0, 0);
      body.move(DT);
      physics.step(DT);
    }
    let jumped = false;
    for (let f = 0; f < 120; f += 1) {
      body.velocity.set(PLAYER_MAX_SPEED, 0, 0);
      if (jump && !jumped && body.supported) {
        body.vUp = JUMP_SPEED;
        jumped = true;
      }
      body.move(DT);
      physics.step(DT);
    }
    return body.feet.x > 1 + gap / 2;
  };
  const walked = run(false);
  const jumped = run(true);
  body.dispose();
  return { walked, jumped };
}

let wrong = 0;
if (CONTROL) {
  const well = straddle(1.6, 3, 0.02);
  console.log(`control: on the floor of a 1.6 m well with 3 m walls she walked out ${well.walked}, jumped out ${well.jumped} (both must be false)`);
  process.exit(!well.walked && !well.jumped ? 0 : 1);
}
for (const gap of [0.2, 0.4, 0.6, 0.8]) {
  for (const h of [0.5, 1.0]) {
    const r = straddle(gap, h);
    const ok = r.walked && r.jumped;
    if (!ok) wrong += 1;
    console.log(`  straddling a ${gap} m gap between ${h} m tops: walked out ${r.walked}, jumped out ${r.jumped}${ok ? '' : '  WRONG'}`);
  }
}

// Between an edge and a wall: a 1.0 m top, a 3 m wall `gap` beyond its edge,
// her dropped into the slot between with her middle over the gap.
for (const gap of [0.3, 0.6, 0.9]) {
  const physics = new Physics();
  const R = physics.R;
  physics.addStatic(R.ColliderDesc.cuboid(30, 0.5, 30).setTranslation(0, -0.5, 0), 'floor');
  physics.addStatic(R.ColliderDesc.cuboid(1, 0.5, 2).setTranslation(-1, 0.5, 0), 'top');
  physics.addStatic(R.ColliderDesc.cuboid(0.2, 1.5, 2).setTranslation(gap + 0.2, 1.5, 0), 'wall');
  physics.flush();
  const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'her');
  body.place(gap / 2, 1.6, 0);
  body.vUp = 0;
  let at = -1;
  for (let f = 0; f < 180 && at < 0; f += 1) {
    body.velocity.set(0, 0, 0);
    body.move(DT);
    physics.step(DT);
    if (body.grounded) at = f;
  }
  if (at < 0) wrong += 1;
  console.log(`  dropped between a 1.0 m top's edge and a wall ${gap} m beyond it: ${at < 0 ? `still held up in the air after 3 s at y ${body.feet.y.toFixed(2)}  WRONG` : `on her feet after ${(at * DT).toFixed(2)} s, at y ${body.feet.y.toFixed(2)}`}`);
  body.dispose();
}

// A wall at an angle to the edge: the slot between widens one way, so she
// slides along it, down, and out — on her feet, never hung in it.
for (const turn of [10, 30]) {
  const physics = new Physics();
  const R = physics.R;
  physics.addStatic(R.ColliderDesc.cuboid(30, 0.5, 30).setTranslation(0, -0.5, 0), 'floor');
  physics.addStatic(R.ColliderDesc.cuboid(1, 0.5, 3).setTranslation(-1, 0.5, 0), 'top');
  const a = (turn * Math.PI) / 180;
  physics.addStatic(
    R.ColliderDesc.cuboid(0.2, 1.5, 3)
      .setTranslation(0.95 + 0.2, 1.5, 0)
      .setRotation({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) }),
    'wall',
  );
  physics.flush();
  const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'her');
  body.place(0.33, 1.6, 0);
  body.vUp = 0;
  let at = -1;
  for (let f = 0; f < 180 && at < 0; f += 1) {
    body.velocity.set(0, 0, 0);
    body.move(DT);
    physics.step(DT);
    if (body.grounded) at = f;
  }
  if (at < 0) wrong += 1;
  console.log(`  dropped between a 1.0 m top's edge and a wall 0.95 m beyond it turned ${turn}° to it: ${at < 0 ? `still held up in the air after 3 s at y ${body.feet.y.toFixed(2)}  WRONG` : `on her feet after ${(at * DT).toFixed(2)} s, at y ${body.feet.y.toFixed(2)}`}`);
  body.dispose();
}

// Off a lip: a slab ending at z = 0, a floor 3 m under it beyond.
{
  const physics = new Physics();
  const R = physics.R;
  physics.addStatic(R.ColliderDesc.cuboid(10, 0.25, 10).setTranslation(0, -0.25, -10), 'slab');
  physics.addStatic(R.ColliderDesc.cuboid(10, 0.5, 10).setTranslation(0, -3.5, 0), 'below');
  physics.flush();
  const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'her');
  for (const below of [0, 0.08, 0.25]) {
    for (const out of [0.1, 0.3, 0.45]) {
      body.place(0, -below, out);
      body.vUp = 0;
      let at = -1;
      for (let f = 0; f < 180 && at < 0; f += 1) {
        body.velocity.set(0, 0, 0);
        body.move(DT);
        physics.step(DT);
        if (body.grounded) at = f;
      }
      if (at < 0) wrong += 1;
      console.log(`  let go ${below} m under a lip, her middle ${out} m past it: ${at < 0 ? 'still held up in the air after 3 s  WRONG' : `on her feet after ${(at * DT).toFixed(2)} s, at y ${body.feet.y.toFixed(2)}`}`);
    }
  }
  body.dispose();
}
// Held up in a slot narrower than her: the far side of a standing carriage
// (#895, check:solids-line, seed 5, Sunny Side). The step she walks out by is
// measured from her feet, where the rail's edge holds her — from the ballast
// under her the rail's 0.67 m is past her 0.62 m step, and she could not move
// a centimetre in any direction (the train waits for anyone beside it).
for (const startX of [0.63, 0.75]) {
  for (const way of ['out over the rail', 'along the slot', 'back along the slot'] as const) {
    const physics = new Physics();
    const R = physics.R;
    const gap = 1.135;
    physics.addStatic(R.ColliderDesc.cuboid(30, 0.5, 30).setTranslation(0, -0.5, 0), 'floor');
    physics.addStatic(R.ColliderDesc.cuboid(0.08, 0.555, 1.3).setTranslation(-0.08, 0.555, 0), 'carriage side');
    physics.addStatic(R.ColliderDesc.cuboid(0.045, 0.05, 6).setTranslation(gap + 0.045, 0.62, 0), 'fence rail');
    for (const z of [-3.0, -0.6, 1.8, 4.2]) physics.addStatic(R.ColliderDesc.cylinder(0.475, 0.11).setTranslation(gap + 0.045, 0.48, z), 'fence post');
    physics.flush();
    const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'her');
    body.place(startX, 1.25, 0);
    body.vUp = 0;
    for (let f = 0; f < 180; f += 1) {
      body.velocity.set(0, 0, 0);
      body.move(DT);
      physics.step(DT);
    }
    const rested = body.feet.clone();
    for (let f = 0; f < 120; f += 1) {
      if (way === 'out over the rail') body.velocity.set(PLAYER_MAX_SPEED, 0, 0);
      else body.velocity.set(0, 0, way === 'along the slot' ? PLAYER_MAX_SPEED : -PLAYER_MAX_SPEED);
      body.move(DT);
      physics.step(DT);
    }
    const moved = Math.hypot(body.feet.x - rested.x, body.feet.z - rested.z);
    const asked = way === 'out over the rail';
    const ok = !asked || body.feet.x > gap + 0.3;
    if (!ok) wrong += 1;
    console.log(`  held in a ${gap} m slot between a carriage's side and the fence (dropped ${startX} m out, at rest ${rested.y.toFixed(2)} m up): walking ${way} she went ${moved.toFixed(2)} m${asked ? (ok ? ', over the rail' : ', still inside the rail  WRONG') : ' (reported, not asked)'}`);
    body.dispose();
  }
}
console.log(wrong ? `WRONG: ${wrong} case(s) left her held up where she could not get on` : 'she is never left hanging');
process.exit(wrong ? 1 : 0);
