/**
 * **The engine pushing her out of something must not throw her into the sky.**
 *
 * ```
 * pnpm run check:slide-launch
 * ```
 *
 * Jim, riding #909's preview on a 120 Hz Mac, 14 December 2026: *"in one run
 * the player clipped into the ground and was shot into the sky"* — about one
 * ride in five. `scripts/physics/launch-hunt.mts`, riding park after park with
 * jittered frame times, found two ways:
 *
 * - a long frame (46.7 ms) carried her into the balls under her, and the balls
 *   pinned between her and the floor were pushed out of her at once: all of
 *   her 3.3 m up. Out of the mouth her pieces now look ahead along their
 *   coming step (`SlideBody`'s `LOOK_AHEAD_STEPS`).
 * - lying still in the balls at 60 fps, her legs pressed into the pit's floor
 *   by her own hip spring were pushed out of it at 14.5 m/s in one 18 ms frame:
 *   5626 J, all of her 5 m up and 22 m away. Out of the mouth all of her energy
 *   now never rises above the least it has been and a little (`SlideBody`'s
 *   `SPARE_LIFT`), since nothing there gives her any.
 *
 * ## What it does
 *
 * On each park in {@link PARKS}, at the steady frame rate in {@link RATES}, a
 * real `Player` with three companions out (the front of her line rides the
 * chute behind her, as in the game) rides the ginormous slide. The first frame
 * out of the mouth that her middle is sinking within {@link PRESS_OVER} of the
 * floor, she is laid on it straight and still, as she lay at the top of the chute,
 * and her legs are put {@link PRESS_DEPTH} into the pit's floor — the second way
 * above, made to happen rather than waited for. Her energy (every
 * piece's motion, and its height along up at the planet's pull) is sampled as
 * she is driven for each step, after the ride has read where the last one put
 * her.
 *
 * ## What it asserts
 *
 * 1. **She is not thrown.** Her energy never rises above the least it has been
 *    since the mouth by more than {@link THROWN_LIFT} of all of her lifted.
 * 2. **The control is.** The same ride with both fixes taken away (every
 *    `setSoftCcdPrediction` and `SlideBody.holdEnergy` a no-op) must break
 *    clause 1 on every park and rate. If it does not, the ride could not have
 *    caught a throw, and asserted nothing: that is a failure, not a pass.
 *
 * 3. **Nobody put down elsewhere throws her out of the chute** (#1142). The
 *    engine takes a step of its own when a question follows a put-down
 *    (`Physics.seePlaced`); she is on the slide in that step too. With one
 *    asked for every frame all the way down, at each of {@link PEEK_RATES},
 *    she still goes out of the mouth, and never goes
 *    faster than falling the chute's whole drop would have made her.
 * 4. **Its control is flung.** The same ride, with that step a microsecond
 *    long as it was, must break clause 3 at one of those rates at least.
 * 5. **A slow machine's ride is made of steps she is proved on** (#1142). At
 *    {@link SLOW_FPS} fps she goes out of the mouth, no faster than clause 3
 *    allows, and no step of the engine's while she is in the chute is longer
 *    than a frame of the slowest of {@link PEEK_RATES}.
 * 6. **Its control is not.** The same slow ride with its frames stepped whole
 *    (`Physics.stepFinelyFor` a no-op) must break clause 5.
 *
 * Each park, rate and arm is its own process, from the park as built.
 *
 * ## What it does not cover — said on every run
 *
 * Her look-ahead on its own: no landing was found where taking it away alone
 * throws her (the ceiling stops that throw too). Slower frame rates (see
 * {@link RATES}). Jittered frames, a ride after the first on a park, the other
 * parks: `launch-hunt.mts`'s, a lab, not a gate — 66 rides of it on park 2 at
 * 30, 45, 60 and 120 fps found no throw with both fixes in.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import type { SlideRide } from '../src/world/building/SlideRide.ts';
import { SUPPORTED_PARK_SEEDS } from '../src/world/prebuilt/parkFileName.ts';

/**
 * The canonical park, and the kept one whose control is thrown hardest.
 *
 * **Park 11 since 25 Dec 2026**, when park 2 (Jim's, the pin until then) was
 * retired with the cut to eight parks. This ride measured that day on the
 * other seven, control against the game as it is, in J (thrown past 52): park 0
 * 422 / 5, 1 461 / 3, 6 1 / 2 (not thrown, so it would assert nothing), 10
 * 469 / 1, 11 479 / 4, 13 364 / 14, 15 460 / 2.
 *
 * Before that:
 *
 * **Park 8 stood in for park 2 for a day**, the swap the seed's, not the
 * assertion's. When the chute was first run out onto the pit's floor
 * (`slide/runOut.ts`, 14 December 2026) she rode off park 2's lip at 11.3 m/s
 * and its control was **not thrown** at any press tried (0 J at this press,
 * 1 J and 0 J pressed 0.2 and 0.3 m in, 0 J once she had slowed in the balls
 * under 3 or 1 m/s), so park 2 asserted nothing; park 8's control rose 236 J.
 * With the run-out's points graded (`LAID_GRADE`, 15 December) it is the other
 * way round: park 2's control rose 241 J (fixed 4 J) and park 8's 2 J. Which
 * ride the press throws turns on millimetres of chute, which is why each
 * park's control must be thrown for the park to count. Controls at 120 fps on
 * the sixteen that day, in J: 463, 93, 241, 478, 543, 417 (park 5), 477, 440,
 * 2, 10, 64, 0, 413, 419, 4, and park 15 never pressed.
 */
