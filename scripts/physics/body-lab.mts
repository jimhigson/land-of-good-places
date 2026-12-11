/**
 * The character body on a test bench: flat floor, one obstacle at a time.
 */
import '../headless-canvas.mjs';
import { Object3D, Vector3 } from 'three';
import { loadPhysics } from '../../src/physics/rapier.ts';
import { Physics } from '../../src/physics/Physics.ts';
import { CharacterBody, DEFAULT_RULES } from '../../src/physics/CharacterBody.ts';

const R = await loadPhysics();
// flat-ok: the lab's own world is a flat test floor, not the park's sphere.
const FLAT = (_x: number, _y: number, _z: number, t: Vector3) => t.set(0, 1, 0);
const SHAPE = { radius: 0.62, height: 2.12 };

function bench(name: string, build: (p: Physics) => void, run: (b: CharacterBody, p: Physics) => string) {
  const p = new Physics();
  p.addStatic(R.ColliderDesc.cuboid(50, 0.5, 50).setTranslation(0, -0.5, 0), 'floor');
  build(p);
  p.stepWorld();
  const b = new CharacterBody(p, SHAPE, 'her', DEFAULT_RULES, FLAT);
  console.log(name.padEnd(34), run(b, p));
  b.dispose();
  p.dispose();
}

function walk(b: CharacterBody, p: Physics, vx: number, vz: number, seconds: number, dt = 1 / 60) {
  let maxY = -Infinity;
  for (let t = 0; t < seconds; t += dt) {
    b.velocity.set(vx, 0, vz);
    b.move(dt);
    p.step();
    maxY = Math.max(maxY, b.feet.y);
  }
  return maxY;
}

const f = (v: number) => v.toFixed(3);
for (const h of [0.2, 0.32, 0.44, 0.6, 0.62, 0.64, 0.7, 0.75, 0.84, 1.0]) {
  bench(`walk into a ${h} m block`, (p) => p.addStatic(R.ColliderDesc.cuboid(1, h / 2, 2).setTranslation(0, h / 2, 3), 'block'), (b, p) => {
    b.place(0, 0, 0);
    const top = walk(b, p, 0, 7.4, 1.0);
    return `highest ${f(top)} feet y ${f(b.feet.y)} z ${f(b.feet.z)}`;
  });
}
// The tallest edge she walks onto without jumping, found by halving, at a
// stroll, a walk and a sprint, and at 30, 60 and 120 frames a second. The
// game's step is BUILDING_STEP_UP; this must sit just over it, every time.
function climbs(h: number, speed: number, dt: number): boolean {
  const p = new Physics();
  p.addStatic(R.ColliderDesc.cuboid(50, 0.5, 50).setTranslation(0, -0.5, 0), 'floor');
  p.addStatic(R.ColliderDesc.cuboid(1, h / 2, 2).setTranslation(0, h / 2, 3), 'block');
  p.stepWorld();
  const b = new CharacterBody(p, SHAPE, 'her', DEFAULT_RULES, FLAT);
  b.place(0, 0, 0);
  const top = walk(b, p, 0, speed, 6 / speed + 0.5, dt);
  b.dispose();
  p.dispose();
  return top > h - 0.05;
}
for (const speed of [2, 7.4, 11.1]) {
  const row: string[] = [];
  for (const fps of [30, 60, 120]) {
    let lo = 0.2;
    let hi = 1.2;
    for (let i = 0; i < 12; i += 1) {
      const mid = (lo + hi) / 2;
      if (climbs(mid, speed, 1 / fps)) lo = mid;
      else hi = mid;
    }
    row.push(`${fps} fps ${f(lo)}`);
  }
  console.log(`tallest step at ${speed} m/s`.padEnd(34), row.join('  '));
}

