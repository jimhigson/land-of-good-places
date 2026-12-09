/**
 * **Can a long frame carry her through a wall?**
 *
 * ```
 * pnpm run check:wall-tunnelling
 * ```
 *
 * The P1 this exists for: at `MAX_FRAME_DELTA` (1/12 s — the clamp a phone
 * that hitches for a moment actually gets) a full sprint covers
 * `PLAYER_LONGEST_STEP`, 0.93 m, in one frame: wider than a garden wall's
 * whole footprint. The old engine moved her as a point and pushed her out of
 * the nearest face, so a step that landed past a wall's middle came out of the
 * far one. Since #891 she is a body (`CharacterBody`): every move is her
 * capsule cast along the way she is going, and a wall in the way stops the
 * cast. This measures whether it ever does not.
 *
 * It drives the **real** `Player` (`scripts/realPlayer.mts`), on her body,
 * at solids in the physics world stood on the planet (`lib/plantedBox.mts`).
 *
 * ### What is swept
 *
 * - **Frame rate**: 12 (the clamp, a sprint's `PLAYER_LONGEST_STEP`), 15, 30
 *   and 60 fps; walking and sprinting.
 * - **Phase**: the first frame cut short by eight fractions, so the long
 *   frames land at every distance from the wall. A tunnel is a coincidence
 *   between where a frame boundary falls and where the wall is.
 * - **Shape**: a long wall at 0°, 40°, 75° and 85° (a glancing scrape) for
 *   half-thicknesses 0.15 to 0.6 m (the park's thinnest post is 0.18, its
 *   garden walls 0.22 and 0.34); a fence of 1.5 m pieces each stood on its
 *   own up, joined where she arrives; a right-angled corner charged from the
 *   diagonal; and a round post walked at head-on — the owl's kind of solid
 *   (#718), once skipped outright by the old mover.
 * - **Height**: 2.0 m, which nothing she does gets her over, walked at; and
 *   0.7 m, over her step, walked at and **jumped**, so a crossing in the air
 *   is part of the sweep.
 *
 * ### What is asserted
 *
 * 1. **Nothing tunnels**: no run gets her past a wall's far face except over
 *    its top (see {@link Verdict}).
 * 2. **A jump at a 0.7 m wall square on gets her over it** on some run at
 *    every frame rate and gait — the crossing the tunnel clause must not
 *    mistake for one, actually happening.
 * 3. **No fling**: no frame carries her further along the ground than a
 *    sprint's frame and the old engine's push-out cap (0.25 m at the clamp).
 *    On 8 Dec 2026 the worst was 0.103 m — a step up onto a 0.7 m corner,
 *    which her step should not take at all (`check:hop-clearance`).
 * 4. **Never inside**: her capsule is never more than 5 cm into a solid on
 *    any frame (the controller keeps a 1 cm skin; worst 0.0099 m).
 * 5. **The instrument**: a ghost — her capsule carried frame by frame along
 *    the same paths with nothing stopping it — must read *tunnelled* on every
 *    run that gets across. If the verdict cannot see a ghost go through,
 *    its zero for her means nothing.
 *
 * Walking her onto a 0.7 m wall with no jump is not a tunnel and is not
 * asserted here: `check:hop-clearance` owns her step, and on 8 Dec 2026 it was
 * red on exactly that (her body walks onto walls to about 0.8 m).
 *
 * ### Gone with the old engine
 *
 * The with/without-sub-stepping control and "ordinary walking is identical to
 * the last bit with and without sub-stepping": both were about
 * the sub-steps of the resolver that moved her before her body did.
 *
 * ### Proved red (8 Dec 2026)
 *
 * Mutation: in `CharacterBody.sweep`, her move along the ground taken as
 * asked instead of as the cast allows (the cast's rise kept) — her capsule no
 * longer swept against what is in her way, and `CharacterBody`'s push-out
 * left to get her out of whatever she lands in:
 *
 * ```
 * _moved.set(m.x, m.y, m.z);
 * { const u = this.up; const a = this.ask.dot(u); const b = _moved.dot(u); _moved.copy(this.ask).addScaledVector(u, b - a); }
 * ```
 *
 * Exit 1: **139 of 4096** walked runs TUNNELLED ("wall half=0.15 top=2
 * angle=0 at 12 fps, sprint, phase 0 (never over its top)" first), and a
 * frame flung her **0.906 m** past a sprint's frame (fence half=0.22 top=2
 * at 12 fps). The push-out hides her from the "inside" measure — deepest
 * 0.0173 m — which is why "never over its top" is part of the verdict: the
 * first version of this file, without it, read 0 tunnels on the same
 * mutation. Geometry: this file's own — walls planted on the planet at the
 * middle, `WALL_REACH` 24 m, fence pieces 1.5 m, corner arms 12 m, posts
 * Rapier cylinders. Unmutated: 0 tunnels, fling 0.1033 m, deepest 0.0099 m.
 */