const PARKS = [11, 5].filter((seed) => SUPPORTED_PARK_SEEDS.includes(seed));

/**
 * **The steady frame rate she rides at**: near Jim's 120 Hz Mac. Slower, the same
 * press is pushed out more gently — the control rose 477 J at 120 fps, 56 J at
 * 60 and none at 30 on park 2 — so a ride there could not tell a fix from none.
 *
 * **130 since 28 December 2026, the swap the landing's, not the assertion's.**
 * Once the slide's legs stopped catching her through the trough's floor
 * (`slide/supports.ts`) she came out of park 5's mouth another way up, and the
 * control pressed 0.2 m in was no longer thrown at 120. The game against the
 * control that day, in J (thrown past 52): 100 fps 0 / 0, 110 0 / 1,
 * 120 1 / 1, 130 4 / 233, 144 0 / 1. Deeper presses throw it at 120 too
 * (0.26 m: 501), but past {@link THROWN_LIFT} the push itself is over the line.
 *
 * **No rate has to be looked for since 29 December 2026.** Until then her legs
 * were pressed in as she happened to be lying, and five paths lifted from park 5
 * were enough to turn her: the control rose 2 J at 130 fps. Laid out straight and
 * still on the floor first, on that park, in J (thrown past 52): the game 28 at
 * both 130 and 60 fps; the control 3547 and 748; and the control with nothing
 * pressed in 18 and 20, so it is the press that throws her and not the laying out.
 */
const RATES = [130] as const;

/**
 * **Pressed in**: when her middle first comes within this of the floor going
 * down, metres, her legs are put this far into the pit's floor ({@link PRESS_DEPTH}),
 * the way her own hip spring pressed them in on park 2 at 60 fps.
 */
const PRESS_OVER = 0.5;
/**
 * Under {@link THROWN_LIFT}: pressed in deeper than that, pushing her legs back
 * out is itself more than the line. On park 5 at 120 fps, 26 December 2026, the
 * game as it is against the control, in J (thrown past 52): 0.1 m 0 / 15,
 * 0.15 m 4 / 113, 0.2 m 17 / 301, 0.25 m 73 / 528, 0.3 m 96 / 1760,
 * 0.4 m 98 / 2714. It was 0.1 while the control was thrown there, and 0.3 for
 * a day, which the game stayed under on that day's park only.
 */
const PRESS_DEPTH = 0.2;

