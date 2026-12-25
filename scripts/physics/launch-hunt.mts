/**
 * **Does she ever clip into the ground and get shot into the sky?** (Jim,
 * riding #909's preview, 14 December 2026: *"in one run the player clipped
 * into the ground and was shot into the sky"* — about one ride in five, on
 * one park, on a 120 Hz Mac.)
 *
 * One park, `LGP_SEED=n`, built once, and ridden `--rides=N` times in a row
 * in the game's own frame loop, the way a child rides it again and again: the
 * pile is left as the last landing left it. Every frame's dt is jittered
 * round `--fps=` (±`--jitter=` of it, and one frame in `--spike-every=` a
 * hitch of 1/30–1/15 s), from a seeded generator (`--rng=`), so a launch is
 * reproduced exactly by its seed. Between rides she walks into the balls and
 * out again on a random bearing (`--walk=0` stands her still).
 *
 * Watched every frame, out of the chute and on foot after it, every piece of
 * her (on the slide its three bodies, on foot her feet): its height over the
 * floor under it (the ground, the pit's floor or its wall — a ray down from
 * 40 m over her, along her up), how deep its contacts with that floor go, and
 * its speed along up; in the chute, how far she strays off its line and how
 * low she gets. **CLIP**: a piece more than `--depth=` into the floor, or its
 * middle a quarter metre under it. **LAUNCH**: all of her (her lowest piece)
 * higher than `--launch-height=` over the floor once she has settled for
 * `--settle=` s, or a piece going up faster than `--launch-speed=` — read
 * straight after the world steps, so a one-step spike the energy ceiling then
 * takes away (`SlideBody`'s `SPARE_LIFT`; `the ceiling took` says how much)
 * still counts: read the height. **BALL BLAST**: a ball of the pit going faster
 * than `--ball-speed=` (25 m/s; see {@link BALL_BLAST}). A ride the game gave
 * up on (stuck in or thrown out of the chute) counts too. Exit 1 on any.
 *
 * Controls, each taking one fix away: `--no-guard` (the energy ceiling),
 * `--no-look-ahead` (her swept collision out of the mouth).
 * `--ball-mass=` makes every ball that heavy (kg).
 * `--pets=` puts companions out with her; `--landing-dt=`/`--landing-frames=`
 * force long frames from the mouth; `--trace` prints every frame.
 *
 * Found with it, 14 December 2026, all on park 2: a 46.7 ms frame at 120 fps
 * sinking her into the balls (`--rng=12 --pets=3 --walk=0`, ride 2), and her
 * legs pushed out of the pit's floor at 14.5 m/s lying still at 60 fps
 * (`--fps=60 --rng=13 --pets=1`, ride 7). With both fixes in, 66 rides at 30,
 * 45, 60 and 120 fps threw her nowhere.
 */
import '../headless-canvas.mjs';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { Player } from '../../src/entities/Player.ts';
import { IsoCamera } from '../../src/core/IsoCamera.ts';
import { upFor } from '../../src/world/up.ts';
import type { SlideBody } from '../../src/world/slide/SlideBody.ts';
import { Parade } from '../../src/entities/parade/Parade.ts';
import { gameStore } from '../../src/state/index.ts';
import { shopItem } from '../../src/world/building/shops/catalogue.ts';
import type { Collider, RigidBody } from '../../src/physics/Physics.ts';
import { PLAYER_RADIUS } from '../../src/core/constants.ts';
import { BALL_PIT_RADIUS } from '../../src/world/building/ballPitSize.ts';

