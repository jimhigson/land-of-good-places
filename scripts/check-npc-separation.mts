/**
 * **Does the real child-child separation mechanism actually keep two ordinary
 * children from walking through each other?**
 *
 * ```
 * npm run check:npc-separation      # or on its own, with --mutate to prove it can fail
 * ```
 *
 * ## Why this exists
 *
 * `check-cat-bus.mts` used to gate on an invented "personal space" margin —
 * 0.99 m — that had nothing to do with any real number in the game, and kept
 * re-failing by centimetres whenever nearby path geometry shifted. Fixed in
 * commit `4957382` per Jim's direction: *"just use normal pathfinding and
 * collision detection... who cares how close they are so long as they collide
 * normally."* His follow-up was explicit: *"a test that sets up children and
 * makes them walk past each other is the right check here."* This is that
 * check — a direct, general-purpose behavioural test of `NpcSystem`'s
 * child-child separation, with no bus, no seats, no invented margin.
 *
 * ## The mechanisms under test
 *
 * Two, and this checks both, because they are different promises:
 *
 * - **Bodies are solid** (#891). Every child is a body in the physics world,
 *   walked by the character controller the player's is (`CrowdBody`), so two
 *   children can never stand inside each other: `NPC_RADIUS * 2` (1.0 m)
 *   between centres is the floor, physically.
 * - **Personal space is a walk.** `NpcSystem.update` asks `stepAside()` every
 *   frame, over every pair of live characters: closer than `SEPARATION`
 *   (exported from `NpcSystem.ts` so this check reads the real number rather
 *   than a second copy of it) — `CHILD_FOOTPRINT`, 1.8 m, a whole child wide —
 *   each is handed a velocity away from the other (`NpcCharacter.aside`),
 *   which her body walks like any other step.
 *
 * ## How this drives a genuine collision course
 *
 * Two ordinary, free (non-scripted, non-climbing) children already in the
 * built park are picked — real `WanderDriver`-driven children, the same
 * selection `check-npc-perch.mts` uses. Their driver's `update` is replaced
 * (per-instance, only for these two) with one that always aims straight at
 * the other child's *current* position — a genuine, continuously-updated
 * collision course, driven through the real `move()` → `CrowdBody.walk` →
 * physics pipeline, with the world's physics stepped after every frame as
 * `Game.tick` steps it.
 *
 * ## What is measured, off the running simulation
 *
 * 1. **Their bodies never come closer than `NPC_RADIUS * 2`** — genuine
 *    physical interpenetration never happens. Measured between the bodies
 *    as drawn: each child a capsule `NPC_RADIUS` round and as tall as she is,
 *    stood along the up at her feet (`upFor`), and the distance between the
 *    two capsules' middle lines. Not the plan distance between their feet:
 *    out in the park up leans with the planet, and two children side by side
 *    on a slope, a skin apart, measured 0.976 m between feet in plan
 *    (Rosa and Uma, seed default, a quarter of a metre apart in height).
 * 2. **Stepping aside actually engaged.** Closest approach must have reached
 *    at or near the `SEPARATION` trigger range, *and* — the more direct proof —
 *    `NpcSystem.stepAside` is instrumented (wrapping the real method, not
 *    re-implementing it) to record every frame it hands this pair a non-zero
 *    step aside. A closest-approach number alone cannot tell "they stepped
 *    aside" from "they just happened not to get any closer"; counting real
 *    steps aside can.
 *
 * ## Proving the check is real
 *
 * - `--mutate` no-ops `NpcSystem.prototype.stepAside` outright — the real
 *   mechanism, disabled crowd-wide. The two walk until their bodies meet:
 *   clause 2 goes red (no step aside ever handed out), clause 1 holds (the
 *   bodies are still solid).
 * - `--mutate=ghost` does that **and** walks every crowd body straight
 *   through everything (`CrowdBody.walk` replaced by a plain position write):
 *   clause 1 goes red too — they walk into one another.
 */