import { Quaternion, Vector3 } from 'three';
import { Physics } from '../src/physics/Physics.ts';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';
import { JUMP_SPEED, GRAVITY, MAX_FRAME_DELTA, PLAYER_LONGEST_STEP, PLAYER_MAX_SPEED, PLAYER_RADIUS, PLAYER_SPRINT_MULTIPLIER } from '../src/core/constants.ts';
import type { Collider } from '../src/physics/Physics.ts';
import { terrainHeight, upAt } from '../src/world/terrain.ts';
import { RealPlayer, layTerrainGround } from './realPlayer.mts';
import { PLANT_SINK, inBoxFrame, plantBox } from './lib/plantedBox.mts';

const note = (line: string): void => process.stderr.write(`${line}\n`);

const DELTAS = [MAX_FRAME_DELTA, 1 / 15, 1 / 30, 1 / 60];
const PHASES = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875];
const ANGLES = [0, 40, 75, 85];
const HALF_THICKNESSES = [0.15, 0.22, 0.34, 0.6];
const TALL = 2.0;
const LOW = 0.7;
/** Seconds a run lasts: there and a second or more pushed against the wall. */
const RUN_SECONDS = 2.5;
/** How far out she starts, along her path, at the least: room to reach a sprint. */
const RUN_UP = 6;
/** How far either side of the middle the long wall and the fence go, metres. */
const WALL_REACH = 24;
const FENCE_PIECE = 1.5;
const CORNER_ARM = 12;
/**
 * The fastest a push out of a wall may carry her, metres a second: a body put
 * inside something is shoved out at no more than a brisk walk, not flung.
 */
const DEPENETRATION_SPEED = 3;
/**
 * The most a frame may carry her past a sprint's frame along the ground,
 * metres: {@link DEPENETRATION_SPEED} over the clamped frame. Printed, never
 * asserted. A body pushed out of something it was put inside would be flung
 * far past it.
 */
const FLING = DEPENETRATION_SPEED * MAX_FRAME_DELTA;

const SPRINT = PLAYER_MAX_SPEED * PLAYER_SPRINT_MULTIPLIER;

/** A solid as built: its collider (centred as `plantBox` centres one) and the shape of its top. */
interface Solid {
  readonly collider: Collider;
  readonly halfX: number;
  readonly halfZ: number;
  /** Its top over the ground, metres. */
  readonly height: number;
  /** A round post: `halfX` is its radius. */
  readonly round: boolean;
}

interface Case {
  readonly name: string;
  readonly height: number;
  /** Builds the solid into a fresh world (the ground already laid). */
  readonly build: (physics: Physics) => Solid[];
  readonly start: { x: number; z: number };
  readonly dir: { x: number; z: number };
  /** Past the far face. */
  readonly through: (feet: Vector3) => boolean;
  /** How far she has got towards the far side, metres (any datum): a run that stops getting further is held. */
  readonly depth: (feet: Vector3) => number;
  /** Still the solid between her and the far side; false once she has gone round its end. */
  readonly stillFenced: (feet: Vector3) => boolean;
  /** Jump pressed this far from the wall's middle, along her path, if this case jumps. */
  readonly jumpAt: number | null;
}

