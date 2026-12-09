/**
 * **She cannot hop out of a pen she cannot reach the top of**: check:hotel
 * probe 33's control pen (walls `JUMP_APEX_HEIGHT + 0.2` = 1.48 m, 0.3 m
 * thick, 5 m inside, a 0.5 m block outside its -Z wall) on a bare floor at the
 * hotel lobby's coordinates (up is plumb there), with her real `Player`. From
 * seven spots inside, sixteen headings, a sprint with a hop every half second
 * for 3 s: none may end outside. And from the block, runs and hops at the
 * wall: she gets in (the control's one way in).
 *
 * Run: `node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs
 * scripts/physics/pen-escape.mts [wall height]`. A wall under her apex is the
 * control: it must let her out of every run.
 *
 * **9 Dec, measured.** With a step in the air (to 31e9b326) her reach was 1.7
 * m and the pen was her apex and a step, 2.0 m: 0 of 112 out; from the block
 * in 35 of 54. Since nothing lifts her past her jump off her feet (#891), her
 * reach is 1.3 m and the pen 1.48 m: 0 of 112 out (and of a 1.4 m pen); a
 * 1.1 m pen lets her out 112 of 112; from the block in 46 of 54. The 2.0 m
 * pen with the 0.5 m block had no way in left (0 of 54).
 */