/**
 * **Thrown**: her energy risen above the least it has been since the mouth by
 * more than lifting all of her this far, metres. A launch found was thousands
 * of joules (5626 J in one 18 ms step); her springs and the solver's sums give
 * back a few (the game allows her 5 cm, `SlideBody`'s `SPARE_LIFT`).
 */
const THROWN_LIFT = 0.25;

/**
 * The frame rates she rides with a step of the engine's own asked for every
 * frame, as a child on the rollercoaster asked for them in the running game
 * (18 rides of 20 thrown). Which of them fling the control turns on
 * millimetres of her: one ride at 60 fps with one asked for every third frame
 * was flung on one day's park (30.7 m/s) and not the next's (8.3), when her
 * drawn shape had changed a little. So several, and the control must be flung
 * in one of them; the game as it is in none.
 */
const PEEK_RATES = [60, 48, 52, 58, 66] as const;

/**
 * A slow machine: the first ride after a load, on a phone. Stepped whole she
 * gathers speed the trough would have rubbed off, takes off at the bump 53 m
 * down and can clear the wall of the next bend. Judged by the steps and not by
 * the speed they give her: that is chaotic (10.0 to 11.9 m/s stepped whole at
 * 12 to 18 fps, 7.5 to 10.1 sliced), and a line between the two was crossed the
 * wrong way by one ride in three.
 */
const SLOW_FPS = 15;
const LONGEST_STEP = 1 / Math.min(...PEEK_RATES);

const ARM = process.env['SLIDE_LAUNCH_ARM'];
const RATE = Number(process.env['SLIDE_LAUNCH_FPS']);

interface ArmResult {
  readonly park: number;
  readonly fps: number;
  readonly arm: 'fixed' | 'control';
  /** Seconds into the ride when her legs were pressed in, or null if they never were. */
  readonly firedAt: number | null;
  /** Her energy samples out of the mouth: none means nothing was measured. */
  readonly samples: number;
  /** {@link THROWN_LIFT} as joules: her whole mass lifted that far at the planet's pull. */
  readonly limit: number;
  /** The most her energy rose above the least it had been since the mouth, joules, and when. */
  readonly rise: number;
  readonly riseAt: number;
  /** All of her (her lowest piece) over the floor, at most, after her legs were pressed in, metres. */
  readonly allOfHerUp: number;
  readonly handedBack: boolean;
}

interface PeekResult {
  readonly park: number;
  readonly fps: number;
  readonly arm: 'peeked' | 'peeked-control' | 'slow' | 'slow-control';
  /** Steps of the engine's own she was in the chute for. */
  readonly peeks: number;
  /** Whether she left by the mouth, how far down she was when the ride ended if not, metres, and her fastest, m/s. */
  readonly out: boolean;
  readonly down: number;
  readonly fastest: number;
  /** The fastest anything can fairly go down it, m/s: {@link SLIDE_PUSH_BELOW} off the level top, then all the chute's drop at the planet's pull. */
  readonly fair: number;
  /** The longest step the engine took with her in the chute, s. */
  readonly longest: number;
}

if (ARM === 'peeked' || ARM === 'peeked-control' || ARM === 'slow' || ARM === 'slow-control') {
  process.stdout.write(`SLIDE_LAUNCH ${JSON.stringify(await peekedRides(ARM))}\n`);
  process.exit(0);
} else if (ARM) {
  if (!RATES.includes(RATE as (typeof RATES)[number])) throw new Error(`check:slide-launch — no frame rate "${RATE}"`);
  const result = await ride(ARM === 'control', RATE);
  process.stdout.write(`SLIDE_LAUNCH ${JSON.stringify(result)}\n`);
  process.exit(0);
} else {
  await parent();
}