import './headless-canvas.mjs';
import { Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { InputSystem } from '../src/core/input/InputSystem.ts';
import { NpcCharacter, NPC_RADIUS } from '../src/entities/npc/NpcCharacter.ts';
import { WanderDriver } from '../src/entities/npc/wanderDriver.ts';
import { NpcSystem, SEPARATION } from '../src/entities/npc/NpcSystem.ts';
import { CrowdBody } from '../src/entities/npc/crowdBody.ts';
import type { FrameContext } from '../src/core/types.ts';
import { upFor } from '../src/world/up.ts';

const DT = 1 / 60;

/** Long enough to close a several-metre gap and then hold a sustained standoff. */
const RUN_SECONDS = 15;
const FRAMES = Math.ceil(RUN_SECONDS / DT);

/**
 * How far each child must actually walk for the run to count as "the
 * collision course was driven" — the coverage clause's own floor, named so
 * {@link MIN_START_GAP} below can be derived from it instead of silently
 * contradicting it.
 */
const WALK_FLOOR = 0.5;

/**
 * How far apart the chosen pair must start.
 *
 * Outside {@link SEPARATION} (1.8 m), so the run genuinely watches them
 * close the gap and cross the trigger threshold — AND far enough that the
 * coverage clause is *satisfiable*: two children driving at each other
 * stall in equilibrium at the trigger, so each can walk at most
 * `(startGap - SEPARATION) / 2` before the run ends. The old floor,
 * `SEPARATION + 0.3`, admitted pairs in a dead band (2.1-2.8 m) where even
 * a perfect run fails the `walked > 0.5 m` clause by construction —
 * measured on the first warped canonical park (2 Sep 2026): Ola and Theo,
 * 2.66 m apart, walked exactly (2.66 - 1.80)/2 = 0.43 m each while the
 * mechanism corrected them on 887 of 900 frames and never let them below
 * the floor. The mechanism passed; the geometry could not. Deriving the
 * floor from the clause keeps the same 0.3 m clearance margin and asserts
 * nothing weaker — the collision course gets longer, not laxer.
 */
const MIN_START_GAP = SEPARATION + 2 * WALK_FLOOR + 0.3;

/** `--mutate` disables stepping aside, `--mutate=ghost` solid bodies too, to prove this check is real. */
const ghost = process.argv.includes('--mutate=ghost');
const mutate = ghost || process.argv.includes('--mutate');

const failures: string[] = [];
const notes: string[] = [];
function check(ok: boolean, message: string): void {
  if (!ok) failures.push(message);
}

const park = buildHeadlessPark();
const world = park.world;

// ---------------------------------------------------------- pick a real pair
//
// Ordinary, free, wandering children — the same filter check-npc-perch.mts
// uses to find children whose driver can actually decide to climb. Excludes
// anybody scripted (a bus/cutscene passenger) or mid-climb, so this is
// exactly "two genuinely ordinary, free, wandering children", not a special
// case.
const wanderers = world.npcs.all.filter(
  (character) => character.driver instanceof WanderDriver && !character.scripted && !character.climbing,
);
if (wanderers.length < 2) {
  console.error(
    `check:npc-separation FAILED — the park has ${wanderers.length} free wandering children, need at least 2. ` +
      'That is a broken harness, not a failing game: fix this script before believing it.',
  );
  process.exit(1);
}

let childA: NpcCharacter | null = null;
let childB: NpcCharacter | null = null;
let startGap = Infinity;
for (let i = 0; i < wanderers.length; i += 1) {
  for (let j = i + 1; j < wanderers.length; j += 1) {
    const a = wanderers[i]!;
    const b = wanderers[j]!;
    const gap = Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);
    if (gap > MIN_START_GAP && gap < startGap) {
      startGap = gap;
      childA = a;
      childB = b;
    }
  }
}
if (!childA || !childB) {
  console.error(
    `check:npc-separation FAILED — no two free children in the built park start more than ` +
      `${MIN_START_GAP.toFixed(2)} m apart, so there is no genuine collision course to drive.`,
  );
  process.exit(1);
}
const [pairA, pairB]: [NpcCharacter, NpcCharacter] = [childA, childB];

// -------------------------------------------------- put them on a collision course
//
// Replaces each child's own driver's `update` — per-instance, only these two
// — with one that always aims straight at the *other* child's live position.
// Everything downstream of `intent` is the real pipeline: `move()` turns it
// into a walk, `NpcSystem.stepAside` adds what (if anything) takes them out
// of each other's personal space, and the body walks it through the world.
// Neither child is scripted or climbing, so they are ordinary members of the
// crowd as far as `NpcSystem` is concerned.
function aimStraightAt(mover: NpcCharacter, target: NpcCharacter): void {
  mover.driver.update = (_context, intent) => {
    intent.moveX = 0;
    intent.moveZ = 0;
    intent.hop = false;
    intent.interact = false;
    intent.lookAt = null;
    intent.expression = 'neutral';
    intent.wave = 0;
    const dx = target.position.x - mover.position.x;
    const dz = target.position.z - mover.position.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 1e-6) return;
    intent.moveX = dx / distance;
    intent.moveZ = dz / distance;
  };
}
aimStraightAt(pairA, pairB);
aimStraightAt(pairB, pairA);

