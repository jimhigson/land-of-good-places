import '../headless-canvas.mjs';
import { Object3D, Vector3 } from 'three';
import { loadPhysics } from '../../src/physics/rapier.ts';
import { Physics } from '../../src/physics/Physics.ts';
import { CharacterBody, DEFAULT_RULES } from '../../src/physics/CharacterBody.ts';
const R = await loadPhysics();
// flat-ok: a flat test floor of its own, not the park's sphere.
const FLAT = (_x: number, _y: number, _z: number, t: Vector3) => t.set(0, 1, 0);
const p = new Physics();
p.addStatic(R.ColliderDesc.cuboid(50, 0.5, 50).setTranslation(0, -0.5, 0), 'floor');
const deck = new Object3D();
deck.position.set(0, 0.3, 0);
p.addMover(deck, [R.ColliderDesc.cuboid(2, 0.3, 2)], 'deck');
p.stepWorld();
const b = new CharacterBody(p, { radius: 0.62, height: 2.12 }, 'her', DEFAULT_RULES, FLAT);
b.place(0, 0.6, 0);
for (let i = 0; i < 30; i += 1) { b.move(1 / 60); p.step(); }
const mode = process.argv[2] ?? 'x';
for (let i = 0; i < 8; i += 1) {
  if (mode.includes('x')) deck.position.x += 3 / 60;
  if (mode.includes('y')) deck.position.y += 1 / 60;
  if (mode.includes('r')) deck.rotation.y += 0.2 / 60;
  b.velocity.set(0, 0, 0);
  const before = b.feet.clone();
  b.move(1 / 60);
  const afterMove = b.feet.clone();
  p.step();
  console.log(i, 'move', afterMove.clone().sub(before).toArray().map((v) => v.toFixed(4)).join(','), 'carried', b.carried.toArray().map((v) => v.toFixed(4)).join(','), 'pushed', b.pushed.toArray().map((v) => v.toFixed(4)).join(','), 'ground', b.ground ? p.infoOf(b.ground)?.what : null, 'body', JSON.stringify(p.moverOf(b.ground!)?.body.translation()));
}
