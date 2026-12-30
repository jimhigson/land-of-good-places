/**
 * **`check:ball-pit-far` — far off, the ball pit is one dome and its balls
 * cost nothing; near, every ball is back at rest.**
 *
 * The park `LGP_SEED` names, its own frame loop, and the game's own question of
 * the pit after each frame (`BallPit.chooseFor`) through a camera of this
 * check's, so big and so far on the screen as each part says:
 *
 * 1. **The switch** is where one ball is so many pixels on the screen, whatever
 *    the lens: found by backing off with a narrow lens and with a wide one, the
 *    two must agree. Coming in again it lies nearer: no flicker on the line.
 * 2. **Far off**: the heap kicked as hard as a child can, then the camera taken
 *    away. From the next step on no ball's body moves, no ball is drawn, the
 *    dome is, and two children playing in the pit wake nothing; they stand on
 *    its floor, and the dome dips round them. A child's kick is still answered.
 * 3. **Near again**: all {@link BALL_PIT_COUNT} balls drawn, in the bowl, at
 *    rest, clear of whoever stands there, and none thrown.
 * 4. **To and fro {@link TIMES} times**, kicked each time, children in it: no
 *    ball lost, and every one still meets the next (woken, the heap stands).
 * 5. **Out of sight** the same: off the screen, and with her indoors.
 * 6. **With her in it** it never stops, however far off the camera is.
 *
 * The control: near and kicked, the same counts must see balls move.
 *
 * Shown red, 30 December 2026, park 5: with `stopPhysics` never called for the
 * size on the screen, 1 and 2 (1100 awake, one moved 10.7 m in 2 s); with
 * `meetLoose` and `keepStopped` left out, 2; with `clearOfPeople` left out, 3
 * (9 balls inside a child); with `partFor` left out, 2 (the dome 1.78 m up a
 * child 1.3 m tall, 1.03 m with it).
 */
import './headless-canvas.mjs';
import { InstancedMesh, type Mesh, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { BALL_PIT_COUNT } from '../src/core/constants.ts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { Player } from '../src/entities/Player.ts';
import { CharacterBody } from '../src/physics/CharacterBody.ts';
import { BALL_RADIUS } from '../src/world/building/BallPit.ts';
import { BALL_PIT_DEPTH, BALL_PIT_WALL_FOOT_RADIUS } from '../src/world/building/ballPitSize.ts';
import { buildHeadlessPark, quietly } from './park-harness.mts';

const DT = 1 / 60;
const TIMES = 20;
/** A ball that has been thrown goes faster than this, metres a second: falling into a gap, one does under 4.5. */
const THROWN = 5;
/** The dome comes no higher on a child 1.3 m tall in it, metres: her eyes are out of it. */
const EYES = 1.1;
/** The lenses the switch is looked for with, degrees: about the walking camera's and a ride's. */
const LENSES = [15, 86] as const;

const failures: string[] = [];
const must = (ok: boolean, what: string): void => {
  if (!ok) failures.push(what);
};
const seed = process.env['LGP_SEED'] ?? '(default)';
const { world, scene } = quietly(() => buildHeadlessPark());
const iso = new IsoCamera();
const player = quietly(() => new Player(world.physics, iso, new Vector3(0, 0, 0)));
scene.add(player.group);
world.attachPlayer(player as never);
if (player.riding) player.letGo();
// The crowd stands still: only this check's two children go near the pit.
world.npcs.update = (): void => {};

const pit = world.building.ballPit;
pit.group.updateWorldMatrix(true, true);
const toWorld = pit.group.matrixWorld.clone();
const toLocal = toWorld.clone().invert();
const turn = pit.group.getWorldQuaternion(new Quaternion());
const inner = pit as unknown as { bodies: { translation(): Vector3; linvel(): Vector3; wakeUp(): void; isSleeping(): boolean; isEnabled(): boolean }[]; wedges: InstancedMesh[]; farHeap: { mesh: Mesh } };
const inPit = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z).applyMatrix4(toWorld);