// ------------------------------------------------------------- instrumentation
//
// Wraps the real `NpcSystem.prototype.stepAside` — the exact method
// `NpcSystem.update` calls every frame — rather than re-implementing any part
// of it, and reads what it handed this pair (`NpcCharacter.aside`).
//
// `--mutate` replaces the same method with a no-op instead: not a second,
// weaker copy of the mechanism, *the* mechanism, disabled crowd-wide.
let separationFires = 0;
let fastestAside = 0;
type Asides = { stepAside(): void };
const system = NpcSystem.prototype as unknown as Asides;
const originalStepAside = system.stepAside;

if (mutate) {
  system.stepAside = function (this: NpcSystem): void {
    for (const character of this.all) character.aside.set(0, 0, 0);
  };
} else {
  system.stepAside = function (this: NpcSystem): void {
    originalStepAside.call(this);
    const a = Math.hypot(pairA.aside.x, pairA.aside.z);
    const b = Math.hypot(pairB.aside.x, pairB.aside.z);
    if (a > 1e-9 || b > 1e-9) {
      separationFires += 1;
      fastestAside = Math.max(fastestAside, a, b);
    }
  };
}
if (ghost) {
  // Through everything: no controller, no quick path, nobody solid.
  CrowdBody.prototype.walk = function (this: CrowdBody, vx: number, vz: number, dt: number): void {
    const f = this.body.feet;
    this.body.place(f.x + vx * dt, f.y, f.z + vz * dt);
    this.body.velocity.set(vx, 0, vz);
  };
}

// -------------------------------------------------------------------- drive it

const input = new InputSystem();
const playerPosition = new Vector3();
const cameraForward = new Vector3(0, 0, 1);

let closestApproachEver = Infinity;
let closestApproachAt = 0;
let closestBodiesEver = Infinity;
let closestBodiesAt = 0;

const upA = new Vector3();
const upB = new Vector3();
/** The middle line of a child's body as drawn: `NPC_RADIUS` up from her feet to `NPC_RADIUS` under her head, along her up. */
function axis(child: NpcCharacter, up: Vector3): [Vector3, Vector3] {
  const p = child.position;
  upFor(p.x, p.y, p.z, up);
  const top = Math.max(NPC_RADIUS, child.avatar.height - NPC_RADIUS);
  return [p.clone().addScaledVector(up, NPC_RADIUS), p.clone().addScaledVector(up, top)];
}
/** The least distance between segments `p0p1` and `q0q1`. */
function segmentDistance(p0: Vector3, p1: Vector3, q0: Vector3, q1: Vector3): number {
  const d1 = p1.clone().sub(p0);
  const d2 = q1.clone().sub(q0);
  const r = p0.clone().sub(q0);
  const a = d1.dot(d1);
  const e = d2.dot(d2);
  const f = d2.dot(r);
  const c = d1.dot(r);
  const b = d1.dot(d2);
  const denom = a * e - b * b;
  let s = denom > 1e-12 ? Math.min(1, Math.max(0, (b * f - c * e) / denom)) : 0;
  let t = (b * s + f) / e;
  if (t < 0) {
    t = 0;
    s = Math.min(1, Math.max(0, -c / a));
  } else if (t > 1) {
    t = 1;
    s = Math.min(1, Math.max(0, (b - c) / a));
  }
  return p0.clone().addScaledVector(d1, s).distanceTo(q0.clone().addScaledVector(d2, t));
}
let farthestApart = 0;
const startAX = pairA.position.x;
const startAZ = pairA.position.z;
const startBX = pairB.position.x;
const startBZ = pairB.position.z;

for (let frame = 0; frame < FRAMES; frame += 1) {
  // Kept near both children, so simulation LOD (`simLod.ts`) steps this pair
  // every frame — this check is about stepping aside and solid bodies, not
  // about proving anything survives running at half rate.
  playerPosition.set((pairA.position.x + pairB.position.x) / 2, 0, (pairA.position.z + pairB.position.z) / 2);

  const context: FrameContext = {
    dt: DT,
    elapsed: frame * DT,
    input,
    playerPosition,
    cameraForward,
    frame,
  };
  quietly(() => world.update(context));
  world.physics.step(DT);

  const gap = Math.hypot(pairA.position.x - pairB.position.x, pairA.position.z - pairB.position.z);
  if (gap < closestApproachEver) {
    closestApproachEver = gap;
    closestApproachAt = frame * DT;
  }
  const [a0, a1] = axis(pairA, upA);
  const [b0, b1] = axis(pairB, upB);
  const bodies = segmentDistance(a0, a1, b0, b1);
  if (bodies < closestBodiesEver) {
    closestBodiesEver = bodies;
    closestBodiesAt = frame * DT;
  }
  farthestApart = Math.max(farthestApart, gap);
}