bench('stairs 0.32 x 0.4', (p) => {
  for (let i = 0; i < 8; i += 1) p.addStatic(R.ColliderDesc.cuboid(1.5, (0.32 * (i + 1)) / 2, 0.2).setTranslation(0, (0.32 * (i + 1)) / 2, 2 + i * 0.4 + 0.2), 'tread');
  p.addStatic(R.ColliderDesc.cuboid(1.5, 1.28, 3).setTranslation(0, 1.28, 2 + 3.2 + 3), 'landing');
}, (b, p) => {
  b.place(0, 0, 0);
  const top = walk(b, p, 0, 7.4, 1.2);
  return `highest ${f(top)} feet y ${f(b.feet.y)} z ${f(b.feet.z)} (landing 2.56)`;
});
for (const deg of [20, 35, 45, 49, 52, 60]) {
  bench(`ramp ${deg} deg`, (p) => {
    const a = (deg * Math.PI) / 180;
    const len = 10;
    const q = { x: -Math.sin(a / 2), y: 0, z: 0, w: Math.cos(a / 2) };
    p.addStatic(R.ColliderDesc.cuboid(2, 0.1, len / 2).setTranslation(0, Math.sin(a) * len / 2 - 0.1, 2 + Math.cos(a) * len / 2).setRotation(q), 'ramp');
  }, (b, p) => {
    b.place(0, 0, 0);
    walk(b, p, 0, 7.4, 1.5);
    return `feet y ${f(b.feet.y)} z ${f(b.feet.z)}`;
  });
}
bench('walk off a 0.44 bench', (p) => p.addStatic(R.ColliderDesc.cuboid(2, 0.22, 2).setTranslation(0, 0.22, 0), 'bench'), (b, p) => {
  b.place(0, 0.44, 0);
  let airborneFrames = 0;
  for (let t = 0; t < 1; t += 1 / 60) {
    b.velocity.set(0, 0, 7.4);
    b.move(1 / 60);
    p.step();
    if (!b.grounded) airborneFrames += 1;
  }
  return `feet y ${f(b.feet.y)} z ${f(b.feet.z)} airborne frames ${airborneFrames}`;
});
bench('walk off a 2 m ledge', (p) => p.addStatic(R.ColliderDesc.cuboid(2, 1, 2).setTranslation(0, 1, 0), 'ledge'), (b, p) => {
  b.place(0, 2, 0);
  let airborneFrames = 0;
  for (let t = 0; t < 1.2; t += 1 / 60) {
    b.velocity.set(0, 0, 7.4);
    b.move(1 / 60);
    p.step();
    if (!b.grounded) airborneFrames += 1;
  }
  return `feet y ${f(b.feet.y)} z ${f(b.feet.z)} airborne frames ${airborneFrames}`;
});
bench('jump on the spot', () => {}, (b, p) => {
  b.place(0, 0, 0);
  b.move(1 / 60);
  b.vUp = 6.6;
  const top = walk(b, p, 0, 0, 1.0);
  return `apex ${f(top)} (game 1.281) landed ${b.grounded} y ${f(b.feet.y)}`;
});
bench('squeeze: gap 1.0 between blocks', (p) => {
  p.addStatic(R.ColliderDesc.cuboid(1, 1, 1).setTranslation(-1.5, 1, 3), 'a');
  p.addStatic(R.ColliderDesc.cuboid(1, 1, 1).setTranslation(1.5, 1, 3), 'b');
}, (b, p) => {
  b.place(0, 0, 0);
  walk(b, p, 0, 7.4, 1.0);
  return `feet z ${f(b.feet.z)} (blocks start at z 2; capsule front at z+0.62)`;
});
// A platform that moves, carrying her.
{
  const p = new Physics();
  p.addStatic(R.ColliderDesc.cuboid(50, 0.5, 50).setTranslation(0, -0.5, 0), 'floor');
  const deck = new Object3D();
  deck.position.set(0, 0.3, 0);
  p.addMover(deck, [R.ColliderDesc.cuboid(2, 0.3, 2).setTranslation(0, 0, 0)], 'deck');
  p.stepWorld();
  const b = new CharacterBody(p, SHAPE, 'her', DEFAULT_RULES, FLAT);
  b.place(0, 0.6, 0);
  for (let i = 0; i < 30; i += 1) { b.move(1 / 60); p.step(); }
  const start = b.feet.clone();
  for (let i = 0; i < 120; i += 1) {
    deck.position.x += 3 / 60;
    deck.position.y += 1 / 60;
    deck.rotation.y += 0.2 / 60;
    b.velocity.set(0, 0, 0);
    b.move(1 / 60);
    p.step();
  }
  // flat-ok: the lab's own flat world, where up is +Y everywhere.
  console.log('ride a moving deck'.padEnd(34), `moved ${f(b.feet.x - start.x)}, ${f(b.feet.y - start.y)}, ${f(b.feet.z - start.z)} (deck +6, +2, turned 0.4 rad) grounded ${b.grounded}`);
  // A box that walks into her.
  const pusher = new Object3D();
  pusher.position.set(-3, 1, 10);
  p.addMover(pusher, [R.ColliderDesc.cuboid(1, 1, 1)], 'pusher');
  b.place(0, 0, 10);
  for (let i = 0; i < 10; i += 1) { b.move(1 / 60); p.step(); }
  for (let i = 0; i < 120; i += 1) {
    pusher.position.x += 3 / 60;
    b.velocity.set(0, 0, 0);
    b.move(1 / 60);
    p.step();
  }
  console.log('a box walks into her'.padEnd(34), `her x ${f(b.feet.x)} box front ${f(pusher.position.x + 1)} gap ${f(b.feet.x - 0.62 - pusher.position.x - 1)}`);
}