function arg(name: string, fallback: number): number {
  const found = process.argv.find((a) => a.startsWith(`--${name}=`));
  return found === undefined ? fallback : Number(found.slice(name.length + 3));
}
const RIDES = arg('rides', 10);
const FPS = arg('fps', 120);
const JITTER = arg('jitter', 0.2);
const SPIKE_EVERY = arg('spike-every', 300);
const RNG = arg('rng', 1);
const WALK = arg('walk', 1);
const LAUNCH_SPEED = arg('launch-speed', 12);
/** All of her (her lowest piece, or her feet) this far over the floor, once she has been out of the mouth `--settle=` s: thrown, not flying off the end. */
const LAUNCH_HEIGHT = arg('launch-height', 2.5);
const SETTLE = arg('settle', 1);
const TRACE = process.argv.includes('--trace');
/** Companions out with her (`--pets=`, 0-3): the front of her line rides the chute behind her, as in the game. */
const PETS = arg('pets', 0);
// Experiments, all off by default: the world stepped in pieces no longer than
// `--substep=` s; soft (predictive) swept collision of `--soft-ccd=` m on her
// pieces; the contacts' stiffness `--natural-frequency=` Hz.
const SUBSTEP = arg('substep', 0);
const SOFT_CCD = arg('soft-ccd', 0);
const NATURAL_FREQUENCY = arg('natural-frequency', 0);
/** Long frames forced from the frame she first leaves the mouth: `--landing-dt=` ms each, for `--landing-frames=` frames (0: none). */
const LANDING_DT = arg('landing-dt', 0) / 1000;
const LANDING_FRAMES = arg('landing-frames', 0);
const DEPTH_LIMIT = arg('depth', 0.1);
/**
 * **A ball thrown faster than this is a BALL BLAST**, m/s: the fastest a ball
 * can fairly leave anything that hits it is twice that thing's speed, and the
 * fastest thing in the pit is her, 12 m/s at most out of the mouth; past 25 a
 * ball is also falling faster than the air lets it (`BallPit`'s `BALL_AIR`).
 */
const BALL_BLAST = arg('ball-speed', 25);
/** `--ball-mass=`: every ball made this heavy, kg, to try another. */
const BALL_MASS = arg('ball-mass', 0);
// Controls, each taking one of the fixes away: her energy ceiling out of the
// mouth (`--no-guard`), her look-ahead (`--no-look-ahead`).
const NO_GUARD = process.argv.includes('--no-guard');
const NO_LOOK_AHEAD = process.argv.includes('--no-look-ahead');