/** The view: `far` metres off, up and to one side, through a lens `fov` degrees tall; `away`, looking the other way. */
const camera = new PerspectiveCamera(15, 390 / 844, 0.1, 4000);
scene.add(camera);
function look(far: number, fov: number, away = false): void {
  camera.position.copy(inPit(0, far * 0.6, far * 0.8));
  camera.up.set(0, 1, 0).applyQuaternion(turn); // flat-ok: the pit group's own up, turned onto the sphere
  camera.lookAt(away ? inPit(0, far * 1.2, far * 1.6) : inPit(0, 0, 0));
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

const idle = { moveX: 0, moveY: 0, moveAmount: 0, manualMoveActive: false, isDown: () => false, justPressed: () => false, setMouseCaptureActive: (): void => {}, setNavigationMove: (): void => {}, setNavigationSprint: (): void => {} };
let elapsed = 0;

// Two children running round in the pit.
const children = [0, 1].map((k) => new CharacterBody(world.physics, { radius: 0.35, height: 1.3 }, `pit child ${k}`));
let playing = false;
let inIt = false;
let sunk = 0;
/** Round the pit on their own feet at a run; or up out of everybody's way. */
function runAbout(): void {
  children.forEach((child, k) => {
    const round = elapsed * 0.7 + k * Math.PI;
    const to = inPit(Math.sin(round) * 3.5, -BALL_PIT_DEPTH + 0.02, Math.cos(round) * 3.5);
    if (!playing) child.place(...inPit(0, 60, 40 + k * 3).toArray());
    else if (!inIt) child.place(...to.toArray());
    else {
      child.velocity.subVectors(to, child.feet).divideScalar(DT).clampLength(0, 4);
      child.move(DT);
    }
  });
  inIt = playing;
}

function frame(): void {
  elapsed += DT;
  runAbout();
  const context = { dt: DT, elapsed, frame: Math.round(elapsed * 60), input: idle, playerPosition: player.position, cameraForward: iso.forward };
  player.update(context as never);
  world.update(context as never);
  world.physics.step(DT);
  pit.chooseFor(camera);
}
function run(seconds: number): void {
  for (let t = 0; t < seconds; t += DT) frame();
}
const kick = (round = 0): number => pit.kick(inPit(-3 * Math.cos(round), -BALL_PIT_DEPTH, -3 * Math.sin(round)), new Vector3(Math.cos(round), 0, Math.sin(round)).applyQuaternion(turn)); // flat-ok: directions in the pit's own frame, turned onto the sphere
const bodyPlaces = (): Vector3[] => inner.bodies.map((body) => new Vector3().copy(body.translation()));
const most = (a: Vector3[], b: Vector3[]): number => Math.max(...a.map((p, i) => p.distanceTo(b[i]!)));
const fastest = (): number => Math.max(...inner.bodies.map((body) => (body.isEnabled() ? new Vector3().copy(body.linvel()).length() : 0)));
const ballsDrawn = (): number => inner.wedges.reduce((sum, wedge) => sum + (wedge.visible ? wedge.count : 0), 0);
/** Balls out of the bowl or through its floor, as their bodies lie. */
const lost = (): number => bodyPlaces().filter((p) => { p.applyMatrix4(toLocal); return Math.hypot(p.x, p.z) > BALL_PIT_WALL_FOOT_RADIUS || p.y < -BALL_PIT_DEPTH; }).length;
const missing = (): number => inner.bodies.filter((body) => !body.isEnabled()).length;
/** Where the balls are drawn, against where their bodies are. */
const drawnOff = (): number => Math.max(...bodyPlaces().map((p, i) => p.distanceTo(pit.ballPosition(i, new Vector3()))));
const stood = (): number => Math.max(...children.map((child) => Math.abs(child.feet.clone().applyMatrix4(toLocal).y + BALL_PIT_DEPTH))); // flat-ok: in the pit's own frame

/** How far up a child the dome comes, metres over her feet: the corners of it within 0.4 m of her. */
const upTo = (): number => {
  const corners = inner.farHeap.mesh.geometry.getAttribute('position');
  let top = 0;
  for (const child of children) {
    const c = child.feet.clone().applyMatrix4(toLocal);
    for (let v = 0; v < corners.count; v += 1) if (Math.hypot(corners.getX(v) - c.x, corners.getZ(v) - c.z) < 0.4) top = Math.max(top, corners.getY(v) - c.y); // flat-ok: in the pit's own frame
  }
  return top;
};

console.log(`check:ball-pit-far — park ${seed}, ${BALL_PIT_COUNT} balls`);
// She stands well off from the pit, on foot.
const off = inPit(45, 0, 0);
player.teleport(off.x, off.z, 0);
look(20, 86);
run(1);

// The control: near and kicked, the counts below see it.
{
  const before = bodyPlaces();
  const sent = kick();
  run(0.5);
  const moved = most(before, bodyPlaces());
  console.log(`control: near, ${sent} balls kicked, one of them ${moved.toFixed(2)} m on in half a second, ${pit.ballsAwake} awake, ${ballsDrawn()} drawn`);
  must(!pit.isStopped && moved > 1 && pit.ballsAwake > 0 && ballsDrawn() === BALL_PIT_COUNT, 'near and kicked, no ball was seen to move: the instrument is blind');
  run(6);
}

// 1. The switch.
const switchAt: { fov: number; stops: number; starts: number; px: number }[] = [];
for (const fov of LENSES) {
  const px = (far: number): number => (BALL_RADIUS * 1748) / 2 / Math.tan((fov * Math.PI) / 360) / far;
  let far = 15;
  look(far, fov);
  run(0.1);
  while (!pit.isStopped && far < 3000) {
    far *= 1.01;
    look(far, fov);
    frame();
  }
  const stops = far;
  const ballsThen = ballsDrawn();
  while (pit.isStopped && far > 1) {
    far /= 1.01;
    look(far, fov);
    frame();
  }
  switchAt.push({ fov, stops, starts: far, px: px(stops) });
  console.log(`1. through a ${fov}° lens it stops ${stops.toFixed(0)} m from the middle (a ball there ${px(stops).toFixed(1)} px in radius on a phone's 1748; ${ballsThen} balls drawn) and starts again ${far.toFixed(0)} m from it`);
  must(stops < 3000 && ballsThen === 0, `through a ${fov}° lens the balls are never one dome`);
  must(far < stops * 0.95, `through a ${fov}° lens it starts again ${far.toFixed(1)} m off, having stopped at ${stops.toFixed(1)}: it flickers on the line`);
}
must(switchAt[0]!.stops > switchAt[1]!.stops * 3, 'the switch is a distance and not a size: a narrow lens does not move it');

/** Goes far off, straight after a kick, and says what the balls do there. */
function goFar(what: string, view: () => void, dome: boolean): void {
  playing = true;
  look(20, 86);
  run(0.3);
  kick(elapsed);
  run(0.3);
  view();
  run(1.2);
  must(pit.isStopped, `${what}: the balls' physics goes on`);
  // The heap laid again takes a few steps, and then nothing.
  run(0.3);
  const before = bodyPlaces();
  let awake = 0;
  let furthest = 0;
  let covered = 0;
  for (let t = 0; t < 2; t += DT) {
    frame();
    furthest = Math.max(furthest, most(before, bodyPlaces()));
    awake = Math.max(awake, inner.bodies.filter((body) => !body.isSleeping()).length);
    sunk = Math.max(sunk, stood());
    covered = Math.max(covered, upTo());
  }
  const answered = kick();
  console.log(`2. ${what}: in 2 s with two children running through it a ball's body moved ${(furthest * 1000).toFixed(1)} mm at most, ${awake} ever awake; ${ballsDrawn()} balls drawn, the dome ${inner.farHeap.mesh.visible ? 'is' : 'is not'}; the children's feet ${(sunk * 1000).toFixed(0)} mm off the floor at most${dome ? `, the dome up to ${covered.toFixed(2)} m on them` : ''}; a kick answers ${answered}`);
  must(furthest === 0 && awake === 0, `${what}: ${awake} balls awake, one moved ${(furthest * 1000).toFixed(1)} mm`);
  if (dome) must(ballsDrawn() === 0 && inner.farHeap.mesh.visible, `${what}: ${ballsDrawn()} balls drawn, the dome ${inner.farHeap.mesh.visible ? '' : 'not '}drawn`);
  if (dome) must(covered > 0 && covered < EYES, `${what}: the dome comes ${covered.toFixed(2)} m up a child in it, over her eyes`);
  must(sunk < 0.1, `${what}: a child in the pit stands ${sunk.toFixed(2)} m off its floor`);
  must(answered > 0, `${what}: a child's kick finds no balls`);
}

/** Comes near again: every ball back, at rest, clear of the children. */
function comeNear(what: string): void {
  look(20, 86);
  // The bodies where the balls are the moment it starts.
  pit.chooseFor(camera);
  const off = drawnOff();
  let caught = 0;
  const places = bodyPlaces();
  for (const child of children) {
    const c = child.collider.translation();
    for (const p of places) if (p.distanceTo(c as Vector3) < 0.35 + BALL_RADIUS - 0.03) caught += 1;
  }
  let speed = 0;
  playing = false;
  for (let t = 0; t < 2; t += DT) {
    frame();
    speed = Math.max(speed, fastest());
  }
  const gone = lost();
  console.log(`3. ${what}: ${ballsDrawn()} balls drawn, ${(off * 1000).toFixed(0)} mm at most from their bodies as it started, ${caught} inside a child; in the 2 s after the fastest did ${speed.toFixed(2)} m/s; ${gone} out of the bowl, ${missing()} missing`);
  must(!pit.isStopped && ballsDrawn() === BALL_PIT_COUNT && !inner.farHeap.mesh.visible, `${what}: ${ballsDrawn()} balls drawn of ${BALL_PIT_COUNT}`);
  must(off < 0.05, `${what}: a ball is drawn ${off.toFixed(2)} m from its body`);
  must(caught === 0, `${what}: ${caught} balls inside a child`);
  must(speed < THROWN, `${what}: a ball thrown at ${speed.toFixed(1)} m/s`);
  must(gone === 0 && missing() === 0, `${what}: ${gone} balls out of the bowl, ${missing()} missing`);
}

const FAR = switchAt[1]!.stops * 1.5;
goFar('far off', () => look(FAR, 86), true);
comeNear('near again');

// 5. Out of sight.
goFar('off the screen', () => look(20, 86, true), false);
comeNear('back on the screen');
goFar('indoors', () => { pit.group.visible = false; }, false);
pit.group.visible = true;
comeNear('out again');

// 4. To and fro.
{
  let worst = 0;
  for (let k = 0; k < TIMES; k += 1) {
    playing = true;
    look(20, 86);
    run(0.2);
    kick(k * 1.7);
    // Sometimes back before the heap is laid again.
    run(0.4);
    look(FAR, 86);
    run(k % 3 === 0 ? 0.05 : 0.5);
    look(20, 86);
    frame();
    playing = false;
    for (let t = 0; t < 0.6; t += DT) {
      frame();
      worst = Math.max(worst, fastest());
    }
  }
  run(8);
  for (const body of inner.bodies) body.wakeUp();
  run(1);
  const gone = lost();
  const top = Math.max(...bodyPlaces().map((p) => p.applyMatrix4(toLocal).y)) + BALL_PIT_DEPTH; // flat-ok: in the pit's own frame
  console.log(`4. to and fro ${TIMES} times, kicked each time: ${gone} out of the bowl, ${missing()} missing, the fastest ${worst.toFixed(1)} m/s; woken, the heap stands ${top.toFixed(2)} m high and the fastest does ${fastest().toFixed(2)} m/s`);
  must(gone === 0 && missing() === 0, `after ${TIMES} times to and fro ${gone} balls are out of the bowl and ${missing()} missing`);
  must(top > BALL_RADIUS * 4, `after ${TIMES} times to and fro the heap is ${top.toFixed(2)} m high: its balls do not hold each other up`);
}

// 6. With her in it.
{
  const at = inPit(3, -BALL_PIT_DEPTH, 0);
  player.teleportTo(at.x, at.y, at.z, 0);
  look(FAR * 2, 86);
  run(2);
  console.log(`6. with her in the pit and the camera ${(FAR * 2).toFixed(0)} m off, the physics ${pit.isStopped ? 'has STOPPED' : 'goes on'}`);
  must(!pit.isStopped, 'with her in the pit the balls stop');
}

if (failures.length > 0) {
  for (const f of failures) console.log(`FAIL ${f}`);
  process.exit(1);
}
console.log('ok');
