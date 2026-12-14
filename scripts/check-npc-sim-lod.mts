/**
 * **Are children the camera cannot see simulated in fewer steps — and do they
 * still end up where they would have?**
 *
 * ```
 * pnpm run check:npc-sim-lod
 * ```
 *
 * Step 11 of docs/perf/FRAME-DROPS-2026-11.md (`src/entities/npc/simLod.ts`).
 * Builds the real park headless, stands the player at the park's own spawn
 * with the real isometric camera on her, tells NPC simulation which camera
 * drew the frame exactly as `Game.render` does, and asks four things:
 *
 * 1. **The counts.** Over the same frames, `NpcCharacter.update` calls and
 *    kid-crowd `commit`s with the throttle off, then on. On, the steps must be
 *    (every-frame children) + (throttled children)/2 and the poses and commits
 *    (every-frame) + (throttled)/4.
 * 2. **Flat, not spiky.** No frame poses more than a quarter of the park's
 *    children among the throttled ones (plus one for rounding).
 * 3. **Nobody on screen is throttled.** Every frame, every garden child whose
 *    feet or head the camera can see was stepped that frame. Measured with
 *    this file's own frustum, not by asking the code under test.
 * 4. **Banked time is the same time.** Two real `NpcCharacter`s on the park's
 *    real ground walk the same square circuit for 20 simulated seconds, one
 *    stepped every frame and one on the throttle's schedule. Along a straight
 *    they must stay together; what the throttle is allowed to cost is what its
 *    two-frame steps and two-frame decisions do at a corner (see
 *    {@link driftAllowedAfter}), and nothing else. That arithmetic holds on
 *    open, level ground, so the circuit is put on some — the open square
 *    nearest the planet's top — and both premises are measured on every run,
 *    not assumed (see {@link findOpenLevelSquare}).
 *
 * Mutations, each of which must turn it red:
 *
 * - `--mutate=no-throttle` — the throttle is left off for the "on" run (1).
 * - `--mutate=blind` — NPC simulation is told nothing is on screen (3).
 * - `--mutate=drop-banked` — the throttled walker is stepped with one frame's
 *   time instead of the banked time (4).
 */
