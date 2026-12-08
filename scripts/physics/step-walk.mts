/**
 * **Which blocks her walk steps up onto**, on her real body, no jump.
 *
 * A bare physics world: a floor, and a block `h` tall ahead of her. She walks
 * into it at half her top speed for two seconds; printed for each height is
 * whether she ended on its top. Everything up to her step
 * (`BUILDING_STEP_UP`, through `CharacterBody`'s rules) should be stepped
 * onto, and nothing over it.
 *
 * `--trace=h`: her height frame by frame walking into one block `h` tall, and
 * what she reports standing on.
 *
 * Found 8 Dec 2026 (#891), still open: walking, she gets onto 0.65, 0.67,
 * 0.72 and 0.75 m blocks but not 0.70 or 0.80 (step 0.62). Traced at 0.72:
 * the frame before the step her ground probe reports the block while her feet
 * are on the floor, the controller's step then lifts her 0.61 m to hang
 * against its edge, and her rounded bottom rides the edge up over six frames.
 */
import { Physics } from '../../src/physics/Physics.ts';
import { loadPhysics } from '../../src/physics/rapier.ts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { BUILDING_STEP_UP, PLAYER_MAX_SPEED, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';

await loadPhysics();
const DT = 1 / 60;
const TRACE = process.argv.find((a) => a.startsWith('--trace='));

function walkInto(h: number, trace: boolean): { onTop: boolean; y: number } {
  const physics = new Physics();
  const R = physics.R;
  physics.addStatic(R.ColliderDesc.cuboid(30, 0.5, 30).setTranslation(0, -0.5, 0), 'floor');
  physics.addStatic(R.ColliderDesc.cuboid(2, h / 2, 2).setTranslation(3, h / 2, 0), 'block');
  physics.flush();
  const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'her');
  body.place(-3, 0.02, 0);
  let lastY = body.feet.y;
  for (let f = 0; f < 120; f += 1) {
    body.velocity.set(PLAYER_MAX_SPEED / 2, 0, 0);
    body.move(DT);
    physics.step(DT);
    if (trace && Math.abs(body.feet.y - lastY) > 1e-4) {
      const on = body.ground ? physics.infoOf(body.ground)?.what : '-';
      console.log(`  frame ${f}: x ${body.feet.x.toFixed(3)} feet ${body.feet.y.toFixed(3)} (${(body.feet.y - lastY).toFixed(3)}) grounded ${body.grounded} on ${on}`);
    }
    lastY = body.feet.y;
  }
  return { onTop: body.feet.y > h - 0.05 && body.feet.x > 1, y: body.feet.y };
}

if (TRACE) {
  walkInto(Number(TRACE.split('=')[1]), true);
} else {
  let wrong = 0;
  for (const h of [0.2, 0.4, 0.6, 0.62, 0.65, 0.67, 0.7, 0.72, 0.75, 0.8, 0.9]) {
    const r = walkInto(h, false);
    const should = h <= BUILDING_STEP_UP + 0.005;
    if (r.onTop !== should) wrong += 1;
    console.log(`  ${h.toFixed(2)} m: ${r.onTop ? 'stepped onto' : 'stopped by'} it (feet ${r.y.toFixed(3)})${r.onTop !== should ? '  ← WRONG' : ''}`);
  }
  console.log(`her step is ${BUILDING_STEP_UP} m: ${wrong} block heights answered wrongly`);
  process.exit(wrong === 0 ? 0 : 1);
}
