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
 * And what her landing did to the balls (`BallPit`): how high they went, how
 * many left the bowl, and the physics step's cost with the whole pile awake
 * (just after the landing) and once it has gone back to sleep.
 *
 * And whether she rode it **feet first all the way** (Jim, 6 August 2026): her
 * drawn self, head to feet, against the chute's way down, on every frame in
 * the chute. Past 90° her head leads; for longer than {@link HEAD_FIRST_FOR}
 * at a stretch she has gone over, and it exits 1. (A frame or two past 90° as
 * she leaves the mouth is her legs swinging up into the flight, not a ride.)
 *
 * `--push= --push-below= --friction= --air= --tumble=` try other tunings of
 * her slide (`slide/SlideBody.ts`'s `SLIDE_TUNING`); `--fps=` another frame
 * rate (`--tumble=4 --fps=60` on park 5 is her going over: the control for
 * feet first). `--control=no-chute` takes the chute away before she sets
 * off: she must come out of it at once, or this cannot tell a ride from a
 * fall, and it exits 1.
 */
import '../headless-canvas.mjs';
import { Quaternion, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { Player } from '../../src/entities/Player.ts';
import { IsoCamera } from '../../src/core/IsoCamera.ts';
import * as layout from '../../src/world/building/layout.ts';
import { SlideBody, SLIDE_TUNING, type SlideTuning } from '../../src/world/slide/SlideBody.ts';
import type { SlideRide } from '../../src/world/building/SlideRide.ts';
import { BALL_PIT_COUNT } from '../../src/core/constants.ts';

function arg(name: string): number | undefined {
  const found = process.argv.find((a) => a.startsWith(`--${name}=`));
  return found === undefined ? undefined : Number(found.slice(name.length + 3));
}
const CONTROL = process.argv.find((a) => a.startsWith('--control='))?.slice(10);
/** The longest she may lie past 90° from feet first at a stretch, s: a moment at the mouth, not a ride. */
const HEAD_FIRST_FOR = 0.25;

const seed = process.env['LGP_SEED'] ?? '(canonical)';
const { world, scene } = quietly(() => buildHeadlessPark());
const camera = new IsoCamera();
const player = quietly(() => new Player(world.physics, camera, new Vector3(0, 0, 0)));
scene.add(player.group);
world.attachPlayer(player as never);

// Another tuning, if asked for: her body on the slide made with it.
const tuning: SlideTuning = {
  push: arg('push') ?? SLIDE_TUNING.push,
  pushBelow: arg('push-below') ?? SLIDE_TUNING.pushBelow,
  friction: arg('friction') ?? SLIDE_TUNING.friction,
  air: arg('air') ?? SLIDE_TUNING.air,
  tumble: arg('tumble') ?? SLIDE_TUNING.tumble,
};
const castle = world.building as unknown as { slideBody: SlideBody; ginormousSlide: SlideRide };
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
/** How long the last frame's physics step took, ms. */
let stepMs = 0;
function frame(dt: number): void {
  elapsed += dt;
  const context = { dt, elapsed, frame: Math.round(elapsed * 120), input: still, playerPosition: player.position, cameraForward: camera.forward };
  player.update(context as never);
  world.update(context as never);
  const before = performance.now();
  world.physics.step(dt);
  stepMs = performance.now() - before;
}
const pit = world.building.ballPit;
const pitUp = new Vector3(0, 1, 0).applyQuaternion(pit.group.getWorldQuaternion(new Quaternion())); // flat-ok: the pit group's own up, turned onto the sphere by its quaternion
const pitFoot = pit.group.getWorldPosition(new Vector3());
const ballAt = new Vector3();
/** The highest ball over the grass at the pit, metres. */
function highestBall(): number {
  let top = -Infinity;
  for (let i = 0; i < BALL_PIT_COUNT; i += 1) top = Math.max(top, pit.ballPosition(i, ballAt).sub(pitFoot).dot(pitUp));
  return top;
}
/** The frame: 1/120 s, the target; `--fps=30` rides it as a slow phone would. */
const DT = 1 / (arg('fps') ?? 120);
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
const building = world.building as unknown as { slideBody: { speed: number; across: number; t: number; out: boolean } };
let ride = 0;
let top = 0;
const marks: string[] = [];
let next = 0.25;
let mouthSpeed = Number.NaN;
const pileTop = highestBall();
let ballsTop = pileTop;
/** The physics step's cost on every frame from her landing on with nearly the whole pile awake, ms. */
const awakeSteps: number[] = [];
let mostAway = 0;
/** How far she was turned from feet first, worst, degrees, and where; the longest she rode head first, s. */
let worstTurn = 0;
let worstTurnAt = 0;
let headFirst = 0;
let headFirstNow = 0;
const herHead = new Vector3();
const herFeet = new Vector3();
while (player.riding && ride < 60) {
  frame(DT);
  ride += DT;
  top = Math.max(top, building.slideBody.speed);
  if (!building.slideBody.out) {
    player.model.head.getWorldPosition(herHead);
    const toFeet = player.model.root.getWorldPosition(herFeet).sub(herHead).normalize();
    const down = castle.ginormousSlide.frameAt(building.slideBody.t).tangent;
    const turned = (Math.acos(Math.max(-1, Math.min(1, toFeet.dot(down)))) * 180) / Math.PI;
    if (turned > worstTurn) {
      worstTurn = turned;
      worstTurnAt = building.slideBody.t;
    }
    headFirstNow = turned > 90 ? headFirstNow + DT : 0;
    headFirst = Math.max(headFirst, headFirstNow);
  }
  if (building.slideBody.out && Number.isNaN(mouthSpeed)) mouthSpeed = building.slideBody.speed;
  if (building.slideBody.t >= next) {
    marks.push(`${Math.round(next * 100)}% ${building.slideBody.speed.toFixed(1)} m/s @${ride.toFixed(1)}s`);
    next += 0.25;
  }
  if (building.slideBody.out) {
    ballsTop = Math.max(ballsTop, highestBall());
    mostAway = Math.max(mostAway, pit.ballsAway);
    if (pit.ballsAwake >= BALL_PIT_COUNT * 0.9) awakeSteps.push(stepMs);
  }
}
// The balls after her landing: the step's cost while the pile is awake, until it sleeps again.
let after = 0;
while (after < 20) {
  frame(DT);
  after += DT;
  ballsTop = Math.max(ballsTop, highestBall());
  mostAway = Math.max(mostAway, pit.ballsAway);
  const awake = pit.ballsAwake;
  if (awake >= BALL_PIT_COUNT * 0.9) awakeSteps.push(stepMs);
  if (awake === 0 && after > 1.5) break;
}
const asleepSteps: number[] = [];
for (let i = 0; i < 240; i += 1) {
  frame(DT);
  asleepSteps.push(stepMs);
}
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const p95 = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * 0.95)] ?? Number.NaN;
const ballLine = `balls: pile top ${pileTop.toFixed(2)} m over the grass, thrown to ${ballsTop.toFixed(2)} m, ${mostAway} out of the bowl at most, ${pit.ballsAway} still out; pile asleep again ${after.toFixed(1)} s after the ride ended (${pit.ballsAwake} awake); physics step with the pile awake ${mean(awakeSteps).toFixed(2)} ms (p95 ${p95(awakeSteps).toFixed(2)}, ${awakeSteps.length} frames), asleep ${mean(asleepSteps).toFixed(3)} ms`;
// **And the strays go home once she has walked away.** Out here nothing is
// ever drawn, so the one rule (`BallPit.update`) is down to how far she is:
// stood 40 m off, every ball out of the bowl must be back on the pile.
const strays = pit.ballsAway;
const landedAt = player.position.clone();
const away = landedAt.clone().sub(new Vector3(layout.BALL_PIT_X, landedAt.y, layout.BALL_PIT_Z)).setY(0);
if (away.lengthSq() < 1e-6) away.set(1, 0, 0);
away.normalize().multiplyScalar(40);
player.teleport(layout.BALL_PIT_X + away.x, layout.BALL_PIT_Z + away.z);
for (let i = 0; i < 10; i += 1) frame(DT);
const homeLine = `strays: ${strays} out of the bowl when she walked 40 m off, ${pit.ballsAway} still out after 10 frames`;
console.warn = warn;
const p = landedAt;
const fromPit = Math.hypot(p.x - layout.BALL_PIT_X, p.z - layout.BALL_PIT_Z);
const BALL_PIT_RADIUS = layout.BALL_PIT_RADIUS;
const ended = player.riding ? 'NEVER ENDED' : `ended after ${ride.toFixed(1)} s`;
const rodeIt = !player.riding && warnings.filter((w) => w.includes('ginormous slide')).length === 0 && fromPit < BALL_PIT_RADIUS;
const ok = CONTROL === 'no-chute' ? !rodeIt && ride < 3 : rodeIt && pit.ballsAway === 0 && headFirst <= HEAD_FIRST_FOR;
console.log(`park ${seed}: ${ended}; top speed ${top.toFixed(1)} m/s; ${marks.join(' | ')}; out of the mouth at ${mouthSpeed.toFixed(1)} m/s; put down ${fromPit.toFixed(1)} m from the pit's middle (pit ${BALL_PIT_RADIUS} m)${ok ? '' : ' — FAILED'}`);
console.log(`   feet first: turned ${worstTurn.toFixed(0)}° from it at worst, ${(worstTurnAt * 100).toFixed(0)}% down; head first for ${headFirst.toFixed(2)} s at the longest (${HEAD_FIRST_FOR} s allowed)${headFirst > HEAD_FIRST_FOR ? ' — FAILED' : ''}`);
console.log(`   ${ballLine}`);
console.log(`   ${homeLine}`);
for (const w of warnings.filter((w) => w.includes('ginormous slide'))) console.log(`   said: ${w}`);
if (CONTROL === 'no-chute') {
  console.log(ok ? 'control: with no chute she came out of it at once, as she must' : 'CONTROL FAILED: with no chute she still rode it');
}
process.exitCode = ok ? 0 : 1;