import './headless-canvas.mjs';
import { Frustum, Matrix4, Object3D, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { InputSystem } from '../src/core/input/InputSystem.ts';
import { InstancedCrowd, cullCrowdsFor } from '../src/entities/npc/InstancedCrowd.ts';
import { NpcCharacter } from '../src/entities/npc/NpcCharacter.ts';
import { CrowdBody } from '../src/entities/npc/crowdBody.ts';
import {
  NpcSimLod,
  NpcView,
  SIM_LOD_POSE_EVERY,
  SIM_LOD_STEER_EVERY,
  SIM_POSE,
  noteNpcViewCamera,
} from '../src/entities/npc/simLod.ts';
import type { CharacterDriver, CharacterIntent, DriverContext } from '../src/entities/npc/driver.ts';
import type { NpcAvatar } from '../src/entities/npc/npcAvatar.ts';
import { ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z } from '../src/world/entrance/layout.ts';
import { SPACE_GARDEN, spaceAt } from '../src/world/spaces.ts';
import { upFor } from '../src/world/up.ts';
import type { FrameContext } from '../src/core/types.ts';

const mutation = process.argv.find((a) => a.startsWith('--mutate='))?.slice('--mutate='.length) ?? '';
const failures: string[] = [];

// ------------------------------------------------------------ instruments
/** Who had `update` called this frame — counted at the method, not read off the scheduler. */
const steppedThisFrame = new Set<NpcCharacter>();
let updateCalls = 0;
const realUpdate = NpcCharacter.prototype.update;
NpcCharacter.prototype.update = function (this: NpcCharacter, ...args: Parameters<typeof realUpdate>): void {
  updateCalls += 1;
  steppedThisFrame.add(this);
  realUpdate.apply(this, args);
};

const park = buildHeadlessPark();
const { world, camera: iso, scene } = park;
const npcs = world.npcs;

/** `commit`s on the children's own crowd only — the two blob pets are committed every frame regardless. */
let kidCommits = 0;
const kidMembers = new Set<object>();
for (const kid of npcs.all) if (kid.avatar.member) kidMembers.add(kid.avatar.member);
const realCommit = InstancedCrowd.prototype.commit;
InstancedCrowd.prototype.commit = function (this: InstancedCrowd, member): void {
  if (kidMembers.has(member)) kidCommits += 1;
  realCommit.call(this, member);
};

// ---------------------------------------------------------------- driving
const input = new InputSystem();
const DT = 1 / 60;
const at = new Vector3(ENTRANCE_PLAYER_X, 0, ENTRANCE_PLAYER_Z);
at.y = park.sample(at.x, at.z, 50);
const zero = new Vector3();
const playerPosition = new Vector3();
let frame = 0;

class BlindView extends NpcView {
  override onScreen(): boolean {
    return false;
  }
}
if (mutation === 'blind') npcs.view = new BlindView();

const seen = new Frustum();
const seenMatrix = new Matrix4();
const head = new Vector3();
let onScreenChecks = 0;
let onScreenThrottled = 0;

/** One frame as `Game` runs it: update, move the camera, cull, tell NPC simulation what drew. */
function stepFrame(view: boolean): void {
  playerPosition.copy(at);
  const context: FrameContext = {
    dt: DT,
    elapsed: frame * DT,
    input,
    playerPosition,
    cameraForward: iso.forward as Vector3,
    frame,
  };
  steppedThisFrame.clear();
  quietly(() => world.update(context));
  world.physics.step(context.dt);
  frame += 1;

  if (view) {
    // Whoever the camera that drew the *previous* frame could see must have
    // been stepped in this one — `seen` is still that camera here.
    for (const kid of npcs.all) {
      if (spaceAt(kid.position.x, kid.position.z) !== SPACE_GARDEN) continue;
      head.copy(kid.position);
      head.y += kid.avatar.height;
      if (!seen.containsPoint(kid.position) && !seen.containsPoint(head)) continue;
      onScreenChecks += 1;
      if (!steppedThisFrame.has(kid)) {
        onScreenThrottled += 1;
        if (onScreenThrottled <= 3) {
          failures.push(
            `frame ${frame}: ${kid.name} is on screen at (${kid.position.x.toFixed(1)}, ${kid.position.z.toFixed(1)}) and was not stepped`,
          );
        }
      }
    }
  }

  iso.update(context, at, zero);
  if (!view) return;
  cullCrowdsFor(scene, iso.camera);
  noteNpcViewCamera(iso.camera);
  seenMatrix.multiplyMatrices(iso.camera.projectionMatrix, iso.camera.matrixWorldInverse);
  seen.setFromProjectionMatrix(seenMatrix, iso.camera.coordinateSystem, iso.camera.reversedDepth);
}

iso.resize(1440, 900);
iso.snapZoomTarget(1);
iso.snapTo(at);
// Let the park settle with nobody telling NPC simulation what is on screen:
// with no view, everybody is stepped every frame.
for (let i = 0; i < 600; i += 1) stepFrame(false);
const unviewed = { ...npcs.simLod.counts };
if (unviewed.eligible === 0) {
  console.error('check:npc-sim-lod: nobody was offered a step in 600 frames — nothing to measure');
  process.exit(1);
}
if (unviewed.steered !== unviewed.eligible) {
  failures.push(
    `with no view noted, ${unviewed.steered} of ${unviewed.eligible} offered steps were taken — a crowd nobody has described the camera to must run at full rate`,
  );
}

const FRAMES = 600;
interface Run {
  updates: number;
  commits: number;
  eligible: number;
  everyFrame: number;
  posed: number;
  peak: number;
}
function run(throttle: boolean): Run {
  npcs.simLod.enabled = throttle;
  // Two frames to seat the view before counting.
  stepFrame(true);
  stepFrame(true);
  npcs.simLod.resetCounts();
  updateCalls = 0;
  kidCommits = 0;
  for (let i = 0; i < FRAMES; i += 1) stepFrame(true);
  // One more `beginFrame` folds the last frame's stagger count into the peak.
  const c = npcs.simLod.counts;
  return {
    updates: updateCalls,
    commits: kidCommits,
    eligible: c.eligible,
    everyFrame: c.everyFrame,
    posed: c.posed,
    peak: c.peakThrottledPoses,
  };
}

const before = run(false);
const after = run(mutation !== 'no-throttle');
npcs.simLod.enabled = true;

const per = (n: number): string => (n / FRAMES).toFixed(2);
const throttled = after.eligible - after.everyFrame;
const expectedUpdates = after.everyFrame + throttled / SIM_LOD_STEER_EVERY;
const expectedPoses = after.everyFrame + throttled / SIM_LOD_POSE_EVERY;

if (before.updates !== before.eligible) {
  failures.push(`throttle off: ${before.updates} updates for ${before.eligible} offered — expected every one taken`);
}
if (throttled < FRAMES) {
  failures.push(
    `only ${per(throttled)} children a frame were off screen and far from her at the spawn — too few to measure a ratio on (wanted at least 1)`,
  );
}
// The schedule is exact per child; the slack is for children changing tier mid-run.
const SLACK = 0.03;
if (Math.abs(after.updates - expectedUpdates) > expectedUpdates * SLACK) {
  failures.push(
    `throttle on: ${per(after.updates)} updates a frame, expected ${per(expectedUpdates)} ` +
      `(${per(after.everyFrame)} every-frame + ${per(throttled)} throttled / ${SIM_LOD_STEER_EVERY}); off it was ${per(before.updates)}`,
  );
}
if (Math.abs(after.posed - expectedPoses) > expectedPoses * SLACK) {
  failures.push(
    `throttle on: ${per(after.posed)} poses a frame, expected ${per(expectedPoses)} ` +
      `(${per(after.everyFrame)} every-frame + ${per(throttled)} throttled / ${SIM_LOD_POSE_EVERY}); off it was ${per(before.posed)}`,
  );
}
if (after.commits >= before.commits) {
  failures.push(`throttle on: ${per(after.commits)} kid commits a frame, no fewer than the ${per(before.commits)} with it off`);
}
const peakAllowed = Math.ceil(npcs.all.length / SIM_LOD_POSE_EVERY) + 1;
if (after.peak > peakAllowed) {
  failures.push(`a single frame posed ${after.peak} throttled children; staggered, no frame should pose more than ${peakAllowed}`);
}
if (onScreenChecks === 0) {
  failures.push('no child was ever on screen at the spawn, so "nobody on screen is throttled" measured nothing');
}
if (onScreenThrottled > 0) {
  failures.push(`${onScreenThrottled} of ${onScreenChecks} on-screen child-frames were not stepped`);
}

// ------------------------------------------------- banked time is the same time
const SECONDS = 20;
const steps = Math.round(SECONDS / DT);
/** Half the side of the square circuit, metres: a 6 m square, so each leg is cruised long before its corner. */
const R = 3;

/**
 * **How far apart the two walkers may be after `turns` corners**, in metres.
 *
 * Not a tolerance picked to pass — the throttle's own arithmetic, worked for
 * its two-frame steer lattice ({@link SIM_LOD_STEER_EVERY} = 2; any other
 * needs working again, and this file fails until somebody does). A throttled
 * walker differs from the every-frame one in exactly two ways:
 *
 * - **She takes two frames' walk in one step.** Her velocity is eased first
 *   and walked after, so a change of velocity taken in one long step rather
 *   than two short ones puts her half a frame of that change ahead: half a
 *   stride from a standing start (2.0 cm measured, on a 4.25 cm stride).
 * - **She decides only on her steer frames**, from where she stood when that
 *   step began. Her turn at a corner lands on her own two-frame lattice, and
 *   with the lead she already carries that can be a frame *before* the
 *   every-frame walker turns as well as up to two after.
 *
 * Along a leg the two walk at the same speed, so whatever lead she has is
 * held exactly (it moves by under a hundredth of a stride along a 6 m leg).
 * At a square's corner the two effects come out in whole frames: her lead
 * along the new leg is the start's half stride plus a whole number of strides,
 * moved by at most one at each corner — so at most n + ½ strides after n
 * corners — and across the new leg she is off by at most one stride, which
 * that leg steers back out. So she is never more than
 * `stride · √((n + ½)² + 1)` away, which is under `(n + 1)` strides for every
 * n ≥ 1; and half a stride, under one, before the first corner.
 *
 * Checked, 14 Dec 2026, against a frame-exact model of the two walkers (eased
 * then walked, no physics) over 1600 start phases: never more than 0.954 of
 * `(n + 1)` strides. And on seed 5's open square nearest the planet's top:
 * her lead after each corner +0.49, −0.53, −1.54, −2.54 … −6.54 strides,
 * 28.05 cm at worst after 8 corners and 50.1 m, against 40.0 cm allowed (38.3
 * of it the throttle's, 1.7 for the 2.1° up still leans there) — the 13 Nov
 * reading at the spawn to the millimetre, taken before up leaned there. Every
 * shipped park measures the same 28.0–28.1 cm: on open, level ground the walk
 * does not depend on the park, which is the point.
 *
 * That 13 Nov reading said a corner costs "one stride, for a corner turned a
 * frame late". It is the right bound for an incomplete reason: she turns early
 * as well as late, and a corner costs up to a stride across the leg as well as
 * along it. It holds because the two add at right angles.
 *
 * **Where up leans it does not, and `leanCost` is what leaning can add at a
 * corner.** Out in the park the controller lays each step's walk onto ground
 * that leans with the planet and reads her velocity back off that walk
 * (`CrowdBody.walkedOver`), which turns it towards the slope's contour by up
 * to ½·sin λ·tan λ radians a step, λ being how far up leans. A throttled
 * walker takes half the steps, so through a turn of M steps her velocity can
 * be turned up to (M/2)·½·sin λ·tan λ less than his, for no longer than that
 * turn: up to `stride · M² · sin λ · tan λ / 4` further apart a corner. Near
 * the planet's top that is a few hundredths of a stride. At the spawn, 51.6 m
 * out with up leaning 13.5°, it moved her lead by 1.6 strides at a single
 * corner (seed 5, 14 Dec 2026) where level ground allows one — up has leaned
 * since the Rapier switch (#894, 11 Dec), and this circuit was at the spawn
 * until 14 Dec. See {@link findOpenLevelSquare}.
 *
 * Banked time that was *dropped* costs a stride every skipped frame instead,
 * corner or no corner, and blows through this within a second
 * (`--mutate=drop-banked`).
 */
function driftAllowedAfter(turns: number, stride: number, leanCost: number): number {
  return (turns + 1) * stride + turns * leanCost;
}
if (SIM_LOD_STEER_EVERY !== 2) {
  failures.push(
    `SIM_LOD_STEER_EVERY is ${SIM_LOD_STEER_EVERY}, and driftAllowedAfter is the arithmetic of a two-frame steer lattice — work it again for ${SIM_LOD_STEER_EVERY} before trusting clause 4`,
  );
}

/** Walks a fixed circuit, corner to corner. No dice, no clock: where it is depends only on how far it has walked. */
class CircuitDriver implements CharacterDriver {
  readonly name = 'circuit';
  private next = 1;
  /** Corners turned so far — each is one decision a throttled walker may take on another frame. */
  turns = 0;
  /** The square, first corner first: laid once she is stood on that corner ({@link squareFrom}). */
  corners: readonly (readonly [number, number])[] = [];
  update(context: DriverContext, intent: CharacterIntent): void {
    let [x, z] = this.corners[this.next]!;
    if (Math.hypot(x - context.position.x, z - context.position.z) < 0.5) {
      this.next = (this.next + 1) % this.corners.length;
      this.turns += 1;
      [x, z] = this.corners[this.next]!;
    }
    const dx = x - context.position.x;
    const dz = z - context.position.z;
    const length = Math.hypot(dx, dz) || 1;
    intent.moveX = dx / length;
    intent.moveZ = dz / length;
  }
}

function stubAvatar(): NpcAvatar {
  const part = (): Object3D => new Object3D();
  return {
    rig: { root: part(), body: part(), head: part(), leftArm: part(), rightArm: part(), leftLeg: part(), rightLeg: part() },
    headBaseY: 1,
    height: 1.3,
    setExpression: () => {},
  };
}

/** A square of side 2R with its first corner at (x, z). */
function squareFrom(x: number, z: number): (readonly [number, number])[] {
  return [
    [x, z],
    [x + 2 * R, z],
    [x + 2 * R, z + 2 * R],
    [x, z + 2 * R],
  ];
}

/** Put down on the floor nearest (x, z), asked from the ground *there* — not from somewhere else's height. */
function walker(driver: CircuitDriver, x: number, z: number): NpcCharacter {
  const character = new NpcCharacter(stubAvatar(), driver, world.physics, x, z, 0, 'walker');
  character.settle(park.sample(x, z, 50));
  return character;
}

interface Lap {
  /** The square walked, laid from where she was put down: she starts on its first corner. */
  readonly corners: readonly (readonly [number, number])[];
  readonly start: Vector3;
  /** Where she was after each frame, the corners she had turned by then, and her speed over the ground. */
  readonly at: readonly Vector3[];
  readonly turnsAt: readonly number[];
  readonly speeds: readonly number[];
  readonly turns: number;
  readonly walked: number;
  /** Her longest single frame's walk — measured, not copied from her speed. */
  readonly stride: number;
}

/**
 * The every-frame walker's 20 s round the square centred on (x, z), frame by
 * frame — or `null` at the first move the controller had to sweep, because
 * then something was in her way and the square is not open ground.
 */
function everyFrameLap(x: number, z: number): Lap | null {
  // The park's crowd out of the circuit's way: a passer-by stepping in would be
  // a difference between the runs that is not the throttle's. One world step,
  // so that the questions she is put down with see them gone.
  for (const kid of npcs.all) {
    if (Math.hypot(kid.position.x - x, kid.position.z - z) < R * 3) kid.body.setEnabled(false);
  }
  world.physics.step(DT);
  const driver = new CircuitDriver();
  const character = walker(driver, x - R, z - R);
  driver.corners = squareFrom(character.position.x, character.position.z);
  const start = character.position.clone();
  const sweptBefore = CrowdBody.counts.swept;
  const last = start.clone();
  const at: Vector3[] = [];
  const turnsAt: number[] = [];
  const speeds: number[] = [];
  let walked = 0;
  let stride = 0;
  for (let i = 0; i < steps; i += 1) {
    realUpdate.call(character, DT, i * DT, zero, false);
    world.physics.step(DT);
    if (CrowdBody.counts.swept !== sweptBefore) {
      character.dispose();
      return null;
    }
    at.push(character.position.clone());
    turnsAt.push(driver.turns);
    speeds.push(Math.hypot(character.velocity.x, character.velocity.z));
    const stepped = Math.hypot(character.position.x - last.x, character.position.z - last.z);
    walked += stepped;
    if (stepped > stride) stride = stepped;
    last.copy(character.position);
  }
  character.dispose();
  return { corners: driver.corners, start, at, turnsAt, speeds, turns: driver.turns, walked, stride };
}

/** Metres between the rings of squares tried out from the planet's top. */
const RING_STEP = 2;
/**
 * How far out the search goes, metres. At 30 m (34 m to a square's far
 * corner) up leans 8.9° and `leanCost` is about a stride a corner — as much as
 * the throttle's own allowance, so past it the bound would be measuring the
 * slope rather than the throttle. Every shipped park had open ground within
 * 8 m of the top on 14 Dec 2026.
 */
const SEARCH_OUT_TO = 30;

/**
 * **Where the circuit is walked: open, level ground, found rather than assumed.**
 *
 * The two premises {@link driftAllowedAfter} rests on, measured:
 *
 * - **Level.** Its arithmetic is exact only where up is straight up, so the
 *   search starts at the planet's top (0, 0) and works outwards ring by ring,
 *   and whatever up still leans on the square it finds is paid for in the
 *   bound, by `leanCost`, from the lean measured at its corners.
 * - **Open.** Nothing in the way of either walker: two 20 s laps, one each,
 *   in which the controller never once has to sweep a move
 *   (`CrowdBody.counts.swept`) — no wall, kerb, lamp post or child met, no hop,
 *   no fall, no crease in the ground's mesh that refuses a step. Meeting
 *   anything is not the throttle's arithmetic: two walkers striking a lamp
 *   post in steps of different lengths come off it differently. It has to be
 *   both laps, because their steps land in different places: on seed 14 the
 *   square nearest the top is clear for every one of the every-frame
 *   walker's 4.25 cm steps, but one of the throttled walker's 8.5 cm steps
 *   ends on a crease of plain `ground` the quick step refuses, and the swept
 *   move that takes over carries her 7.2 cm of the 8.5 (14 Dec 2026).
 *
 * And she starts *on* the square: it is laid from wherever she was put down
 * at its first corner, asked from that corner's own ground. Until 14 Dec she
 * was put down from the spawn's height instead; on seed 5 that corner is
 * 0.76 m above the spawn — the ground leans 13.5° with the planet 51.6 m out —
 * beyond a step, so she was stood 0.86 m off her circuit, and her first "leg"
 * ran diagonally into a lamp post (17 swept moves) and into a 97° first
 * corner, turned a frame early: 9.25 cm apart against 8.5 cm allowed.
 *
 * Chosen by these premises alone, never by the drift: the first square that
 * satisfies them is the one measured, whatever it then measures.
 */
function findOpenLevelSquare(): {
  readonly lap: Lap;
  readonly banked: ThrottledLap;
  readonly centre: readonly [number, number];
  readonly notOpen: number;
} | null {
  let notOpen = 0;
  for (let ring = 0; ring * RING_STEP <= SEARCH_OUT_TO; ring += 1) {
    const count = ring === 0 ? 1 : 8 * ring;
    for (let k = 0; k < count; k += 1) {
      const angle = (k / count) * Math.PI * 2;
      const x = Math.cos(angle) * ring * RING_STEP;
      const z = Math.sin(angle) * ring * RING_STEP;
      if (squareFrom(x - R, z - R).some(([cx, cz]) => spaceAt(cx, cz) !== SPACE_GARDEN)) continue;
      const lap = everyFrameLap(x, z);
      const banked = lap && throttledLap(x, z, lap);
      if (lap && banked) return { lap, banked, centre: [x, z], notOpen };
      notOpen += 1;
    }
  }
  return null;
}

/** Radians a step the controller's read-back can turn her velocity on the square ({@link driftAllowedAfter}): ½·sin λ·tan λ at its most-leaning corner. */
function leanTurnPerStep(corners: readonly (readonly [number, number])[]): { readonly perStep: number; readonly degrees: number } {
  let perStep = 0;
  let degrees = 0;
  const up = new Vector3();
  for (const [x, z] of corners) {
    upFor(x, park.sample(x, z, 50), z, up);
    const sin = Math.hypot(up.x, up.z);
    perStep = Math.max(perStep, (sin * (sin / up.y)) / 2);
    degrees = Math.max(degrees, (Math.asin(Math.min(1, sin)) * 180) / Math.PI);
  }
  return { perStep, degrees };
}

/** Her longest turn, in steps: the longest run of frames below her full walking speed (a turn, or the start from rest). */
function longestTurn(speeds: readonly number[]): number {
  const full = Math.max(...speeds);
  let longest = 0;
  let run = 0;
  for (const speed of speeds) {
    run = speed < full * (1 - 1e-9) ? run + 1 : 0;
    if (run > longest) longest = run;
  }
  return longest;
}

interface ThrottledLap {
  /** Drift on each frame she owes no time, with the corners the every-frame walker had turned by then. */
  readonly drifts: readonly { readonly second: number; readonly turns: number; readonly drift: number }[];
  readonly worstDrift: number;
  readonly finalDrift: number;
}

/**
 * The throttled walker's 20 s round the same square, on the throttle's own
 * schedule, compared with the every-frame lap frame by frame — or `null` at
 * the first move the controller had to sweep.
 */
function throttledLap(x: number, z: number, lap: Lap): ThrottledLap | null {
  // One world step, so the questions she is put down with no longer see the every-frame walker.
  world.physics.step(DT);
  const driver = new CircuitDriver();
  const banked = walker(driver, x - R, z - R);
  driver.corners = lap.corners;
  if (banked.position.x !== lap.start.x || banked.position.z !== lap.start.z) {
    failures.push(
      `the throttled walker was put down at (${banked.position.x.toFixed(3)}, ${banked.position.z.toFixed(3)}) and the every-frame one at ` +
        `(${lap.start.x.toFixed(3)}, ${lap.start.z.toFixed(3)}) — the world changed between their laps, and the drift would measure that`,
    );
  }
  const sweptBefore = CrowdBody.counts.swept;
  const lod = new NpcSimLod();
  let worstDrift = 0;
  const drifts: { readonly second: number; readonly turns: number; readonly drift: number }[] = [];
  for (let i = 0; i < steps; i += 1) {
    const elapsed = i * DT;
    lod.beginFrame();
    const plan = lod.plan(0, DT, false, false);
    if (plan !== 0) {
      realUpdate.call(banked, mutation === 'drop-banked' ? DT : lod.stepDt, elapsed, zero, false, 0, false, (plan & SIM_POSE) !== 0);
    }
    world.physics.step(DT);
    if (CrowdBody.counts.swept !== sweptBefore) {
      banked.dispose();
      return null;
    }
    // Compared on the frames she has no time owing.
    if (plan !== 0) {
      const then = lap.at[i]!;
      const drift = Math.hypot(then.x - banked.position.x, then.z - banked.position.z);
      if (drift > worstDrift) worstDrift = drift;
      drifts.push({ second: elapsed, turns: lap.turnsAt[i]!, drift });
    }
  }
  const end = lap.at[lap.at.length - 1]!;
  const finalDrift = Math.hypot(end.x - banked.position.x, end.z - banked.position.z);
  banked.dispose();
  return { drifts, worstDrift, finalDrift };
}

interface BankedTime {
  readonly lap: Lap;
  readonly centre: readonly [number, number];
  readonly notOpen: number;
  readonly lean: { readonly perStep: number; readonly degrees: number };
  readonly turnSteps: number;
  readonly leanCost: number;
  readonly finalDrift: number;
  readonly worstDrift: number;
}

function measureBankedTime(): BankedTime | null {
  const found = findOpenLevelSquare();
  if (!found) {
    failures.push(
      `no open square within ${SEARCH_OUT_TO} m of the planet's top: every one tried had something in one walker's way or the other's, so banked time was not measured`,
    );
    return null;
  }
  const { lap, banked, centre, notOpen } = found;
  const { drifts, worstDrift, finalDrift } = banked;
  const lean = leanTurnPerStep(lap.corners);
  const turnSteps = longestTurn(lap.speeds);
  const leanCost = (lap.stride * turnSteps * turnSteps * lean.perStep) / 2;

  if (lap.walked < SECONDS * 2) {
    failures.push(`the every-frame walker covered only ${lap.walked.toFixed(2)} m in ${SECONDS} s — the circuit is blocked and the drift measured nothing`);
  }
  if (lap.turns < 4) {
    failures.push(`the every-frame walker turned only ${lap.turns} corners in ${SECONDS} s — fewer than one lap, so late decisions were barely measured`);
  }
  if (drifts.length === 0 || !(lap.stride > 0)) {
    failures.push(`the banked walker was compared on ${drifts.length} frames with a ${lap.stride} m stride — the drift measured nothing`);
  }
  const over = drifts.find((d) => !(d.drift <= driftAllowedAfter(d.turns, lap.stride, leanCost)));
  if (over) {
    failures.push(
      `at ${over.second.toFixed(2)} s, ${over.turns} corners in, the throttled walker is ${(over.drift * 100).toFixed(1)} cm from the every-frame one; ` +
        `allowed ${(driftAllowedAfter(over.turns, lap.stride, leanCost) * 100).toFixed(1)} cm (one ${(lap.stride * 100).toFixed(2)} cm stride a corner, plus one, ` +
        `plus ${(leanCost * 100).toFixed(2)} cm a corner for up leaning ${lean.degrees.toFixed(1)}°). ` +
        `After ${SECONDS} s and ${lap.walked.toFixed(1)} m it is ${(finalDrift * 100).toFixed(1)} cm off, ${(worstDrift * 100).toFixed(1)} cm at worst`,
    );
  }
  return { lap, centre, notOpen, lean, turnSteps, leanCost, finalDrift, worstDrift };
}
const bankedTime = measureBankedTime();

// ------------------------------------------------------------------ report
const bankedLine = ((): string => {
  if (!bankedTime) return '  banked time: NOT MEASURED — no open square was found to walk it on\n';
  const { lap, centre, notOpen, lean, turnSteps, leanCost, finalDrift, worstDrift } = bankedTime;
  return (
    `  banked time: ${lap.walked.toFixed(1)} m and ${lap.turns} corners walked in ${SECONDS} s on the open square nearest the planet's top ` +
    `(centre (${centre[0].toFixed(1)}, ${centre[1].toFixed(1)}), ${Math.hypot(centre[0], centre[1]).toFixed(1)} m out; ${notOpen} nearer had something in one walker's way or the other's); ` +
    `throttled walker ${(finalDrift * 100).toFixed(1)} cm off at the end, ${(worstDrift * 100).toFixed(1)} cm at worst, ` +
    `${(driftAllowedAfter(lap.turns, lap.stride, leanCost) * 100).toFixed(1)} cm allowed by then ` +
    `(${(lap.stride * 100).toFixed(2)} cm stride; up leans at most ${lean.degrees.toFixed(2)}° there, ${(leanCost * 100).toFixed(3)} cm a corner for it over ${turnSteps}-step turns)\n`
  );
})();
process.stderr.write(
  `check:npc-sim-lod — player at the park spawn (${at.x.toFixed(1)}, ${at.z.toFixed(1)}), ${npcs.all.length} characters, ${FRAMES} frames each way, per frame:\n` +
    `  throttle off: ${per(before.updates)} updates, ${per(before.posed)} poses, ${per(before.commits)} kid commits\n` +
    `  throttle on:  ${per(after.updates)} updates, ${per(after.posed)} poses, ${per(after.commits)} kid commits ` +
    `(${per(after.everyFrame)} every-frame children, ${per(throttled)} throttled; peak ${after.peak} throttled poses in one frame)\n` +
    `  on screen: ${onScreenChecks} child-frames checked, ${onScreenThrottled} not stepped\n` +
    bankedLine +
    `  not covered: the wander driver's own decisions (they draw dice per step, so two runs diverge by design), interiors, ride or debug cameras, ` +
    `and banked time on ground where up leans much — a throttled child turns her corners faster there (see driftAllowedAfter), and it is measured near the planet's top only.\n`,
);

if (failures.length > 0) {
  console.error(`check:npc-sim-lod FAILED${mutation ? ` (--mutate=${mutation})` : ''}:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('check:npc-sim-lod passed');
process.exit(0);
