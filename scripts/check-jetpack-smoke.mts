/**
 * **What a jet pack has thrown out is the world's, not hers.** Jim, 31 Dec 2026:
 * *"jetpack smoke isn't right, it rotates with the player after they fired it
 * out"*.
 *
 * A pack burns, flies, and turns right round; each puff is followed from the
 * numbers the graphics card is handed:
 *
 * 1. nothing that had left when she began to turn goes anywhere but on along
 *    its own way;
 * 2. what leaves while she turns leaves from where the nozzles are then, down
 *    the pack's own down then, as fast as she is going then;
 * 3. it ends: a moment after the pack goes out there is nothing in the air, and
 *    nothing drawn; and somebody put on the other side of the park leaves her
 *    smoke behind;
 * 4. a picture of a pack (`hold`) has its fire in it at once.
 *
 * Proved red with `--mutate=worn` (what is in the air turns with her, as it did
 * before) and `--mutate=still` (it does not leave with her speed).
 *
 * No browser: how it looks is not seen here.
 */
import './headless-canvas.mjs';
import { type BufferGeometry, Matrix4, type Mesh, Object3D, PerspectiveCamera, Quaternion, Scene, type ShaderMaterial, Vector3, type WebGLRenderer } from 'three';
import { CLOCK, THROWN } from '../src/art/effects/flyingSparks.ts';
import { PackFires } from '../src/art/effects/packFires.ts';
import type { PackFire } from '../src/art/models/jetpack.ts';
import { PERIOD } from '../src/minigames/ferrisWheel/boosterFire.ts';

const DT = 1 / 60;
const mutate = process.argv.find((arg) => arg.startsWith('--mutate='))?.slice('--mutate='.length) ?? '';
const problems: string[] = [];
const check = (good: boolean, why: string): void => {
  if (!good) problems.push(why);
};

const scene = new Scene();
const camera = new PerspectiveCamera(40, 1, 0.1, 500);
camera.position.set(0, 12, 16); // flat-ok: only somewhere to look from
camera.updateMatrixWorld();
const wearer = new Object3D();
// Somewhere round the ball, where up is not the world's.
const tilt = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.4);
wearer.quaternion.copy(tilt);
wearer.position.set(30, -8, 4); // flat-ok: only somewhere to be
scene.add(wearer);
const pack: PackFire = { at: wearer, thrust: 1 };
const fires = new PackFires([pack]);
scene.add(fires.root);
const mesh = fires.root.children[0] as Mesh<BufferGeometry, ShaderMaterial>;
const { data } = mesh.geometry.getAttribute('aThrown') as unknown as { data: { array: Float32Array } };
const thrown = data.array;
const lives = mesh.geometry.getAttribute('aLife');

let time = CLOCK - 1.2; // the clock comes round while we look
const was = new Matrix4();
const tick = (move: () => void): void => {
  was.copy(wearer.matrixWorld).invert();
  time += DT;
  move();
  scene.updateMatrixWorld();
  fires.update(time);
  if (mutate === 'worn') {
    const turned = new Matrix4().multiplyMatrices(wearer.matrixWorld, was);
    for (let o = 0; o < thrown.length; o += THROWN) {
      new Vector3().fromArray(thrown, o).applyMatrix4(turned).toArray(thrown, o);
      new Vector3().fromArray(thrown, o + 3).transformDirection(turned).multiplyScalar(new Vector3().fromArray(thrown, o + 3).length()).toArray(thrown, o + 3);
    }
  }
  if (mesh.visible) mesh.onBeforeRender({} as WebGLRenderer, scene, camera, mesh.geometry, mesh.material, null as never);
};

interface Puff {
  readonly i: number;
  readonly birth: number;
  readonly at: Vector3;
  readonly age: number;
}
/** Everything in the air at `seconds`, where the shader draws it. */
const inTheAir = (seconds = time): Puff[] => {
  const all: Puff[] = [];
  for (let i = 0; i < mesh.geometry.instanceCount!; i += 1) {
    const o = i * THROWN;
    const birth = thrown[o + 6]!;
    const age = (((seconds - birth) % CLOCK) + CLOCK) % CLOCK;
    if (age >= thrown[o + 7]!) continue;
    const k = lives.getZ(i);
    all.push({ i, birth, age, at: new Vector3().fromArray(thrown, o).addScaledVector(new Vector3().fromArray(thrown, o + 3), (1 - Math.exp(-k * age)) / k) });
  }
  return all;
};

// ------------------------------------------------------------ 1. she turns