import '../headless-canvas.mjs';
import { Vector3 } from 'three';
import { loadPhysics } from '../../src/physics/rapier.ts';
await loadPhysics();
const { CollisionWorld } = await import('../../src/world/Collision.ts');
const { RealPlayer } = await import('../realPlayer.mts');
const { upFor } = await import('../../src/world/up.ts');
const { JUMP_APEX_HEIGHT } = await import('../../src/entities/Player.ts');
const { BUILDING_STEP_UP } = await import('../../src/core/constants.ts');
const { LOBBY } = await import('../../src/world/hotel/layout.ts');
const X = LOBBY.originX, Z = LOBBY.originZ, Y = 0;
const up = upFor(X, Y, Z, new Vector3());
if (Math.abs(up.y - 1) > 1e-9) throw new Error(`pen-escape: up is not plumb at the lobby (${up.x}, ${up.y}, ${up.z})`);
const collision = new CollisionWorld();
const physics = collision.physics;
const R = physics.R;
physics.addStatic(R.ColliderDesc.cuboid(20, 0.5, 20).setTranslation(X, Y - 0.5, Z), 'floor');
const PEN_HALF = 2.5, PEN_WALL = 0.15, PEN_TOP = Number(process.argv[2] ?? JUMP_APEX_HEIGHT + 0.2);
const BLOCK_TOP = 0.5, BLOCK_HALF_X = 0.9, BLOCK_HALF_Z = 0.7;
const c = PEN_HALF + PEN_WALL, penHalf = c + PEN_WALL, penY = Y + PEN_TOP / 2;
for (const d of [
  R.ColliderDesc.cuboid(penHalf, PEN_TOP / 2, PEN_WALL).setTranslation(X, penY, Z - c),
  R.ColliderDesc.cuboid(penHalf, PEN_TOP / 2, PEN_WALL).setTranslation(X, penY, Z + c),
  R.ColliderDesc.cuboid(PEN_WALL, PEN_TOP / 2, penHalf).setTranslation(X - c, penY, Z),
  R.ColliderDesc.cuboid(PEN_WALL, PEN_TOP / 2, penHalf).setTranslation(X + c, penY, Z),
]) physics.addStatic(d, 'pen wall');
const blockZ = Z - c - PEN_WALL - BLOCK_HALF_Z;
physics.addStatic(R.ColliderDesc.cuboid(BLOCK_HALF_X, BLOCK_TOP / 2, BLOCK_HALF_Z).setTranslation(X, Y + BLOCK_TOP / 2, blockZ), 'block');
physics.stepWorld();
console.log('PEN_TOP', PEN_TOP.toFixed(2));
const rp = new RealPlayer(collision, X, Z - 8);
const dt = 1 / 60;
const where = () => { const p = rp.player.position; const dx = p.x - X, dz = p.z - Z; return Math.abs(dx) < c - PEN_WALL && Math.abs(dz) < c - PEN_WALL ? 'IN' : Math.abs(dx) < c + PEN_WALL && Math.abs(dz) < c + PEN_WALL ? 'ON WALL' : 'OUT'; };
// From inside: 16 headings, hops every 0.5 s for 3 s.
let escaped = 0, tries = 0;
for (const [sx, sz] of [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6], [1.6, 1.6], [-1.6, -1.6]]) {
  for (let k = 0; k < 16; k += 1) {
    const a = (k / 16) * Math.PI * 2;
    (rp.player as any).velocity.set(0, 0, 0); rp.player.position.set(X + sx!, Y + 0.01, Z + sz!); (rp.player as any).previousPosition.copy(rp.player.position); rp.player.launch(0);
    for (let i = 0; i < 12; i += 1) rp.step(dt, 0, 0, false);
    let maxY = -Infinity; let firstOutAt = -1; const path: string[] = [];
    for (let f = 0; f < 180; f += 1) {
      const t = f * dt;
      const press = t % 0.5 < dt * 0.99 && t > 0.04;
      rp.step(dt, Math.sin(a), Math.cos(a), true, press);
      maxY = Math.max(maxY, rp.player.position.y);
      if (f % 6 === 0) path.push(`${f}:${where()}@${rp.player.position.y.toFixed(2)}${rp.player.isAirborne ? 'a' : 'g'}`);
      if (where() === 'OUT' && firstOutAt < 0) firstOutAt = f;
    }
    tries += 1;
    if (where() !== 'IN') {
      escaped += 1;
      if (escaped <= 4) console.log('from', sx, sz, 'heading', (a * 180 / Math.PI).toFixed(0), 'ended', where(), 'maxY', maxY.toFixed(2), 'firstOut', firstOutAt, '\n   ', path.join(' '));
    }
  }
}
console.log(`from inside a ${PEN_TOP.toFixed(2)} m pen: ${escaped} of ${tries} hop-runs ended outside it`);
const CONTROL = PEN_TOP < JUMP_APEX_HEIGHT;
// From the block: run at the wall and hop, at a few delays and angles.
const ends: Record<string, number> = {};
for (const delay of [0, 0.05, 0.1, 0.15, 0.2, 0.3]) for (const ang of [-20, 0, 20]) for (const start of [-0.5, 0, 0.4]) {
  (rp.player as any).velocity.set(0, 0, 0); rp.player.position.set(X, Y + BLOCK_TOP + 0.01, blockZ + start); (rp.player as any).previousPosition.copy(rp.player.position); rp.player.launch(0);
  for (let i = 0; i < 12; i += 1) rp.step(dt, 0, 0, false);
  const a = (ang * Math.PI) / 180;
  for (let f = 0; f < 150; f += 1) {
    const t = f * dt;
    rp.step(dt, Math.sin(a), Math.cos(a), true, Math.abs(t - delay) < dt / 2);
  }
  for (let f = 0; f < 30; f += 1) rp.step(dt, 0, 0, false);
  const w = where() + (where() === 'ON WALL' ? `@${rp.player.position.y.toFixed(2)}` : '');
  ends[w] = (ends[w] ?? 0) + 1;
}
console.log('hops in from the block:', JSON.stringify(ends));
const wrong = CONTROL ? escaped < tries : escaped > 0 || !(ends['IN'] ?? 0);
console.log(wrong ? `WRONG: ${CONTROL ? 'a pen under her reach held her' : 'she got out of a pen over her reach, or never got in'}` : 'as it should be');
process.exit(wrong ? 1 : 0);