/** Where she starts on a path at `angle` that reaches the wall's plane at the middle, `face` from it. */
function startFor(angleDeg: number, face: number): { x: number; z: number; dirX: number; dirZ: number } {
  const a = (angleDeg * Math.PI) / 180;
  const dirX = Math.sin(a);
  const dirZ = Math.cos(a);
  const back = Math.max(RUN_UP, (face + 0.5) / dirZ);
  return { x: -dirX * back, z: -dirZ * back, dirX, dirZ };
}

/** The ideal take-off distance for a jump over a wall's middle, square on. */
function idealJump(sprint: boolean): number {
  return PLAYER_MAX_SPEED * (sprint ? PLAYER_SPRINT_MULTIPLIER : 1) * (JUMP_SPEED / GRAVITY);
}

function straight(half: number, height: number, angle: number, jumpAt: number | null): Case {
  const face = half + PLAYER_RADIUS;
  const s = startFor(angle, face);
  let wall: Collider | null = null;
  return {
    name: `wall half=${half} top=${height} angle=${angle}${jumpAt !== null ? ` jump@${jumpAt.toFixed(2)}` : ''}`,
    height,
    build: (c) => {
      wall = plantBox(c, 0, 0, { halfX: WALL_REACH, halfZ: half, height }, 'wall');
      return [{ collider: wall, halfX: WALL_REACH, halfZ: half, height, round: false }];
    },
    start: s,
    dir: { x: s.dirX, z: s.dirZ },
    through: (f) => inBoxFrame(wall!, f.x, f.y, f.z).z > face + 0.05,
    depth: (f) => inBoxFrame(wall!, f.x, f.y, f.z).z,
    stillFenced: (f) => Math.abs(inBoxFrame(wall!, f.x, f.y, f.z).x) < WALL_REACH - 4,
    jumpAt,
  };
}

function fence(half: number, height: number, angle: number): Case {
  const face = half + PLAYER_RADIUS;
  const s = startFor(angle, face);
  return {
    name: `fence half=${half} top=${height} angle=${angle}`,
    height,
    build: (c) => {
      // A join at x = 0, exactly where a square-on approach arrives; each
      // piece stood on its own up, as a fence round the park is.
      const pieces: Solid[] = [];
      for (let x = -WALL_REACH; x < WALL_REACH; x += FENCE_PIECE) {
        const box = { halfX: FENCE_PIECE / 2, halfZ: half, height };
        pieces.push({ collider: plantBox(c, x + FENCE_PIECE / 2, 0, box, 'fence'), ...box, round: false });
      }
      return pieces;
    },
    start: s,
    dir: { x: s.dirX, z: s.dirZ },
    through: (f) => f.z > face + 0.05,
    depth: (f) => f.z,
    stillFenced: (f) => Math.abs(f.x) < WALL_REACH - 4,
    jumpAt: null,
  };
}

function corner(half: number, height: number): Case {
  const face = half + PLAYER_RADIUS;
  return {
    name: `corner half=${half} top=${height}`,
    height,
    build: (c) => {
      const a = { halfX: CORNER_ARM / 2 + half, halfZ: half, height };
      const b = { halfX: half, halfZ: CORNER_ARM / 2 + half, height };
      return [
        { collider: plantBox(c, -CORNER_ARM / 2, 0, a, 'corner'), ...a, round: false },
        { collider: plantBox(c, 0, -CORNER_ARM / 2, b, 'corner'), ...b, round: false },
      ];
    },
    start: { x: -RUN_UP * Math.SQRT1_2, z: -RUN_UP * Math.SQRT1_2 },
    dir: { x: Math.SQRT1_2, z: Math.SQRT1_2 },
    through: (f) => f.z > face + 0.05 || f.x > face + 0.05,
    depth: (f) => Math.max(f.x, f.z),
    stillFenced: (f) => f.x > -CORNER_ARM + 2 && f.z > -CORNER_ARM + 2,
    jumpAt: null,
  };
}