async function ride(control: boolean, fps: number): Promise<ArmResult> {
  await import('./headless-canvas.mjs');
  const { Vector3, Quaternion } = await import('three');
  const { buildHeadlessPark, quietly } = await import('./park-harness.mts');
  const { Player } = await import('../src/entities/Player.ts');
  const { IsoCamera } = await import('../src/core/IsoCamera.ts');
  const { Parade } = await import('../src/entities/parade/Parade.ts');
  const { gameStore } = await import('../src/state/index.ts');
  const { shopItem } = await import('../src/world/building/shops/catalogue.ts');
  const { SlideBody } = await import('../src/world/slide/SlideBody.ts');
  const { PLANET_PULL } = await import('../src/core/constants.ts');
  const { upFor, heightAlongUp } = await import('../src/world/up.ts');
  type RigidBody = import('../src/physics/Physics.ts').RigidBody;
  type Collider = import('../src/physics/Physics.ts').Collider;

  const park = Number(process.env['LGP_SEED']);
  const { world, scene } = quietly(() => buildHeadlessPark());
  const physics = world.physics;
  const slideProto = SlideBody.prototype as unknown as { holdEnergy(): number; drive(dt: number): void };
  if (control) {
    // The control: both of the fixes taken away — her pieces never look
    // ahead, and nothing holds her energy down.
    physics.R.RigidBody.prototype.setSoftCcdPrediction = function (): void {};
    if (typeof slideProto.holdEnergy !== 'function') throw new Error('check:slide-launch — SlideBody has no holdEnergy to take away: the control would not be one');
    slideProto.holdEnergy = (): number => 0;
  }
  const camera = new IsoCamera();
  const player = quietly(() => new Player(physics, camera, new Vector3(0, 0, 0)));
  scene.add(player.group);
  world.attachPlayer(player as never);
  for (const id of ['pet.kitten', 'pet.bunny', 'pet.mouse']) {
    const spec = shopItem(id);
    if (!spec) throw new Error(`check:slide-launch — no catalogue entry for ${id}`);
    gameStore.invitePet(spec);
    gameStore.petArrived();
  }
  const parade = new Parade(player, world as never, camera);
  scene.add(parade.group);
  const building = world.building as unknown as {
    petParade: unknown;
    requestBoardSlide(withGrownUp: boolean): boolean;
    slideBody: { readonly sliding: boolean; readonly out: boolean; readonly pieces: readonly { readonly body: RigidBody }[] };
  };
  building.petParade = parade;
  const warn = console.warn;
  console.warn = (): void => {};

  const FLOORS = new Set(['ground', 'ball pit floor', 'ball pit wall']);
  const isFloor = (c: Collider): boolean => FLOORS.has(physics.infoOf(c)?.what ?? '');
  const up = new Vector3();
  const ray = new physics.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  /** Height of `p` over the floor under it, along its up. */
  function overFloor(p: { x: number; y: number; z: number }): number {
    upFor(p.x, p.y, p.z, up);
    ray.origin = { x: p.x + up.x * 40, y: p.y + up.y * 40, z: p.z + up.z * 40 };
    ray.dir = { x: -up.x, y: -up.y, z: -up.z };
    const hit = physics.world.castRay(ray, 80, true, physics.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, isFloor);
    return hit ? hit.timeOfImpact - 40 : Number.NaN;
  }
  const pieces = (): readonly { readonly body: RigidBody }[] => building.slideBody.pieces;
  /** Her energy, joules: every piece's motion, and its height along up at the planet's pull. Spin left out: it only adds. */
  function energy(): number {
    let e = 0;
    for (const { body } of pieces()) {
      const p = body.translation();
      const v = body.linvel();
      e += body.mass() * (0.5 * (v.x * v.x + v.y * v.y + v.z * v.z) + PLANET_PULL * heightAlongUp(p.x, p.y, p.z));
    }
    return e;
  }

  // **Measured where the game has finished with each step**: as she is
  // driven for the next, after the ride has read where the last one put her.
  let t = 0;
  let firedAt: number | null = null;
  let samples = 0;
  let least = Number.POSITIVE_INFINITY;
  let rise = Number.NEGATIVE_INFINITY;
  let riseAt = 0;
  let mass = Number.NaN;
  const drive = slideProto.drive;
  slideProto.drive = function (this: unknown, dt: number): void {
    if (building.slideBody.out) {
      const e = energy();
      samples += 1;
      if (e < least) least = e;
      if (e - least > rise) {
        rise = e - least;
        riseAt = t;
      }
      mass = pieces().reduce((sum, { body }) => sum + body.mass(), 0);
    }
    drive.call(this, dt);
  };

  const still = { moveX: 0, moveY: 0, moveAmount: 0, manualMoveActive: false, isDown: () => false, justPressed: () => false, setMouseCaptureActive: (): void => {}, setNavigationMove: (): void => {}, setNavigationSprint: (): void => {} };
  const STEADY = 1 / fps;
  let elapsed = 0;
  let frameNo = 0;
  function frame(dt: number): void {
    frameNo += 1;
    elapsed += dt;
    const context = { dt, elapsed, frame: frameNo, input: still, playerPosition: player.position, cameraForward: camera.forward };
    player.update(context as never);
    world.update(context as never);
    parade.update(context as never);
    physics.step(dt);
  }

  /** Puts her legs `depth` into the floor under them, straight down along up. */
  function pressLegsIn(depth: number): void {
    const legs = pieces()[0]!.body;
    const collider = legs.collider(0);
    const p = legs.translation();
    upFor(p.x, p.y, p.z, up);
    const hit = physics.world.castShape(p, legs.rotation(), { x: -up.x, y: -up.y, z: -up.z }, collider.shape, 0, 10, true, physics.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, legs, isFloor);
    if (!hit) throw new Error(`check:slide-launch — park ${park}: no floor under her legs to press them into`);
    const down = hit.time_of_impact + depth;
    legs.setTranslation({ x: p.x - up.x * down, y: p.y - up.y * down, z: p.z - up.z * down }, true);
  }

  /** Each piece of her against her legs, with up turned to +Y. */
  interface Lain {
    readonly from: InstanceType<typeof Vector3>;
    readonly turn: InstanceType<typeof Quaternion>;
  }
  /** How she lies now, to be laid out like it again ({@link layHerOut}). */
  function asSheLies(): Lain[] {
    const l = pieces()[0]!.body.translation();
    upFor(l.x, l.y, l.z, up);
    const back = new Quaternion().setFromUnitVectors(up, new Vector3(0, 1, 0));
    return pieces().map(({ body }) => {
      const p = body.translation();
      const q = body.rotation();
      return { from: new Vector3(p.x - l.x, p.y - l.y, p.z - l.z).applyQuaternion(back), turn: new Quaternion(q.x, q.y, q.z, q.w).premultiply(back) };
    });
  }
  /** Lays her out like `lain` where her legs are, and still: the press is then the same one however she came down. */
  function layHerOut(lain: readonly Lain[]): void {
    const l = pieces()[0]!.body.translation();
    const at = new Vector3(l.x, l.y, l.z);
    upFor(l.x, l.y, l.z, up);
    const to = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up);
    pieces().forEach(({ body }, i) => {
      const p = lain[i]!.from.clone().applyQuaternion(to).add(at);
      const q = to.clone().multiply(lain[i]!.turn);
      body.setTranslation(p, true);
      body.setRotation(q, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    });
    // Down onto the floor, the whole of her: left higher or lower than that, the laying out is a press of its own.
    const high = 3;
    const drops = pieces().map(({ body }) => {
      const p = body.translation();
      const from = { x: p.x + up.x * high, y: p.y + up.y * high, z: p.z + up.z * high };
      const hit = physics.world.castShape(from, body.rotation(), { x: -up.x, y: -up.y, z: -up.z }, body.collider(0).shape, 0, 20, true, physics.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, body, isFloor);
      if (!hit) throw new Error(`check:slide-launch — park ${park}: no floor under her to lay her on`);
      return hit.time_of_impact - high;
    });
    const drop = Math.min(...drops);
    for (const { body } of pieces()) {
      const p = body.translation();
      body.setTranslation({ x: p.x - up.x * drop, y: p.y - up.y * drop, z: p.z - up.z * drop }, true);
    }
  }

  if (player.riding) player.letGo();
  for (let s = 0; s < 2; s += STEADY) frame(STEADY);
  if (!building.requestBoardSlide(false)) throw new Error(`check:slide-launch — park ${park}: the slide would not board`);
  for (let s = 0; !player.riding && s < 10; s += STEADY) frame(STEADY);

  let allOfHerUp = Number.NEGATIVE_INFINITY;
  let lain: Lain[] | null = null;
  while (player.riding && t < 60) {
    const body = building.slideBody;
    if (lain === null && body.sliding && !body.out) lain = asSheLies();
    if (body.sliding && body.out && firedAt === null) {
      const middle = pieces()[1]!.body;
      const p = middle.translation();
      const v = middle.linvel();
      upFor(p.x, p.y, p.z, up);
      if (overFloor(p) < PRESS_OVER && v.x * up.x + v.y * up.y + v.z * up.z < 0) {
        firedAt = t;
        if (!lain) throw new Error(`check:slide-launch — park ${park}: she was never seen lying in the chute`);
        layHerOut(lain);
        pressLegsIn(PRESS_DEPTH);
      }
    }
    frame(STEADY);
    t += STEADY;
    if (firedAt !== null && building.slideBody.sliding) {
      let lowest = Number.POSITIVE_INFINITY;
      for (const { body: piece } of pieces()) lowest = Math.min(lowest, overFloor(piece.translation()));
      if (lowest > allOfHerUp) allOfHerUp = lowest;
    }
  }
  console.warn = warn;
  return { park, fps, arm: control ? 'control' : 'fixed', firedAt, samples, limit: mass * PLANET_PULL * THROWN_LIFT, rise, riseAt, allOfHerUp, handedBack: !player.riding };
}