// ------------------------------------------------------------------ measure

const walkedA = Math.hypot(pairA.position.x - startAX, pairA.position.z - startAZ);
const walkedB = Math.hypot(pairB.position.x - startBX, pairB.position.z - startBZ);

// Coverage: none of the below means anything if nothing actually happened.
check(
  walkedA > WALK_FLOOR && walkedB > WALK_FLOOR,
  `the chosen pair barely moved (${walkedA.toFixed(2)} m and ${walkedB.toFixed(2)} m over ${RUN_SECONDS} s) — ` +
    'the collision course was never actually driven',
);
check(
  closestApproachEver < startGap - 0.5,
  `the pair started ${startGap.toFixed(2)} m apart and their closest approach was ${closestApproachEver.toFixed(2)} m — ` +
    'they never meaningfully closed the gap, so this never exercised anything',
);

// --- a. genuine physical interpenetration never happens --------------------
const TRUE_OVERLAP_FLOOR = NPC_RADIUS * 2;
check(
  closestBodiesEver >= TRUE_OVERLAP_FLOOR,
  `${pairA.name}'s and ${pairB.name}'s bodies came within ${closestBodiesEver.toFixed(3)} m of each other at ` +
    `${closestBodiesAt.toFixed(2)} s — closer than NPC_RADIUS * 2 (${TRUE_OVERLAP_FLOOR.toFixed(2)} m), ` +
    'which is genuine physical interpenetration between two children',
);

// --- b. the mechanism was genuinely engaged, not just uninvolved -----------
//
// Two independent signals, because either alone can be misread: a closest
// approach near the trigger range could in principle happen even if
// `stepAside` never fired (a wall could be doing the stopping); a fire count
// alone says nothing about whether real overlap was actually threatened.
// Together they say what happened and why.
const REACHED_TRIGGER_RANGE = SEPARATION * 1.05;
check(
  closestApproachEver <= REACHED_TRIGGER_RANGE,
  `closest approach was ${closestApproachEver.toFixed(2)} m, never reaching SEPARATION's own trigger range ` +
    `(${SEPARATION.toFixed(2)} m, allowing to ${REACHED_TRIGGER_RANGE.toFixed(2)} m) — this run never actually ` +
    'tested stepping aside, it just proves two children can avoid each other by accident',
);
check(
  separationFires > 0,
  `NpcSystem.stepAside was never observed handing ${pairA.name} and ${pairB.name} a step aside ` +
    `across ${FRAMES} frames — the mechanism this check exists to test did not engage`,
);

// ------------------------------------------------------------------- report

notes.push(
  `chosen pair: ${pairA.name} and ${pairB.name}, starting ${startGap.toFixed(2)} m apart ` +
    `(minimum required: ${MIN_START_GAP.toFixed(2)} m)`,
);
notes.push(
  `ran ${RUN_SECONDS} s (${FRAMES} frames) at ${DT.toFixed(4)} s/frame` +
    `${ghost ? ', --mutate=ghost: no stepping aside, bodies walk through everything' : mutate ? ', --mutate: no stepping aside' : ''}`,
);
notes.push(`${pairA.name} walked ${walkedA.toFixed(2)} m, ${pairB.name} walked ${walkedB.toFixed(2)} m`);
notes.push(
  `closest approach: ${closestApproachEver.toFixed(3)} m at ${closestApproachAt.toFixed(2)} s ` +
    `(true-overlap floor NPC_RADIUS*2 = ${TRUE_OVERLAP_FLOOR.toFixed(2)} m, SEPARATION trigger = ${SEPARATION.toFixed(2)} m)`,
);
notes.push(
  `closest the two bodies came: ${closestBodiesEver.toFixed(3)} m between their middle lines at ${closestBodiesAt.toFixed(2)} s ` +
    `(floor ${TRUE_OVERLAP_FLOOR.toFixed(2)} m)`,
);
notes.push(`farthest apart during the run: ${farthestApart.toFixed(2)} m`);
notes.push(
  `stepAside handed this pair a step aside on ${separationFires} of ${FRAMES} frames, ` +
    `fastest ${fastestAside.toFixed(2)} m/s`,
);

for (const note of notes) console.log(`  ${note}`);

if (failures.length > 0) {
  console.error(`\nFAIL: child-child separation did not hold up${mutate ? ' (mutated: expected)' : ''}.`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('\nnpc separation OK');