// flat-ok: Rapier's cylinder stands along its own local +Y, turned onto the planet's up.
const LOCAL_UP = new Vector3(0, 1, 0);

function post(radius: number, height: number): Case {
  const face = radius + PLAYER_RADIUS;
  return {
    name: `round post r=${radius} top=${height}`,
    height,
    build: (c) => {
      const ground = new Vector3(0, terrainHeight(0, 0), 0);
      const up = upAt(ground.x, ground.y, ground.z);
      const turn = new Quaternion().setFromUnitVectors(LOCAL_UP, up);
      const centre = ground.clone().addScaledVector(up, (height - PLANT_SINK) / 2);
      const collider = c.physics.addStatic(
        c.physics.R.ColliderDesc.cylinder((height + PLANT_SINK) / 2, radius)
          .setTranslation(centre.x, centre.y, centre.z)
          .setRotation({ x: turn.x, y: turn.y, z: turn.z, w: turn.w }),
        'post',
      );
      c.physics.stepWorld();
      return [{ collider, halfX: radius, halfZ: radius, height, round: true }];
    },
    start: { x: 0, z: -RUN_UP },
    dir: { x: 0, z: 1 },
    through: (f) => f.z > face + 0.05,
    depth: (f) => f.z,
    // Slid off round its edge: walked round it, not through it.
    stillFenced: (f) => Math.abs(f.x) < face,
    jumpAt: null,
  };
}

/**
 * What one run came to. **Over** is past the far face having been, on every
 * frame she ended over its top (her middle within her radius of it), clear
 * above it — her rounded bottom on an edge counts. **Tunnelled** is past it
 * any other way: under the top while over it (inside it), more than
 * {@link INSIDE} into it as Rapier measures (`contactCollider`), or **never
 * over it at all** — from touching the near face to clear of the far one is
 * twice her radius and the wall, at least 1.54 m, and no frame carries her a
 * sprint's 0.93 m and the fling allowance, so a run with no frame over the
 * top was put across by something (a push out of the far face: exactly the
 * old engine's tunnel, and what the red run below did).
 */
type Verdict = 'held' | 'over' | 'tunnelled' | 'left';

/** How far into a solid her capsule may be before she is inside it, metres. The controller keeps a 1 cm skin. */
const INSIDE = 0.05;
/** Held: no further towards the far side for this long, on the ground. */
const HELD_FOR = 0.6;

interface Summary {
  runs: number;
  counts: Record<Verdict, number>;
  examples: string[];
  /** The most a frame carried her along the ground past a sprint's frame, metres. */
  fling: number;
  flingAt: string;
  /** The deepest her capsule went into a solid on any frame, metres. */
  deepest: number;
  deepestAt: string;
}

function newSummary(): Summary {
  return { runs: 0, counts: { held: 0, over: 0, tunnelled: 0, left: 0 }, examples: [], fling: -Infinity, flingAt: '', deepest: 0, deepestAt: '' };
}

/** How far `collider` is into any of `solids`, metres (0 if it is not). */
function into(solids: readonly Solid[], collider: Collider): number {
  let deepest = 0;
  for (const solid of solids) {
    const contact = solid.collider.contactCollider(collider, 0);
    if (contact && -contact.distance > deepest) deepest = -contact.distance;
  }
  return deepest;
}

/** How far under the top her feet may be and still be over it, metres: the skin and float. */
const OVER_TOLERANCE = 0.03;

/**
 * Where her capsule stands against the solids' tops, with her feet at `feet`:
 * `null` if she is over none of them (her middle a radius or more from every
 * top); otherwise whether she is clear above every one she is over — her
 * rounded bottom resting on an edge counts, her capsule inside does not.
 */