let rngState = RNG >>> 0 || 1;
function random(): number {
  // mulberry32
  rngState = (rngState + 0x6d2b79f5) >>> 0;
  let t = rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
let frameNo = 0;
let forced = 0;
function nextDt(): number {
  frameNo += 1;
  if (forced > 0) {
    forced -= 1;
    return LANDING_DT;
  }
  if (SPIKE_EVERY > 0 && random() < 1 / SPIKE_EVERY) return 1 / 30 + random() * (1 / 15 - 1 / 30);
  return (1 / FPS) * (1 + (random() * 2 - 1) * JITTER);
}

const seed = process.env['LGP_SEED'] ?? '(canonical)';
const { world, scene } = quietly(() => buildHeadlessPark());
const camera = new IsoCamera();
const player = quietly(() => new Player(world.physics, camera, new Vector3(0, 0, 0)));
scene.add(player.group);
world.attachPlayer(player as never);
const PET_IDS = ['pet.kitten', 'pet.bunny', 'pet.mouse'];
for (const id of PET_IDS.slice(0, PETS)) {
  const spec = shopItem(id);
  if (!spec) throw new Error(`launch-hunt: no catalogue entry for ${id}`);
  gameStore.invitePet(spec);
  gameStore.petArrived();
}
const parade = PETS > 0 ? new Parade(player, world as never, camera) : null;
if (parade) {
  scene.add(parade.group);
  (world.building as unknown as { petParade: unknown }).petParade = parade;
}
const physics = world.physics;
if (NATURAL_FREQUENCY > 0) physics.world.integrationParameters.contact_natural_frequency = NATURAL_FREQUENCY;
if (SUBSTEP > 0) {
  const whole = physics.stepWorld.bind(physics);
  physics.stepWorld = (): void => {
    const params = physics.world.integrationParameters;
    const dt = params.dt;
    const n = Math.max(1, Math.ceil(dt / SUBSTEP - 1e-9));
    params.dt = dt / n;
    for (let i = 0; i < n; i += 1) whole();
    params.dt = dt;
  };
}
const castle = world.building as unknown as { slideBody: SlideBody };
/** Joules her energy ceiling took this ride, and the most in one step. */
let guardTaken = 0;
let guardMost = 0;
const pieces = (): readonly { readonly body: RigidBody }[] => (castle.slideBody as unknown as { pieces: { body: RigidBody }[] }).pieces;
{
  const proto = Object.getPrototypeOf(castle.slideBody) as { holdEnergy(): number };
  const holdEnergy = proto.holdEnergy;
  proto.holdEnergy = function (this: { ceiling: number }): number {
    const was = this.ceiling;
    const taken = NO_GUARD ? 0 : holdEnergy.call(this);
    if (TRACE) console.log(`guard ${elapsed.toFixed(3)} ceiling ${was.toFixed(1)} -> ${this.ceiling.toFixed(1)} took ${taken.toFixed(1)}`);
    guardTaken += taken;
    if (taken > guardMost) guardMost = taken;
    return taken;
  };
  if (NO_LOOK_AHEAD) (physics.R.RigidBody.prototype as { setSoftCcdPrediction(): void }).setSoftCcdPrediction = (): void => {};
}
const warn = console.warn;
/** What the ride said when it gave up on her this ride ("stuck" or "thrown out" of the chute), if it did. */
let gaveUp = '';
console.warn = (...args: unknown[]): void => {
  const said = String(args[0] ?? '');
  if (said.startsWith('the ginormous slide:')) gaveUp = said;
};

const still = { moveX: 0, moveY: 0, moveAmount: 0, manualMoveActive: false, isDown: () => false, justPressed: () => false, setMouseCaptureActive: (): void => {}, setNavigationMove: (): void => {}, setNavigationSprint: (): void => {} };
let input: typeof still = still;
function stickAlong(dx: number, dz: number): typeof still {
  const len = Math.hypot(dx, dz) || 1;
  return { ...still, moveX: (dx / len) * camera.right.x + (dz / len) * camera.right.z, moveY: (dx / len) * camera.forward.x + (dz / len) * camera.forward.z, moveAmount: 1, manualMoveActive: true };
}
let elapsed = 0;
let lastDt = 1 / FPS;
function frame(): void {
  const dt = nextDt();
  lastDt = dt;
  elapsed += dt;
  const context = { dt, elapsed, frame: frameNo, input, playerPosition: player.position, cameraForward: camera.forward };
  player.update(context as never);
  world.update(context as never);
  parade?.update(context as never);
  if (SOFT_CCD > 0 && castle.slideBody.sliding) for (const { body } of pieces()) body.setSoftCcdPrediction(SOFT_CCD);
  const t0 = performance.now();
  world.physics.step(dt);
  lastStepMs = performance.now() - t0;
  // The fastest ball this step, and where.
  physics.world.forEachActiveRigidBody((body) => {
    if (physics.infoOf(body.collider(0))?.what !== 'a ball') return;
    const v = body.linvel();
    const speed = Math.hypot(v.x, v.y, v.z);
    if (speed <= fastestBall) return;
    const p = body.translation();
    fastestBall = speed;
    fastestBallAt = `${Math.hypot(p.x - pitMiddle.x, p.z - pitMiddle.z).toFixed(1)} m from the pit's middle, ${player.riding ? 'riding' : 'on foot'}`;
  });
}
/** The fastest any ball went this ride, m/s, and where. */
let fastestBall = 0;
let fastestBallAt = '';
/** Wall-clock milliseconds the last physics step took here: what a frame of hers costs the engine. */
let lastStepMs = 0;

const FLOORS = new Set(['ground', 'ball pit floor', 'ball pit wall']);
const isFloor = (c: Collider): boolean => FLOORS.has(physics.infoOf(c)?.what ?? '');
const up = new Vector3();
const probe = new physics.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
/** Height of `p` over the floor under it, along its up; NaN with no floor within 80 m. */
function overFloor(p: { x: number; y: number; z: number }): { h: number; what: string } {
  upFor(p.x, p.y, p.z, up);
  probe.origin = { x: p.x + up.x * 40, y: p.y + up.y * 40, z: p.z + up.z * 40 };
  probe.dir = { x: -up.x, y: -up.y, z: -up.z };
  const hit = physics.world.castRay(probe, 80, true, physics.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, isFloor);
  if (!hit) return { h: Number.NaN, what: 'nothing' };
  // The hit is `toi` down from 40 m over her: her height over it is what is left.
  return { h: hit.timeOfImpact - 40, what: physics.infoOf(hit.collider)?.what ?? '?' };
}

/** Everything a piece of her touches this step, by what it is (and how deep, mm), for the trace. */
function touching(c: Collider): string {
  const seen = new Map<string, { depth: number; push: number }>();
  physics.world.contactPairsWith(c, (other) => {
    const w = physics.infoOf(other)?.what ?? '?';
    let depth = -Infinity;
    let push = 0;
    physics.world.contactPair(c, other, (m) => {
      for (let i = 0; i < m.numContacts(); i += 1) {
        depth = Math.max(depth, -m.contactDist(i));
        push += m.contactImpulse(i);
      }
    });
    if (depth === -Infinity) return;
    const kind = other.parent()?.isKinematic() ? 'K' : other.parent()?.isDynamic() ? '' : 'S';
    const key = `${w}${kind ? `(${kind})` : ''}`;
    const was = seen.get(key) ?? { depth: -Infinity, push: 0 };
    seen.set(key, { depth: Math.max(was.depth, depth), push: was.push + push });
  });
  return [...seen].map(([k, d]) => `${k}:${(d.depth * 1000).toFixed(0)}mm/${d.push.toFixed(1)}Ns`).join(',');
}

/** How far a piece of her is pushed into the ground, the pit's floor or its wall: the deepest contact the engine holds between them. */
function sunk(c: Collider): { depth: number; what: string } {
  let depth = 0;
  let what = '';
  physics.world.contactPairsWith(c, (other) => {
    const w = physics.infoOf(other)?.what ?? '';
    if (!FLOORS.has(w)) return;
    physics.world.contactPair(c, other, (m) => {
      for (let i = 0; i < m.numContacts(); i += 1) {
        const d = -m.contactDist(i);
        if (d > depth) {
          depth = d;
          what = w;
        }
      }
    });
  });
  return { depth, what };
}

const isGround = (c: Collider): boolean => physics.infoOf(c)?.what === 'ground';
/** Height of `p` over the park's own ground under it (the chute is not ground): NaN with none within 80 m. */
function overGround(p: { x: number; y: number; z: number }): { h: number } {
  upFor(p.x, p.y, p.z, up);
  probe.origin = { x: p.x + up.x * 40, y: p.y + up.y * 40, z: p.z + up.z * 40 };
  probe.dir = { x: -up.x, y: -up.y, z: -up.z };
  const hit = physics.world.castRay(probe, 80, true, physics.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, isGround);
  return { h: hit ? hit.timeOfImpact - 40 : Number.NaN };
}

interface Worst { chuteLowest: number; chuteLowestAt: string; offLine: number; offLineAt: string; slowestStep: number; slowestStepAt: string; lowest: number; lowestWhat: string; lowestAt: string; highest: number; highestAt: string; fastestUp: number; fastestUpAt: string; deepest: number; deepestAt: string; wholeHighest: number; wholeHighestAt: string }
const fresh = (): Worst => ({ chuteLowest: Infinity, chuteLowestAt: '', offLine: 0, offLineAt: '', slowestStep: 0, slowestStepAt: '', lowest: Infinity, lowestWhat: '', lowestAt: '', highest: -Infinity, highestAt: '', fastestUp: -Infinity, fastestUpAt: '', deepest: 0, deepestAt: '', wholeHighest: -Infinity, wholeHighestAt: '' });
const PIECE_NAMES = ['legs', 'middle', 'head'];
function watch(w: Worst, phase: string, t: number): void {
  const at = (what: string): string => `${phase} ${t.toFixed(2)} s, ${what}, frame dt ${(lastDt * 1000).toFixed(1)} ms`;
  const body = castle.slideBody;
  if (body.sliding) {
    if (lastStepMs > w.slowestStep) Object.assign(w, { slowestStep: lastStepMs, slowestStepAt: at(body.out ? 'out' : 'in the chute') });
    if (!body.out) {
      // In the chute: nothing of her under the ground, and how far off the chute's line she is.
      if (body.offLine > w.offLine) Object.assign(w, { offLine: body.offLine, offLineAt: at('in the chute') });
      if (TRACE) console.log(`chute ${t.toFixed(3)} t ${body.t.toFixed(4)} speed ${body.speed.toFixed(2)} along ${(body as unknown as { along: number }).along.toFixed(2)} offLine ${body.offLine.toFixed(3)} dt ${(lastDt * 1000).toFixed(1)}`);
      if (TRACE) {
        for (const [k, { body: rb }] of pieces().entries()) {
          const v = rb.linvel();
          console.log(`  chute-piece ${t.toFixed(3)} ${PIECE_NAMES[k]} v (${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)}) spin ${Math.hypot(rb.angvel().x, rb.angvel().y, rb.angvel().z).toFixed(1)} touching ${touching(rb.collider(0))}`);
        }
      }
      for (const [k, { body: rb }] of pieces().entries()) {
        const p = rb.translation();
        const { h } = overGround(p);
        if (h < w.chuteLowest) Object.assign(w, { chuteLowest: h, chuteLowestAt: at(`${PIECE_NAMES[k]} in the chute at (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`) });
      }
      return;
    }
    if (!landed) {
      landed = true;
      outAt = elapsed;
      forced = LANDING_FRAMES;
    }
    if (Number.isNaN(touchAt) && touchedDown()) touchAt = elapsed;
    let lowestPiece = Infinity;
    for (const [k, { body: rb }] of pieces().entries()) {
      const { depth, what: into } = sunk(rb.collider(0));
      if (depth > w.deepest) Object.assign(w, { deepest: depth, deepestAt: at(`${PIECE_NAMES[k]} into ${into}`) });
      const p = rb.translation();
      const v = rb.linvel();
      const { h, what } = overFloor(p);
      upFor(p.x, p.y, p.z, up);
      const vUp = v.x * up.x + v.y * up.y + v.z * up.z;
      if (h < w.lowest) Object.assign(w, { lowest: h, lowestWhat: what, lowestAt: at(`${PIECE_NAMES[k]} at (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`) });
      if (h > w.highest) Object.assign(w, { highest: h, highestAt: at(PIECE_NAMES[k]!) });
      if (vUp > w.fastestUp) Object.assign(w, { fastestUp: vUp, fastestUpAt: at(PIECE_NAMES[k]!) });
      if (h < lowestPiece) lowestPiece = h;
      if (landing()) noteOut(p.x, p.y, p.z);
      if (TRACE) console.log(`trace ${phase} ${t.toFixed(3)} ${PIECE_NAMES[k]} h ${h.toFixed(3)} over ${what} vUp ${vUp.toFixed(2)} speed ${Math.hypot(v.x, v.y, v.z).toFixed(2)} fromPit ${Math.hypot(p.x - pitMiddle.x, p.z - pitMiddle.z).toFixed(2)} sunk ${depth.toFixed(3)} dt ${(lastDt * 1000).toFixed(1)} spin ${Math.hypot(rb.angvel().x, rb.angvel().y, rb.angvel().z).toFixed(1)} touching ${touching(rb.collider(0))}`);
    }
    if (elapsed - outAt > SETTLE && lowestPiece > w.wholeHighest) Object.assign(w, { wholeHighest: lowestPiece, wholeHighestAt: at('all of her') });
    return;
  }
  if (player.riding) return;
  const p = player.position;
  // Handed back before touching anything: that is her touch-down.
  if (landed && Number.isNaN(touchAt)) touchAt = elapsed;
  if (landing()) noteOut(p.x, p.y, p.z);
  const { h, what } = overFloor(p);
  const vUp = player.verticalSpeed;
  if (h < w.lowest) Object.assign(w, { lowest: h, lowestWhat: what, lowestAt: at(`her feet at (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`) });
  if (h > w.highest) Object.assign(w, { highest: h, highestAt: at('her feet') });
  if (vUp > w.fastestUp) Object.assign(w, { fastestUp: vUp, fastestUpAt: at('her feet') });
  if (h > w.wholeHighest) Object.assign(w, { wholeHighest: h, wholeHighestAt: at('her feet') });
  if (TRACE) console.log(`trace ${phase} ${t.toFixed(3)} feet h ${h.toFixed(3)} over ${what} vUp ${vUp.toFixed(2)} dt ${(lastDt * 1000).toFixed(1)}`);
}
let landed = false;
let outAt = 0;
/**
 * **How far out from the pit's middle any piece of her got**, metres, in its
 * own frame, in the three seconds from her first touching anything out of the
 * mouth (her feet, once the ride has handed her back): PAST THE BALLS over
 * `BALL_PIT_RADIUS - PLAYER_RADIUS`. `slide-ride.mts`'s landing test, measured
 * the same way. Not counted a failure: read, not judged.
 */
let furthestOut = 0;
/** When she first touched something out of the mouth, `elapsed` seconds; NaN until she does. */
let touchAt = Number.NaN;
/** Is any piece of her touching anything but the chute and herself? (`slide-ride.mts`'s `touching`.) */
function touchedDown(): boolean {
  for (const { body: rb } of pieces()) {
    const mine = rb.collider(0);
    let hit = false;
    physics.world.contactPairsWith(mine, (other) => {
      const what = physics.infoOf(other)?.what ?? '?';
      if (hit || what === 'the ginormous slide' || what === 'a child on the slide') return;
      physics.world.contactPair(mine, other, (m) => {
        for (let i = 0; i < m.numContacts(); i += 1) if (m.contactDist(i) < 0.01) hit = true;
      });
    });
    if (hit) return true;
  }
  return false;
}
/** Within three seconds of touching down. */
const landing = (): boolean => !Number.isNaN(touchAt) && elapsed - touchAt <= 3;
const PAST_THE_BALLS = BALL_PIT_RADIUS - PLAYER_RADIUS;
const _out = new Vector3();
function noteOut(x: number, y: number, z: number): void {
  _out.set(x, y, z).applyMatrix4(toPit);
  furthestOut = Math.max(furthestOut, Math.hypot(_out.x, _out.z));
}

const pit = world.building.ballPit;
if (BALL_MASS > 0) {
  // The planet's pull on a ball is a force set once, its mass times the pull
  // (`BallPit`): scaled with the mass, or a heavier ball falls slower.
  physics.world.forEachRigidBody((body) => {
    if (physics.infoOf(body.collider(0))?.what !== 'a ball') return;
    const k = BALL_MASS / body.mass();
    const pull = body.userForce();
    body.resetForces(false);
    body.addForce({ x: pull.x * k, y: pull.y * k, z: pull.z * k }, false);
    body.collider(0).setMass(BALL_MASS);
  });
}
const pitMiddle = pit.group.getWorldPosition(new Vector3());
const pitQuat = pit.group.getWorldQuaternion(new Quaternion());
pit.group.updateWorldMatrix(true, false);
const toPit = new Matrix4().copy(pit.group.matrixWorld).invert();
let pastTheBalls = 0;
if (player.riding) player.letGo();
for (let t = 0; t < 2; t += lastDt) frame();
let failures = 0;
for (let ride = 1; ride <= RIDES; ride += 1) {
  const w = fresh();
  guardTaken = 0;
  guardMost = 0;
  fastestBall = 0;
  fastestBallAt = '';
  furthestOut = 0;
  touchAt = Number.NaN;
  landed = false;
  gaveUp = '';
  input = still;
  if (!world.building.requestBoardSlide(false)) {
    console.log(`ride ${ride}: the slide would not board`);
    process.exit(1);
  }
  let t = 0;
  while (!player.riding && t < 10) {
    frame();
    t += lastDt;
  }
  t = 0;
  while (player.riding && t < 60) {
    frame();
    t += lastDt;
    watch(w, 'riding', t);
  }
  const handedBackFromPit = Math.hypot(player.position.x - pitMiddle.x, player.position.z - pitMiddle.z);
  // Handed back: three seconds where she was put, then a walk into the balls and out the other side.
  for (let s = 0; s < 3; s += lastDt) {
    frame();
    watch(w, 'after', s);
  }
  if (WALK) {
    const bearing = random() * Math.PI * 2;
    const toMiddle = pitMiddle.clone().sub(player.position);
    const inward = stickAlong(toMiddle.x + Math.sin(bearing), toMiddle.z + Math.cos(bearing));
    input = inward;
    for (let s = 0; s < 4; s += lastDt) {
      frame();
      watch(w, 'walking in', s);
    }
    const out = new Vector3(Math.sin(bearing), 0, Math.cos(bearing)).applyQuaternion(pitQuat);
    input = stickAlong(out.x, out.z);
    for (let s = 0; s < 5; s += lastDt) {
      frame();
      watch(w, 'walking out', s);
    }
    input = still;
  }
  // In the floor: a piece pushed more than `--depth=` into it, or her middle (or feet) under its surface.
  const clip = w.deepest > DEPTH_LIMIT || w.lowest < -0.25 || w.chuteLowest < -0.25;
  // Shot up: all of her off the floor by more than `--launch-height=`, or any piece going up faster than `--launch-speed=`.
  const launch = w.wholeHighest > LAUNCH_HEIGHT || w.fastestUp > LAUNCH_SPEED;
  const blast = fastestBall > BALL_BLAST;
  if (clip || launch || gaveUp || blast) failures += 1;
  const past = landed && furthestOut > PAST_THE_BALLS;
  if (past) pastTheBalls += 1;
  console.log(
    `ride ${ride}: lowest ${w.lowest.toFixed(3)} m over ${w.lowestWhat} (${w.lowestAt}); highest ${w.highest.toFixed(2)} m (${w.highestAt}); ` +
      `fastest up ${w.fastestUp.toFixed(2)} m/s (${w.fastestUpAt}); deepest ${w.deepest.toFixed(3)} m (${w.deepestAt}); all of her up to ${w.wholeHighest.toFixed(2)} m (${w.wholeHighestAt}); handed back ${handedBackFromPit.toFixed(1)} m from the pit's middle; slowest step ${w.slowestStep.toFixed(1)} ms (${w.slowestStepAt}); in the chute lowest ${w.chuteLowest.toFixed(2)} m over the ground (${w.chuteLowestAt}), ${w.offLine.toFixed(2)} m off its line at most; the ceiling took ${guardTaken.toFixed(0)} J (${guardMost.toFixed(0)} J at most in one step); the fastest ball ${fastestBall.toFixed(1)} m/s (${fastestBallAt}); furthest out ${landed ? furthestOut.toFixed(2) : '-'} m from the pit's middle${past ? ' PAST THE BALLS' : ''}` +
      `${gaveUp ? ` GAVE UP: ${gaveUp}` : ''}` +
      `${clip ? ' CLIP' : ''}${launch ? ' LAUNCH' : ''}${blast ? ' BALL BLAST' : ''}`,
  );
}
console.warn = warn;
console.log(`HUNT ${JSON.stringify({ seed, ballMass: BALL_MASS || 'as built', pets: PETS, noGuard: NO_GUARD, noLookAhead: NO_LOOK_AHEAD, substep: SUBSTEP, softCcd: SOFT_CCD, naturalFrequency: NATURAL_FREQUENCY, fps: FPS, jitter: JITTER, spikeEvery: SPIKE_EVERY, landingDt: LANDING_DT, landingFrames: LANDING_FRAMES, rng: RNG, rides: RIDES, failures, pastTheBalls })}`);
process.exit(failures > 0 ? 1 : 0);