/** Clauses 3 to 6: down the chute with somebody put down elsewhere every few frames, or on a slow machine. */
async function peekedRides(arm: PeekResult['arm']): Promise<PeekResult[]> {
  await import('./headless-canvas.mjs');
  const { Vector3 } = await import('three');
  const { buildHeadlessPark, quietly } = await import('./park-harness.mts');
  const { Player } = await import('../src/entities/Player.ts');
  const { IsoCamera } = await import('../src/core/IsoCamera.ts');
  const { SLIDE_PUSH_BELOW } = await import('../src/world/slide/SlideBody.ts');
  const { PLANET_PULL } = await import('../src/core/constants.ts');
  const { heightAlongUp } = await import('../src/world/up.ts');
  const { world, scene } = quietly(() => buildHeadlessPark());
  const physics = world.physics;
  const camera = new IsoCamera();
  const player = quietly(() => new Player(physics, camera, new Vector3(0, 0, 0)));
  scene.add(player.group);
  world.attachPlayer(player as never);
  const building = world.building as unknown as {
    requestBoardSlide(withGrownUp: boolean): boolean;
    slideBody: { readonly sliding: boolean; readonly out: boolean; readonly t: number; readonly speed: number; readonly slide: SlideRide };
  };
  console.warn = (): void => {};
  const still = { moveX: 0, moveY: 0, moveAmount: 0, manualMoveActive: false, isDown: () => false, justPressed: () => false, setMouseCaptureActive: (): void => {}, setNavigationMove: (): void => {}, setNavigationSprint: (): void => {} };
  const slow = arm === 'slow' || arm === 'slow-control';
  let dt = 1 / 60;
  if (arm === 'slow-control') physics.stepFinelyFor = (): void => {};
  let frameNo = 0;
  let elapsed = 0;
  let peeks = 0;
  function frame(): void {
    frameNo += 1;
    elapsed += dt;
    const context = { dt, elapsed, frame: frameNo, input: still, playerPosition: player.position, cameraForward: camera.forward };
    player.update(context as never);
    world.update(context as never);
    if (!slow && building.slideBody.sliding && !building.slideBody.out) {
      physics.notePlaced();
      physics.flush();
      peeks += 1;
    }
    physics.step(dt);
  }
  if (player.riding) player.letGo();
  for (let s = 0; s < 2; s += dt) frame();
  const body = building.slideBody;
  const top = body.slide.pointAt(0, new Vector3());
  const mouth = body.slide.pointAt(1, new Vector3());
  const drop = heightAlongUp(top.x, top.y, top.z) - heightAlongUp(mouth.x, mouth.y, mouth.z);
  const fair = Math.sqrt(SLIDE_PUSH_BELOW ** 2 + 2 * PLANET_PULL * drop);
  const joints = physics.world.impulseJoints as unknown as { len(): number };
  const len = joints.len.bind(joints);
  const results: PeekResult[] = [];
  let longest = 0;
  const stepWorld = physics.stepWorld.bind(physics);
  physics.stepWorld = (): void => {
    if (body.sliding && !body.out) longest = Math.max(longest, physics.world.integrationParameters.dt);
    stepWorld();
  };
  for (const fps of slow ? [SLOW_FPS] : PEEK_RATES) {
    dt = 1 / fps;
    joints.len = len;
    if (!building.requestBoardSlide(false)) throw new Error('check:slide-launch — the slide would not board');
    for (let s = 0; !player.riding && s < 10; s += dt) frame();
    if (arm === 'peeked-control') {
      // The step as it was: a microsecond, as it still is with nobody jointed.
      if (len() === 0) throw new Error('check:slide-launch — nobody is jointed on the slide: this control takes nothing away');
      joints.len = (): number => 0;
    }
    peeks = 0;
    longest = 0;
    let down = 0;
    let fastest = 0;
    for (let s = 0; player.riding && !body.out && s < 60; s += dt) {
      if (body.sliding) {
        down = body.t * body.slide.length;
        fastest = Math.max(fastest, body.speed);
      }
      frame();
    }
    results.push({ park: Number(process.env['LGP_SEED']), fps, arm, peeks, out: body.out, down, fastest, fair, longest });
    // Down, up on her feet, and ready to go again.
    for (let s = 0; player.riding && s < 20; s += dt) frame();
    for (let s = 0; s < 2; s += dt) frame();
  }
  return results;
}