function overTops(solids: readonly Solid[], feet: Vector3): { clear: boolean } | null {
  let over = false;
  let clear = true;
  for (const s of solids) {
    const local = inBoxFrame(s.collider, feet.x, feet.y, feet.z);
    const d = s.round
      ? Math.max(0, Math.hypot(local.x, local.z) - s.halfX)
      : Math.hypot(Math.max(0, Math.abs(local.x) - s.halfX), Math.max(0, Math.abs(local.z) - s.halfZ));
    if (d >= PLAYER_RADIUS - 0.02) continue;
    over = true;
    const top = (s.height + PLANT_SINK) / 2;
    const need = top - (PLAYER_RADIUS - Math.sqrt(PLAYER_RADIUS * PLAYER_RADIUS - d * d)) - OVER_TOLERANCE;
    if (local.y < need) clear = false;
  }
  return over ? { clear } : null;
}

const _step = new Vector3();
const _up = new Vector3();

/** Every run at one case: one world, one child, teleported for each. */
function sweepCase(testCase: Case, summary: Summary, over: Map<string, number>): void {
  const physics = new Physics();
  const reach = WALL_REACH + 2;
  layTerrainGround(physics, -reach, reach, -reach, reach, 0.5);
  const solids = testCase.build(physics);
  const her = new RealPlayer(physics, testCase.start.x, testCase.start.z);
  const body = her.insides.body;
  const facing = Math.atan2(testCase.dir.x, testCase.dir.z);
  const last = new Vector3();
  for (const dt of DELTAS) {
    for (const sprint of [false, true]) {
      for (const phase of PHASES) {
        const { x, z } = testCase.start;
        her.teleportTo(x, terrainHeight(x, z), z, facing);
        for (let f = 0; f < 3; f += 1) her.step(dt, 0, 0, false);
        const what = `${testCase.name} at ${Math.round(1 / dt)} fps, ${sprint ? 'sprint' : 'walk'}, phase ${phase}`;
        let inside = 0;
        // Frames ended over a top, and whether every one was clear above it.
        let overFrames = 0;
        let clearOver = true;
        let verdict: Verdict = 'held';
        let pressed = false;
        let time = 0;
        let first = true;
        let furthest = -Infinity;
        let since = 0;
        last.copy(body.feet);
        while (time < RUN_SECONDS) {
          const frame = first ? dt * (1 - phase) || dt : dt;
          first = false;
          time += frame;
          const feet = body.feet;
          // Along her path from the wall's middle: jump when she is `jumpAt` short of it.
          const along = feet.x * testCase.dir.x + feet.z * testCase.dir.z;
          const jump = testCase.jumpAt !== null && !pressed && along >= -testCase.jumpAt;
          if (jump) pressed = true;
          her.step(frame, testCase.dir.x, testCase.dir.z, sprint, jump);
          // Along the ground this frame, past what a sprint covers in it.
          upAt(feet.x, feet.y, feet.z, _up);
          _step.subVectors(feet, last);
          const ground = Math.sqrt(Math.max(0, _step.lengthSq() - _step.dot(_up) ** 2)) - SPRINT * frame;
          if (ground > summary.fling) {
            summary.fling = ground;
            summary.flingAt = what;
          }
          last.copy(feet);
          const depth = into(solids, body.collider);
          inside = Math.max(inside, depth);
          if (depth > summary.deepest) {
            summary.deepest = depth;
            summary.deepestAt = `${what}, ${time.toFixed(3)} s in`;
          }
          const tops = overTops(solids, feet);
          if (tops) {
            overFrames += 1;
            if (!tops.clear) clearOver = false;
          }
          if (testCase.through(feet)) {
            // Across having been inside, or having never been over the top
            // at all (from one side to the other is further than any frame
            // carries her: something put her there).
            verdict = inside > INSIDE || overFrames === 0 || !clearOver ? 'tunnelled' : 'over';
            break;
          }
          if (!testCase.stillFenced(feet)) {
            verdict = 'left';
            break;
          }
          const d = testCase.depth(feet);
          if (d > furthest + 1e-3) {
            furthest = d;
            since = 0;
          } else if (body.grounded && (since += frame) > HELD_FOR) {
            break;
          }
        }
        summary.runs += 1;
        summary.counts[verdict] += 1;
        if (verdict === 'over') {
          const key = `${Math.round(1 / dt)} ${sprint}`;
          over.set(key, (over.get(key) ?? 0) + 1);
        }
        if (verdict === 'tunnelled' && summary.examples.length < 6) {
          summary.examples.push(`${what} (${overFrames === 0 ? 'never over its top' : !clearOver ? 'under its top while over it' : `${inside.toFixed(3)} m inside`})`);
        }
      }
    }
  }
}