for (let i = 0; i < 2 / DT; i += 1) tick(() => undefined);
const before = inTheAir();
check(before.length > 40, `${before.length} puffs in the air of a pack burning hard`);
const straightDown = new Vector3(0, -1, 0).applyQuaternion(tilt); // flat-ok: her own down, turned to where she stands
const old = before.filter(({ age }) => age > 0.1);
const wrong = old.filter(({ at }) => at.clone().sub(wearer.position).normalize().dot(straightDown) < 0.8);
check(wrong.length < old.length * 0.05, `${wrong.length} of ${old.length} puffs did not go down the pack's own down`);
// Where each would go by itself, however anybody moves.
const TURNS = 0.3;
const expected = new Map(inTheAir(time + TURNS).map((puff) => [`${puff.i}:${puff.birth}`, puff.at]));
const spin = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (Math.PI * DT) / TURNS); // flat-ok: about her own up
for (let i = 0; i < Math.round(TURNS / DT); i += 1) {
  tick(() => {
    wearer.quaternion.multiply(spin);
    wearer.rotateX(0.02);
  });
}
let followed = 0;
let furthest = 0;
for (const puff of inTheAir()) {
  const should = expected.get(`${puff.i}:${puff.birth}`);
  if (!should) continue;
  followed += 1;
  furthest = Math.max(furthest, should.distanceTo(puff.at));
}
check(followed > 10, `only ${followed} of what had left before she turned were still in the air after`);
check(furthest < 0.01, `she turned right round, and what had already left went up to ${furthest.toFixed(2)} m out of its own way with her`);

// ------------------------------------------------ 2. what leaves as she flies

const GOES = new Vector3(5, 1, -3);
for (let i = 0; i < 1 / DT; i += 1) {
  tick(() => {
    wearer.position.addScaledVector(GOES, DT);
    wearer.quaternion.multiply(spin);
  });
}
if (mutate === 'still') for (let o = 0; o < thrown.length; o += THROWN) for (let j = 0; j < 3; j += 1) thrown[o + 3 + j]! -= GOES.getComponent(j);
const mean = new Vector3();
const young = inTheAir().filter(({ age }) => age < 0.05);
const down = new Vector3(0, -1, 0).applyQuaternion(wearer.getWorldQuaternion(new Quaternion())); // flat-ok: her own down
for (const { i, at, age } of young) {
  const own = new Vector3().fromArray(thrown, i * THROWN + 3);
  mean.add(own);
  const off = at.distanceTo(wearer.position);
  if (off > 0.8 + 5 * age) problems.push(`one that left ${(age * 1000).toFixed(0)} ms ago is ${off.toFixed(2)} m from her`);
}
mean.divideScalar(Math.max(1, young.length));
const sideways = mean.clone().sub(GOES);
check(young.length > 5, `${young.length} puffs new from the nozzle`);
check(sideways.clone().normalize().dot(down) > 0.95, `flying at ${GOES.length().toFixed(1)} m/s, what leaves goes ${mean.toArray().map((n) => n.toFixed(1)).join(', ')} m/s: not her speed and down out of the pack`);

// -------------------------------------------------- 3. put elsewhere, and out

const here = wearer.position.clone();
tick(() => wearer.position.set(-60, -20, 50)); // flat-ok: only somewhere else
tick(() => undefined);
const between = inTheAir().filter(({ at }) => at.distanceTo(wearer.position) > 6 && at.distanceTo(here) > 8);
check(between.length === 0, `put on the other side of the park, she left ${between.length} puffs on the way there`);
pack.thrust = 0;
tick(() => undefined);
check(mesh.visible && inTheAir().length > 0, 'what was in the air when the pack went out was gone at once');
for (let i = 0; i < (PERIOD + 0.1) / DT; i += 1) tick(() => undefined);
check(!mesh.visible && inTheAir().length === 0, `${PERIOD} s after the pack went out there are ${inTheAir().length} puffs in the air`);

// ------------------------------------------------------------- 4. a picture

pack.thrust = 1;
const picture = new PackFires([pack], 4);
picture.hold(3);
const held = ((picture.root.children[0] as Mesh).geometry.getAttribute('aThrown') as unknown as { data: { array: Float32Array } }).data.array;
let lit = 0;
for (let o = 0; o < held.length; o += THROWN) if (held[o + 7]! > 3 - held[o + 6]!) lit += 1;
check(lit > before.length * 0.7, `a picture of a pack burning has ${lit} puffs in it, against ${before.length}`);

process.stderr.write(
  `check:jetpack-smoke: ${before.length} puffs in the air; she turned right round in ${TURNS} s and ${followed} already out went at most ${(furthest * 1000).toFixed(1)} mm with her. Nothing here says how it looks.\n`,
);
if (problems.length > 0) {
  console.error(`check:jetpack-smoke FAILED\n  - ${problems.slice(0, 12).join('\n  - ')}`);
  process.exit(1);
}
console.log('check:jetpack-smoke OK');
process.exit(0);
