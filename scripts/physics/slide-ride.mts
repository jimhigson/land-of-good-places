/**
 * **The ginormous slide, ridden in the game's own frame loop** (#891): the
 * real castle boards her (`Building.requestBoardSlide`), every frame runs
 * `World.update` then the physics step (as `Game.tick` does), and she rides
 * until the slide hands her back. One park per run: `LGP_SEED=n`.
 *
 * Prints how long the ride took, her speed down it, how far across the
 * trough she was laid, whether the ride ended because she was stuck or
 * thrown out (it must not), and where she was put down against the ball pit.
 * Exit 1 if the ride never ended, ended early, or put her outside the pit.
 *
 * `--push= --push-below= --friction= --air=` try other tunings of her slide
 * (`slide/SlideBody.ts`'s `SLIDE_TUNING`). `--control=no-chute` takes the
 * chute away before she sets off: she must come out of it at once, or this
 * cannot tell a ride from a fall, and it exits 1.
 */
import '../headless-canvas.mjs';
import { Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { Player } from '../../src/entities/Player.ts';
import { IsoCamera } from '../../src/core/IsoCamera.ts';
import * as layout from '../../src/world/building/layout.ts';
import { SlideBody, SLIDE_TUNING, type SlideTuning } from '../../src/world/slide/SlideBody.ts';

function arg(name: string): number | undefined {
  const found = process.argv.find((a) => a.startsWith(`--${name}=`));
  return found === undefined ? undefined : Number(found.slice(name.length + 3));
}
const CONTROL = process.argv.find((a) => a.startsWith('--control='))?.slice(10);

const seed = process.env['LGP_SEED'] ?? '(canonical)';
const { world, scene } = quietly(() => buildHeadlessPark());
const camera = new IsoCamera();
const player = quietly(() => new Player(world.collision, camera, new Vector3(0, 0, 0)));
scene.add(player.group);
world.attachPlayer(player as never);

// Another tuning, if asked for: her body on the slide made with it.
const tuning: SlideTuning = {
  push: arg('push') ?? SLIDE_TUNING.push,
  pushBelow: arg('push-below') ?? SLIDE_TUNING.pushBelow,
  friction: arg('friction') ?? SLIDE_TUNING.friction,
  air: arg('air') ?? SLIDE_TUNING.air,
};
const castle = world.building as unknown as { slideBody: SlideBody; ginormousSlide: never };
castle.slideBody = new SlideBody(world.physics, castle.ginormousSlide, tuning);
if (CONTROL === 'no-chute') {
  world.physics.world.forEachCollider((c) => {
    if (world.physics.infoOf(c)?.what === 'the ginormous slide') c.setEnabled(false);
  });
}

const warnings: string[] = [];
const warn = console.warn;
console.warn = (...args: unknown[]) => {
  warnings.push(args.map(String).join(' '));
};

const still = { moveX: 0, moveY: 0, moveAmount: 0, manualMoveActive: false, isDown: () => false, justPressed: () => false, setMouseCaptureActive: (): void => {}, setNavigationMove: (): void => {}, setNavigationSprint: (): void => {} };
let elapsed = 0;
function frame(dt: number): void {
  elapsed += dt;
  const context = { dt, elapsed, frame: Math.round(elapsed * 120), input: still, playerPosition: player.position, cameraForward: camera.forward };
  player.update(context as never);
  world.update(context as never);
  world.physics.step(dt);
}
const DT = 1 / 120;
// Off the cat bus she arrives on, and stood still a moment.
if (player.riding) player.letGo();
for (let t = 0; t < 2; t += DT) frame(DT);
if (!world.building.requestBoardSlide(false)) {
  console.log(`park ${seed}: the slide would not board`);
  process.exit(1);
}
let waited = 0;
while (!player.riding && waited < 10) {
  frame(DT);
  waited += DT;
}
if (!player.riding) {
  console.log(`park ${seed}: she never got on`);
  process.exit(1);
}
const building = world.building as unknown as { slideBody: { speed: number; across: number; t: number } };
let ride = 0;
let top = 0;
const marks: string[] = [];
let next = 0.25;
while (player.riding && ride < 60) {
  frame(DT);
  ride += DT;
  top = Math.max(top, building.slideBody.speed);
  if (building.slideBody.t >= next) {
    marks.push(`${Math.round(next * 100)}% ${building.slideBody.speed.toFixed(1)} m/s @${ride.toFixed(1)}s`);
    next += 0.25;
  }
}
for (let t = 0; t < 1.5; t += DT) frame(DT);
console.warn = warn;
const p = player.position;
const fromPit = Math.hypot(p.x - layout.BALL_PIT_X, p.z - layout.BALL_PIT_Z);
const BALL_PIT_RADIUS = layout.BALL_PIT_RADIUS;
const ended = player.riding ? 'NEVER ENDED' : `ended after ${ride.toFixed(1)} s`;
const rodeIt = !player.riding && warnings.filter((w) => w.includes('ginormous slide')).length === 0 && fromPit < BALL_PIT_RADIUS;
const ok = CONTROL === 'no-chute' ? !rodeIt && ride < 3 : rodeIt;
console.log(`park ${seed}: ${ended}; top speed ${top.toFixed(1)} m/s; ${marks.join(' | ')}; put down ${fromPit.toFixed(1)} m from the pit's middle (pit ${BALL_PIT_RADIUS} m)${ok ? '' : ' — FAILED'}`);
for (const w of warnings.filter((w) => w.includes('ginormous slide'))) console.log(`   said: ${w}`);
if (CONTROL === 'no-chute') {
  console.log(ok ? 'control: with no chute she came out of it at once, as she must' : 'CONTROL FAILED: with no chute she still rode it');
}
process.exitCode = ok ? 0 : 1;