/**
 * **The ghost**: her capsule carried along the same paths at her full speed
 * with nothing stopping it, frame by frame, scored by the same verdict. Every
 * run that gets to the far side must read tunnelled, or the verdict cannot
 * see one and its zero for her means nothing.
 */
function ghost(testCase: Case): { runs: number; tunnelled: number; other: string | null } {
  const physics = new Physics();
  const solids = testCase.build(physics);
  let runs = 0;
  let tunnelled = 0;
  let other: string | null = null;
  for (const dt of DELTAS) {
    for (const sprint of [false, true]) {
      for (const phase of PHASES) {
        const speed = PLAYER_MAX_SPEED * (sprint ? PLAYER_SPRINT_MULTIPLIER : 1);
        let px = testCase.start.x;
        let pz = testCase.start.z;
        let time = 0;
        let first = true;
        let overFrames = 0;
        let clearOver = true;
        let verdict: Verdict = 'held';
        // Long enough for the glancing paths to get across.
        while (time < 10) {
          const frame = first ? dt * (1 - phase) || dt : dt;
          first = false;
          time += frame;
          px += testCase.dir.x * speed * frame;
          pz += testCase.dir.z * speed * frame;
          const feet = new Vector3(px, terrainHeight(px, pz), pz);
          const tops = overTops(solids, feet);
          if (tops) {
            overFrames += 1;
            if (!tops.clear) clearOver = false;
          }
          if (testCase.through(feet)) {
            verdict = overFrames === 0 || !clearOver ? 'tunnelled' : 'over';
            break;
          }
          if (!testCase.stillFenced(feet)) {
            verdict = 'left';
            break;
          }
        }
        if (verdict === 'left' || verdict === 'held') continue;
        runs += 1;
        if (verdict === 'tunnelled') tunnelled += 1;
        else other ??= `${testCase.name} at ${Math.round(1 / dt)} fps ${sprint ? 'sprint' : 'walk'} phase ${phase}: the ghost read '${verdict}'`;
      }
    }
  }
  return { runs, tunnelled, other };
}

const cases: Case[] = [];
for (const height of [TALL, LOW]) {
  for (const half of HALF_THICKNESSES) for (const angle of ANGLES) cases.push(straight(half, height, angle, null));
  for (const half of [0.18, 0.22, 0.34]) {
    for (const angle of [0, 40, 75]) cases.push(fence(half, height, angle));
    cases.push(corner(half, height));
  }
  for (const radius of [0.15, 0.22, 0.34, 0.6]) cases.push(post(radius, height));
}
// Jumped: a crossing in the air, which the tunnel clause must not call one.
const jumped: Case[] = [];
for (const half of HALF_THICKNESSES) {
  for (const sprintIdeal of [idealJump(false), idealJump(true)]) {
    for (const offset of [-0.3, 0, 0.3]) jumped.push(straight(half, LOW, 0, sprintIdeal + offset));
  }
}

const started = performance.now();
console.log('\ncheck:wall-tunnelling — can a long frame carry her through a wall? (on her body since #891)\n');
console.log(
  `  a sprint at MAX_FRAME_DELTA covers PLAYER_LONGEST_STEP = ${PLAYER_LONGEST_STEP.toFixed(3)} m in one frame; ` +
    `${DELTAS.map((d) => Math.round(1 / d)).join('/')} fps x walk/sprint x ${PHASES.length} phases\n`,
);

