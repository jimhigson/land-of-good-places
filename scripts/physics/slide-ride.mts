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
 * **And how she lands** (Jim, 13 December 2026, #906: *"we need a bigger ball
 * pit and the slide to land in it properly - the point of the ball pit is to
 * slow the rider down"*): where the chute's mouth is against the pit, where
 * she first touches the balls or the pit's floor after it and how fast she is
 * going then, how fast she is still going **one second after**, the furthest
 * any piece of her (then she, on her feet) gets from the pit's middle in the
 * three seconds after, and where she is at the end of them. It exits 1 if she
 * touches down, or gets, further out than the pit's floor reaches less her own
 * radius: a landing on the rim or the grass is not a landing in the balls.
 * One `LANDING {json}` line carries the numbers, for a table across parks;
 * `--trace` prints her landing a frame at a time ({@link traceFrame}).
 *
 * `--push= --push-below= --friction= --air= --tumble=` try other tunings of
 * her slide (`slide/SlideBody.ts`'s `SLIDE_TUNING`); `--fps=` another frame
 * rate (`--tumble=4 --fps=60` on park 5 is her going over: the control for
 * feet first). `--control=no-chute` takes the chute away before she sets
 * off: she must come out of it at once, or this cannot tell a ride from a
 * fall, and it exits 1.
 *
 * **And what stopped her** (Jim, 14 December 2026, on the landing: *"not like a
 * real physics model slowed down by the balls"*): from touching down to the
 * ride handing her back, every push on her body from everything it touches,
 * summed along the way she is going across the pit — the balls', and the pit
 * floor's and wall's — against how much of her going she lost all told. What
 * the balls did not take was the floor's grip and the air. Its control,
 * `--control=no-balls`, takes every ball out of the pit before she sets off:
 * the balls must then read nothing, or the ledger is inventing a brake.
 */
import '../headless-canvas.mjs';
import { Quaternion, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { Player } from '../../src/entities/Player.ts';
import { IsoCamera } from '../../src/core/IsoCamera.ts';
import * as layout from '../../src/world/building/layout.ts';
import { SlideBody, SLIDE_TUNING, type SlideTuning } from '../../src/world/slide/SlideBody.ts';
import type { SlideRide } from '../../src/world/building/SlideRide.ts';
import { BALL_PIT_COUNT, PLAYER_RADIUS } from '../../src/core/constants.ts';
import type { RigidBody } from '../../src/physics/Physics.ts';

function arg(name: string): number | undefined {
  const found = process.argv.find((a) => a.startsWith(`--${name}=`));
  return found === undefined ? undefined : Number(found.slice(name.length + 3));
}
const CONTROL = process.argv.find((a) => a.startsWith('--control='))?.slice(10);
/** `--trace`: a line a frame from just before the mouth, for looking at one landing. */
const TRACE = process.argv.includes('--trace');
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
if (CONTROL === 'no-balls') {
  world.physics.world.forEachCollider((c) => {
    if (world.physics.infoOf(c)?.what !== 'a ball') return;
    c.setEnabled(false);
    c.parent()?.setEnabled(false);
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
// **The landing**, in the pit's own plane: how far out from its middle.
const pitLocal = new Vector3();
function outFromPit(p: { x: number; y: number; z: number }): number {
  pit.group.worldToLocal(pitLocal.set(p.x, p.y, p.z));
  return Math.hypot(pitLocal.x, pitLocal.z);
}
const mouth = castle.ginormousSlide.pointAt(1, new Vector3());
const mouthOut = outFromPit(mouth);
const mouthLocal = pit.group.worldToLocal(mouth.clone());
/** How far from the mouth, in the pit's own plane. */
function fromMouth(p: { x: number; y: number; z: number }): number {
  pit.group.worldToLocal(pitLocal.set(p.x, p.y, p.z));
  return Math.hypot(pitLocal.x - mouthLocal.x, pitLocal.z - mouthLocal.z);
}
/** How far out a landing may come and still be in the balls: the floor's edge, less her radius. */
const inTheBalls = layout.BALL_PIT_RADIUS - PLAYER_RADIUS;
const physics = world.physics;
const pieces = (): readonly { readonly body: RigidBody }[] => (castle.slideBody as unknown as { pieces: { body: RigidBody }[] }).pieces;
/** What she is touching, other than the chute and herself: the first thing found, or null. */
function touching(): string | null {
  let hit: string | null = null;
  for (const { body } of pieces()) {
    const mine = body.collider(0);
    physics.world.contactPairsWith(mine, (other) => {
      if (hit) return;
      const what = physics.infoOf(other)?.what ?? '?';
      if (what === 'the ginormous slide' || what === 'a child on the slide') return;
      physics.world.contactPair(mine, other, (manifold) => {
        for (let i = 0; i < manifold.numContacts(); i += 1) if (manifold.contactDist(i) < 0.01) hit = what;
      });
    });
    if (hit) break;
  }
  return hit;
}
const landing = {
  /** Seconds since she left the mouth when she first touched down; NaN until she does. */
  at: Number.NaN,
  what: '',
  out: Number.NaN,
  speed: Number.NaN,
  /** Her speed one second after touching down. */
  speed1: Number.NaN,
  /** The furthest out any piece of her, then her feet, got in the three seconds after touching down. */
  furthest: 0,
  /** Where she was three seconds after touching down. */
  rest: Number.NaN,
  /** The furthest any piece of her, then her feet, got from the chute's mouth in those three seconds: the landing run `SLIDE_LANDING_RUN` is measured from. */
  run: 0,
  /** Whether the ride had handed her back by one second after. */
  handedBack1: false,
};
/**
 * **What stopped her**, N·s along the way she was going across the pit (her
 * body's momentum, level in the pit's frame), from touching down until the
 * ride let her go: how much she had, how much the balls' pushes took, the
 * pit's floor and wall pushes (straight out of them: their grip is not in
 * this), anything else, and how much she lost all told.
 */
const brake = { had: Number.NaN, balls: 0, bowl: 0, other: 0, lost: 0, steps: 0 };
const _along = new Vector3();
const _push = new Vector3();
const _momentum = new Vector3();
const lastMomentum = new Vector3(Number.NaN, 0, 0);
/** Her body's momentum, level in the pit's frame, into `target`. */
function levelMomentum(target: Vector3): Vector3 {
  target.set(0, 0, 0);
  for (const { body: b } of pieces()) {
    const v = b.linvel();
    target.x += b.mass() * v.x;
    target.y += b.mass() * v.y;
    target.z += b.mass() * v.z;
  }
  return target.addScaledVector(pitUp, -target.dot(pitUp));
}
/** A step of the ledger: the pushes on her this step, along the way she was going at its start. */
function noteBrake(): void {
  levelMomentum(_momentum);
  if (Number.isNaN(lastMomentum.x)) {
    brake.had = _momentum.length();
    lastMomentum.copy(_momentum);
    return;
  }
  if (lastMomentum.lengthSq() < 1e-9) return;
  _along.copy(lastMomentum).normalize();
  brake.lost += lastMomentum.dot(_along) - _momentum.dot(_along);
  for (const { body: b } of pieces()) {
    const mine = b.collider(0);
    physics.world.contactPairsWith(mine, (other) => {
      const what = physics.infoOf(other)?.what ?? '?';
      if (what === 'the ginormous slide' || what === 'a child on the slide') return;
      physics.world.contactPair(mine, other, (m, flipped) => {
        let j = 0;
        for (let i = 0; i < m.numContacts(); i += 1) j += m.contactImpulse(i);
        const n = m.normal();
        // The push on her: away from the other thing.
        _push.set(n.x, n.y, n.z).multiplyScalar(flipped ? j : -j);
        const took = -_push.dot(_along);
        if (what === 'a ball') brake.balls += took;
        else if (/^ball pit (floor|wall)$/.test(what)) brake.bowl += took;
        else brake.other += took;
      });
    });
  }
  brake.steps += 1;
  lastMomentum.copy(_momentum);
}
let sinceMouth = Number.NaN;
const lastFeet = new Vector3();
let lastFeetSet = false;
const herNow = new Vector3();
/**
 * `--trace`: from just before the mouth, a line a frame — where her middle is
 * along and off the chute, how far out from the pit's middle — and under it a
 * line a piece: where it is in the pit's frame (y = 0 the grass), how fast it
 * is going, and each thing it touches with the contact's depth, its impulse in
 * the last step and how fast the other thing is going. How the CCD blow-up in
 * #906 was found: a ball handed her legs 2,267 N·s in one step.
 */
function traceFrame(): void {
  const b = castle.slideBody as unknown as { middleT: number; out: boolean; speed: number; across: number; lift: number; sliding: boolean };
  const at = b.sliding ? castle.slideBody.position(new Vector3()) : player.position.clone();
  console.log(`trace ${ride.toFixed(3)} s: along ${b.middleT.toFixed(4)}${b.out ? ' (out)' : ''}, ${b.speed.toFixed(2)} m/s, ${b.across.toFixed(2)} across, ${b.lift.toFixed(2)} up, ${outFromPit(at).toFixed(2)} m from the pit's middle${b.sliding ? '' : ' (on her feet)'}`);
  if (!b.sliding) return;
  for (const [k, { body }] of pieces().entries()) {
    const q = body.translation();
    const v = body.linvel();
    pit.group.worldToLocal(pitLocal.set(q.x, q.y, q.z));
    const touches: string[] = [];
    physics.world.contactPairsWith(body.collider(0), (other) => {
      physics.world.contactPair(body.collider(0), other, (m) => {
        let deepest = Infinity;
        let impulse = 0;
        for (let i = 0; i < m.numContacts(); i += 1) {
          deepest = Math.min(deepest, m.contactDist(i));
          impulse += m.contactImpulse(i);
        }
        const o = other.parent()?.linvel() ?? { x: 0, y: 0, z: 0 };
        if (deepest < 0.05) touches.push(`${physics.infoOf(other)?.what ?? '?'} ${deepest.toFixed(3)} m, ${impulse.toFixed(2)} N·s, it at ${Math.hypot(o.x, o.y, o.z).toFixed(1)} m/s`);
      });
    });
    console.log(`   ${['legs', 'middle', 'head'][k]} at (${pitLocal.x.toFixed(2)}, ${pitLocal.y.toFixed(2)}, ${pitLocal.z.toFixed(2)}), ${Math.hypot(v.x, v.y, v.z).toFixed(2)} m/s; ${touches.join('; ') || 'touching nothing'}`);
  }
}
/** Watched every frame from the mouth on: the touchdown, and the three seconds after it. */
function watchLanding(): void {
  const body = castle.slideBody;
  const onSlide = body.sliding;
  if (onSlide && !body.out && Number.isNaN(sinceMouth)) return;
  if (Number.isNaN(sinceMouth)) sinceMouth = 0;
  else sinceMouth += DT;
  // Her speed: her body's while the ride has her, her feet's after.
  let speed: number;
  if (onSlide) {
    speed = body.speed;
    body.position(herNow);
    lastFeetSet = false;
  } else {
    herNow.copy(player.position);
    speed = lastFeetSet ? herNow.distanceTo(lastFeet) / DT : Number.NaN;
    lastFeet.copy(herNow);
    lastFeetSet = true;
  }
  if (Number.isNaN(landing.at)) {
    const what = onSlide ? touching() : 'handed back before touching anything';
    if (!what) return;
    landing.at = sinceMouth;
    landing.what = what;
    landing.out = onSlide ? Math.max(...pieces().map(({ body: b }) => outFromPit(b.translation()))) : outFromPit(herNow);
    landing.speed = speed;
  }
  if (onSlide) noteBrake();
  const since = sinceMouth - landing.at;
  if (since > 3 + 1e-9) return;
  const out = onSlide ? Math.max(...pieces().map(({ body: b }) => outFromPit(b.translation()))) : outFromPit(herNow);
  landing.furthest = Math.max(landing.furthest, out);
  landing.run = Math.max(landing.run, onSlide ? Math.max(...pieces().map(({ body: b }) => fromMouth(b.translation()))) : fromMouth(herNow));
  if (Number.isNaN(landing.speed1) && since >= 1 - 1e-9 && !Number.isNaN(speed)) {
    landing.speed1 = speed;
    landing.handedBack1 = !onSlide;
  }
  if (since >= 3 - 1e-9 && Number.isNaN(landing.rest)) landing.rest = outFromPit(herNow);
}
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
  watchLanding();
  if (TRACE && building.slideBody.t > 0.97) traceFrame();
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
  watchLanding();
  ballsTop = Math.max(ballsTop, highestBall());
  mostAway = Math.max(mostAway, pit.ballsAway);
  const awake = pit.ballsAwake;
  if (awake >= BALL_PIT_COUNT * 0.9) awakeSteps.push(stepMs);
  if (awake === 0 && after > 1.5 && !Number.isNaN(landing.rest)) break;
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
const landedIn = landing.out <= inTheBalls && landing.furthest <= inTheBalls;
const ok = CONTROL === 'no-chute' ? !rodeIt && ride < 3 : rodeIt && landedIn && pit.ballsAway === 0 && headFirst <= HEAD_FIRST_FOR;
console.log(`park ${seed}: ${ended}; top speed ${top.toFixed(1)} m/s; ${marks.join(' | ')}; out of the mouth at ${mouthSpeed.toFixed(1)} m/s; put down ${fromPit.toFixed(1)} m from the pit's middle (pit ${BALL_PIT_RADIUS} m)${ok ? '' : ' — FAILED'}`);
console.log(`   feet first: turned ${worstTurn.toFixed(0)}° from it at worst, ${(worstTurnAt * 100).toFixed(0)}% down; head first for ${headFirst.toFixed(2)} s at the longest (${HEAD_FIRST_FOR} s allowed)${headFirst > HEAD_FIRST_FOR ? ' — FAILED' : ''}`);
console.log(`   landing: the mouth ${mouthOut.toFixed(1)} m from the pit's middle; touched ${landing.what || 'nothing'} ${landing.at.toFixed(2)} s out of it, ${landing.out.toFixed(1)} m out, at ${landing.speed.toFixed(1)} m/s; ${landing.speed1.toFixed(1)} m/s a second later${landing.handedBack1 ? ' (on her feet)' : ' (still riding)'}; furthest out ${landing.furthest.toFixed(1)} m (${landing.run.toFixed(1)} m from the mouth), ${landing.rest.toFixed(1)} m out three seconds after (in the balls within ${inTheBalls.toFixed(2)} m)${landedIn ? '' : ' — FAILED'}`);
console.log(`LANDING ${JSON.stringify({ seed, fps: Math.round(1 / DT), radius: layout.BALL_PIT_RADIUS, mouth: +mouthOut.toFixed(2), touched: landing.what, touchAt: +landing.at.toFixed(3), touchOut: +landing.out.toFixed(2), touchSpeed: +landing.speed.toFixed(2), speed1: +landing.speed1.toFixed(2), handedBack1: landing.handedBack1, furthest: +landing.furthest.toFixed(2), run: +landing.run.toFixed(2), rest: +landing.rest.toFixed(2), putDown: +fromPit.toFixed(2), thrown: warnings.some((w) => w.includes('thrown')), ballsTop: +ballsTop.toFixed(1), ballsOut: mostAway, ok })}`);
{
  const share = (n: number): string => `${n.toFixed(1)} N·s (${brake.had > 0 ? ((100 * n) / brake.had).toFixed(0) : '-'}%)`;
  console.log(
    `   what stopped her: she touched down with ${brake.had.toFixed(1)} N·s going across the pit; till the ride let her go (${brake.steps} steps) the balls took ${share(brake.balls)}, ` +
      `the pit's floor and wall pushing back ${share(brake.bowl)}, anything else ${share(brake.other)}; she lost ${share(brake.lost)} all told, so ${share(brake.lost - brake.balls - brake.bowl - brake.other)} was the floor's grip and the air`,
  );
  console.log(`BRAKE ${JSON.stringify({ seed, fps: Math.round(1 / DT), control: CONTROL ?? null, ...Object.fromEntries(Object.entries(brake).map(([k, v]) => [k, +v.toFixed(2)])) })}`);
}
console.log(`   ${ballLine}`);
console.log(`   ${homeLine}`);
for (const w of warnings.filter((w) => w.includes('ginormous slide'))) console.log(`   said: ${w}`);
if (CONTROL === 'no-chute') {
  console.log(ok ? 'control: with no chute she came out of it at once, as she must' : 'CONTROL FAILED: with no chute she still rode it');
}
process.exitCode = ok ? 0 : 1;