async function parent(): Promise<void> {
  const run = promisify(execFile);
  const self = new URL(import.meta.url).pathname;
  const rides = PARKS.flatMap((park) => RATES.flatMap((fps) => (['fixed', 'control'] as const).map((arm) => ({ park, fps, arm }))));
  const results = await Promise.all(
    rides.map(async ({ park, fps, arm }): Promise<ArmResult> => {
      const { stdout } = await run(process.execPath, ['--no-warnings', '--import', './scripts/ts-extension-resolver-register.mjs', self], {
        env: { ...process.env, LGP_SEED: String(park), SLIDE_LAUNCH_ARM: arm, SLIDE_LAUNCH_FPS: String(fps) },
        maxBuffer: 64 * 1024 * 1024,
      });
      const line = stdout.split('\n').find((l) => l.startsWith('SLIDE_LAUNCH '));
      if (!line) throw new Error(`check:slide-launch — park ${park} at ${fps} fps, ${arm}: the ride printed no result`);
      return JSON.parse(line.slice('SLIDE_LAUNCH '.length)) as ArmResult;
    }),
  );

  const peeked = (
    await Promise.all(
    PARKS.flatMap((park) => (['peeked', 'peeked-control', 'slow', 'slow-control'] as const).map((arm) => ({ park, arm }))).map(async ({ park, arm }): Promise<PeekResult[]> => {
      const { stdout } = await run(process.execPath, ['--no-warnings', '--import', './scripts/ts-extension-resolver-register.mjs', self], {
        env: { ...process.env, LGP_SEED: String(park), SLIDE_LAUNCH_ARM: arm },
        maxBuffer: 64 * 1024 * 1024,
      });
      const line = stdout.split('\n').find((l) => l.startsWith('SLIDE_LAUNCH '));
      if (!line) throw new Error(`check:slide-launch — park ${park}, ${arm}: the ride printed no result`);
      return JSON.parse(line.slice('SLIDE_LAUNCH '.length)) as PeekResult[];
    }),
  )
  ).flat();

  const failures: string[] = [];
  const flungControls = new Set<string>();
  for (const r of peeked) {
    const slow = r.arm === 'slow' || r.arm === 'slow-control';
    const control = r.arm === 'peeked-control' || r.arm === 'slow-control';
    const said =
      `${r.out ? 'out of the mouth' : `the ride ended ${r.down.toFixed(1)} m down the chute`}, ${r.fastest.toFixed(1)} m/s at most, ` +
`flung past ${r.fair.toFixed(1)} (falling the whole way), ` +
      (slow ? `the longest step ${(r.longest * 1000).toFixed(1)} ms, proved up to ${(LONGEST_STEP * 1000).toFixed(1)}` : `${r.peeks} steps of the engine's own`);
    const what = slow ? `${r.fps} fps` : `${r.fps} fps, somebody put down every frame`;
    process.stderr.write(`check:slide-launch park ${r.park} at ${what}\n  ${control ? 'control:       ' : 'as the game is:'} ${said}\n`);
    const flung = !r.out || !(r.fastest <= r.fair) || (slow && !(r.longest <= LONGEST_STEP));
    if (r.fastest === 0 || (!slow && r.peeks === 0)) failures.push(`park ${r.park} at ${what}, ${r.arm}: nothing was measured — ${said}`);
    else if (!control && flung) failures.push(`park ${r.park} at ${what}: she was flung, or could have been (#1142) — ${said}`);
    if (control && flung) flungControls.add(`${r.park} ${r.arm}`);
  }
  for (const park of PARKS) {
    for (const arm of ['peeked-control', 'slow-control']) {
      if (!flungControls.has(`${park} ${arm}`)) failures.push(`park ${park}, ${arm}: broke nothing on any ride — so these rides could not have caught it, and asserted nothing`);
    }
  }
  const say = (r: ArmResult): string =>
    r.firedAt === null
      ? 'her legs were never pressed in: she never sank within reach of the floor'
      : `legs pressed in ${r.firedAt.toFixed(2)} s in; her energy rose ${r.rise.toFixed(0)} J over the least it had been (${r.riseAt.toFixed(2)} s), thrown past ${r.limit.toFixed(0)}; ` +
        `all of her up to ${r.allOfHerUp.toFixed(2)} m over the floor; ${r.samples} steps measured${r.handedBack ? '' : '; NEVER HANDED BACK'}`;
  for (const park of PARKS) {
    for (const fps of RATES) {
      const fixed = results.find((r) => r.park === park && r.fps === fps && r.arm === 'fixed')!;
      const control = results.find((r) => r.park === park && r.fps === fps && r.arm === 'control')!;
      process.stderr.write(`check:slide-launch park ${park} at ${fps} fps\n  as the game is: ${say(fixed)}\n  control:        ${say(control)}\n`);
      const where = `park ${park} at ${fps} fps`;
      if (fixed.firedAt === null || fixed.samples === 0) failures.push(`${where}: nothing was measured — ${say(fixed)}`);
      else if (!(fixed.rise <= fixed.limit)) failures.push(`${where}: she was thrown — ${say(fixed)}`);
      if (!fixed.handedBack) failures.push(`${where}: the ride never handed her back`);
      if (control.firedAt === null || !(control.rise > control.limit)) {
        failures.push(`${where}: the control (no look-ahead, no energy ceiling) was not thrown — ${say(control)} — so this ride could not have caught a throw, and asserted nothing`);
      }
    }
  }
  process.stderr.write(
    `check:slide-launch — not covered: her look-ahead on its own (no landing found where taking it away alone throws her — the energy ceiling stops that throw too), the press at other frame rates than ${RATES.join(', ')} fps, jittered frames, rides after the first on a park, the other ${SUPPORTED_PARK_SEEDS.length - PARKS.length} parks (scripts/physics/launch-hunt.mts rides those; a lab, not a gate)\n`,
  );
  if (failures.length > 0) {
    process.stderr.write(`check:slide-launch FAILED:\n${failures.map((f) => `  - ${f}`).join('\n')}\n`);
    process.exit(1);
  }
  process.stderr.write('check:slide-launch OK\n');
}