const failures: string[] = [];
const walked = newSummary();
const flownWalked = new Map<string, number>();
for (const c of cases) sweepCase(c, walked, flownWalked);
const flown = newSummary();
const flownJumped = new Map<string, number>();
for (const c of jumped) sweepCase(c, flown, flownJumped);

function print(label: string, s: Summary): void {
  console.log(
    `  ${label}\n` +
      `    runs                  ${s.runs}\n` +
      `    TUNNELLED THROUGH     ${s.counts.tunnelled}\n` +
      `    over the top          ${s.counts.over}\n` +
      `    held by the wall      ${s.counts.held}\n` +
      `    went round the end    ${s.counts.left}  (not scored)`,
  );
  for (const e of s.examples) console.log(`      e.g. ${e}`);
  if (s.counts.tunnelled > 0) failures.push(`${label}: ${s.counts.tunnelled} of ${s.runs} runs TUNNELLED — e.g. ${s.examples.join('; ')}`);
}
print(`WALKED at walls of ${TALL} m and ${LOW} m (${cases.length} shapes)`, walked);
note(`    (not asserted) runs that got onto and over a ${LOW} m wall without a jump: ${walked.counts.over} — her step, check:hop-clearance's question`);
print(`JUMPED at ${LOW} m walls square on (${jumped.length} shapes: 3 take-off points either side of ideal, walk and sprint)`, flown);
for (const dt of DELTAS) {
  for (const sprint of [false, true]) {
    const n = flownJumped.get(`${Math.round(1 / dt)} ${sprint}`) ?? 0;
    if (n === 0) failures.push(`at ${Math.round(1 / dt)} fps ${sprint ? 'sprinting' : 'walking'} no jump at a ${LOW} m wall got her over it — the crossing in the air never happened`);
  }
}

const fling = Math.max(walked.fling, flown.fling);
const flingAt = walked.fling >= flown.fling ? walked.flingAt : flown.flingAt;
console.log(`\n  the most a frame carried her along the ground past a sprint's frame: ${fling.toFixed(4)} m (${flingAt}); allowed ${FLING} m`);
if (fling > FLING) failures.push(`a frame carried her ${fling.toFixed(3)} m further along the ground than a sprint covers — flung (${flingAt})`);

const deepest = Math.max(walked.deepest, flown.deepest);
const deepestAt = walked.deepest >= flown.deepest ? walked.deepestAt : flown.deepestAt;
console.log(`  the deepest her body went into a solid on any frame: ${deepest.toFixed(4)} m (${deepestAt}); allowed ${INSIDE} m`);
if (deepest > INSIDE) failures.push(`her body went ${deepest.toFixed(3)} m into a solid (${deepestAt}) — inside a wall`);

// The instrument.
let ghostRuns = 0;
let ghostTunnelled = 0;
let ghostOther: string | null = null;
let ghostShapes = 0;
for (const c of cases) {
  const g = ghost(c);
  ghostRuns += g.runs;
  ghostTunnelled += g.tunnelled;
  if (g.runs > 0) ghostShapes += 1;
  ghostOther ??= g.other;
}
console.log(
  `  instrument: her capsule carried through every shape with nothing stopping it reads tunnelled on ${ghostTunnelled} of ${ghostRuns} runs ` +
    `that got across (${ghostShapes} of ${cases.length} shapes; the rest it walked round)`,
);
if (ghostRuns === 0 || ghostTunnelled !== ghostRuns) {
  failures.push(`instrument: the ghost read tunnelled on ${ghostTunnelled} of ${ghostRuns} runs — the verdict cannot see a tunnel${ghostOther ? ` (${ghostOther})` : ''}`);
}
console.log(`  ${((performance.now() - started) / 1000).toFixed(1)} s`);

if (failures.length > 0) {
  console.error(`\ncheck:wall-tunnelling FAILED — ${failures.length} problem(s)`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('\ncheck:wall-tunnelling ok — nothing tunnels, a jump gets her over, nothing flings her, and the ghost proves the verdict can see a tunnel');
