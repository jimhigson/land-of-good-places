/**
 * **How high a top her running jump lands her on**, on her real body.
 *
 * A bare physics world: a floor, and a block `h` tall two metres deep ahead of
 * her. She runs at it at top speed and jumps at every take-off point from
 * 3 m short of it to touching it; a height counts as reached when any take-off
 * leaves her standing on its top a second later. Printed: the tallest block
 * reached, against `JUMP_APEX_HEIGHT` (where her feet get to in the open).
 *
 * `--control`: the block 0.3 m tall, which any jump must land on, and 4 m,
 * which none may — the instrument has to tell those apart before its number
 * means anything.
 */
import { Physics } from '../../src/physics/Physics.ts';
import { loadPhysics } from '../../src/physics/rapier.ts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { JUMP_SPEED, PLAYER_MAX_SPEED, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { JUMP_APEX_HEIGHT } from '../../src/entities/Player.ts';

await loadPhysics();
const DT = 1 / 60;
const CONTROL = process.argv.includes('--control');

function lands(h: number): { landed: boolean; best: number } {
  const physics = new Physics();
  const R = physics.R;
  physics.addStatic(R.ColliderDesc.cuboid(30, 0.5, 30).setTranslation(0, -0.5, 0), 'floor');
  physics.addStatic(R.ColliderDesc.cuboid(1, h / 2, 2).setTranslation(2, h / 2, 0), 'block');
  physics.flush();
  const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'her');
  let best = 0;
  for (let takeoff = -3; takeoff <= 1.0001; takeoff += 0.05) {
    body.place(-8, 0.02, 0);
    let jumped = false;
    for (let f = 0; f < 150; f += 1) {
      body.velocity.set(PLAYER_MAX_SPEED, 0, 0);
      // Her front reaching the take-off point, on the ground: jump.
      if (!jumped && body.feet.x + PLAYER_RADIUS >= takeoff && body.supported) {
        body.vUp = JUMP_SPEED;
        jumped = true;
      }
      // Once over the block's far edge, stop: on its top is what we ask.
      if (body.feet.x > 2.6) body.velocity.set(0, 0, 0);
      body.move(DT);
      physics.step(DT);
    }
    if (body.grounded && body.feet.y > h - 0.05 && body.feet.x > 1 && body.feet.x < 3) best = Math.max(best, body.feet.y);
  }
  return { landed: best > 0, best };
}

if (CONTROL) {
  const low = lands(0.3);
  const high = lands(4);
  console.log(`control: 0.3 m block landed ${low.landed} (must be true); 4 m block landed ${high.landed} (must be false)`);
  process.exit(low.landed && !high.landed ? 0 : 1);
}
let reached = 0;
for (let h = 0.5; h <= 3.0001; h += 0.1) {
  const r = lands(h);
  if (r.landed) reached = h;
  console.log(`  ${h.toFixed(1)} m block: ${r.landed ? `landed (feet ${r.best.toFixed(2)})` : 'not reached'}`);
}
console.log(`tallest top her running jump lands on: ${reached.toFixed(1)} m; her jump's apex in the open: ${JUMP_APEX_HEIGHT.toFixed(2)} m`);
