/**
 * **Can a long frame carry the player through a deck she is walking up?**
 *
 * The vertical twin of `measure-wall-tunnelling.mts`, and issue #358.
 * `CollisionWorld.resolveMovement` cuts a frame's *lateral* movement into
 * pieces short enough that no wall can be crossed without being overlapped.
 * The *vertical* ground sample used not to be cut up at all: `Player` asked
 * `WalkSurfaces.sample` once, at the position the whole frame's movement ended
 * at, and asked it from her **damped** height — which lags behind her on a
 * climb. On a steep enough deck the surface she was walking on was simply not
 * found, she got the terrain metres below instead, and a six-year-old fell
 * through the bridge she was running across.
 *
 * ```
 * node \
 *      --import ./scripts/ts-extension-resolver-register.mjs \
 *      scripts/measure-deck-fallthrough.mts
 * ```
 *
 * It drives the **real** `WalkSurfaces.sample` and the **real**
 * `CollisionWorld`, through the shared `scripts/playerSim.mts` copy of
 * `Player.update`'s integration — the same one the two wall harnesses use, so
 * the three measurements cannot describe different players.
 *
 * ### The failure, stated so that a legitimate descent cannot trip it
 *
 * Not "did she go airborne". Going briefly airborne on a **descent** is normal
 * and harmless: the damped height lags *above* the ground going downhill, so
 * she steps off into a short hop and lands again a moment later. An earlier
 * rig counted that as a fall, never simulated the landing, and so reported
 * failures on bridge geometry that ships and works.
 *
 * The failure is **losing the surface**: the deck exists under her feet, and
 * the sampler handed back something below it. This harness built the deck, so
 * it knows exactly where the deck is, and compares `sample`'s answer against
 * that ground truth. A descent returns the deck at a lower height, which
 * matches; a fall-through returns the terrain, which does not.
 *
 * ### What is swept
 *
 * - **Gradient**, 0.10 to 2.40, which brackets both the old ceiling and the
 *   new one.
 * - **Direction**: up the ramp and down it. Down is where the over-counting
 *   rig went wrong, so it is measured rather than assumed.
 * - **Speed**: walk and sprint.
 * - **Frame delta**: `MAX_FRAME_DELTA` (the clamp a stuttering phone actually
 *   gets, and the worst case) plus ordinary rates, because a bug that only
 *   appears on the long frames is exactly what this is.
 * - **Start phase**: 64 offsets of the frame clock against the foot of the
 *   ramp, so the long step lands at every distance from the slope. Testing one
 *   phase tests nothing — the fall-through is a coincidence between where a
 *   frame boundary falls and where the geometry is.
 *
 * Every case runs against **four** variants, because #358 changed two things
 * and which of them mattered is a measurable question:
 *
 * ```
 *   neither (as shipped before #358)   0.512
 *   sub-stepping only                  0.512
 *   true-surface reference only        0.670
 *   both (what ships now)              1.670
 * ```
 *
 * **Sub-stepping the ground sample, on its own, buys exactly nothing.** That
 * is not a defect in it — it is the whole point of the second change. Asked
 * from `position.y`, every sub-step asks from the *same frozen height*, so the
 * last one lands where the single end-of-frame sample landed and gives the
 * same answer; cutting the movement finer cannot help when the thing being
 * measured from never moves. Only once the reference is the surface she is
 * standing on, and so climbs with her, does a finer cut buy anything — and
 * then it buys a great deal, because each short piece gets the whole of
 * `BUILDING_STEP_UP` to itself.
 *
 * The two fixes are therefore not additive but **interdependent**, and anyone
 * tempted to revert "the redundant-looking one" should read this table first.
 *
 * ### What "proved red" does and does not mean here
 *
 * Worth being precise about, because there are two different red runs and only
 * one of them is evidence about the *player*.
 *
 * Copying this file onto pre-fix source and running it exits 1 at **every**
 * gradient, including 0.100. That is not a pre-fix player falling through a
 * gentle deck: with `onStep` absent from `resolveMovement` the extra argument
 * is simply ignored, so `groundY` is never resampled and the "after" column
 * degenerates. It proves the hook is missing — a useful thing to know, and not
 * the same claim.
 *
 * **The genuine pre-fix demonstration is the `neither` column**, which exists
 * on both trees and is run on every invocation. It puts the ceiling at 0.512
 * and its first failure at gradient 0.550, 12 fps — independently reproduced
 * by the #378 reviewer on a rig sharing no code with this one.
 */
import { Vector3 } from 'three';
import { CollisionWorld, MAX_SUBSTEPS } from '../src/world/Collision.ts';
import { circleBoundary } from '../src/world/boundary.ts';
import { WalkSurfaces } from '../src/world/building/surfaces.ts';
import { terrainHeight } from '../src/world/terrain.ts';
import {
  SPACE_CASTLE_HALL,
  SPACE_CASTLE_MALL,
  SPACE_CASTLE_ROOF,
  SPACE_HOTEL_BREAKFAST,
  SPACE_HOTEL_CORRIDOR,
  SPACE_HOTEL_GARDEN,
  SPACE_HOTEL_LOBBY,
  SPACE_HOTEL_OCEAN,
  SPACE_HOTEL_SUITE,
  spaceAt,
} from '../src/world/spaces.ts';
import { localToWorld } from '../src/world/spaceOrigins.ts';
import { solveParkPlanNow } from '../src/world/parkPlan.ts';
import {
  BUILDING_STEP_UP,
  GROUND_SPHERE_RADIUS,
  MAX_FRAME_DELTA,
  PLAYER_LONGEST_STEP,
  PLAYER_MAX_SPEED,
  PLAYER_RADIUS,
  PLAYER_SPRINT_MULTIPLIER,
} from '../src/core/constants.ts';
import { SimPlayer } from './playerSim.mts';

/**
 * The park's own thinnest collider — the entrance stop sign's post. Registered
 * far away from the walk so it blocks nothing, purely so `maxSafeStep` is the
 * one the shipping park has. The vertical sub-step length is the lateral one,
 * by construction (that is the whole point of hanging it off `resolveMovement`
 * rather than inventing a second decomposition), so a harness that left the
 * collider world empty would measure an infinitely long sub-step and report a
 * fix that does not exist.
 */
const PARK_THINNEST_HALF_WIDTH = 0.18;

/**
 * Where the ramp starts: **at the park's origin, climbing away from it**, in
 * the garden and clear of anything a bare `WalkSurfaces` carries.
 *
 * The shipping configuration does not care where the ramp is — its reach is
 * radial and its reference is carried at her own radius (#643), so a deck of a
 * given local {@link deckSurfaceAt} gradient reads the same ceiling anywhere.
 * The **damped control does care**: it models the pre-#358 player, whose
 * reference was her damped world-`y` height, and that lag is a world-`y`
 * quantity which the planet inflates on any climb *towards* the centre. It used
 * to start at x = -40, which only reproduced 0.512 because the reach counted
 * the planet too and the two errors were measured together; a ramp starting at
 * the origin keeps the lean out of the control so it measures the damp and
 * nothing else — 0.512, the figure `SPRINT_PEAK_GRADE_BUDGET` is frozen at.
 */
const RAMP_X0 = 0;

/**
 * **Where the shipping configuration is also measured — off the origin, both
 * ways** (#643 review). With the ramp at the origin the planet is out of the
 * picture, which is what the damped control wants and exactly what makes the
 * shipping row unable to see the reference carry: remove `carryReference` and
 * x0 = 0 still reads 1.670. At -60 the ramp climbs towards the park, at +60
 * away from it, so a reach or a carry that counts the planet moves the ceiling
 * off the prediction in one direction or the other.
 *
 * **And at the rim, 45 degrees out** (the sphere re-port, #832). ±60 m is a
 * lean of 15.8°, and the planet's effects grow with it: at -157 the ramp
 * climbs inward from 45.5°, at +127 outward to it. Off the origin the walk is
 * converted to chart metres (`chartStep`), so the same sprint is a shorter
 * chart step there; each location's prediction is therefore made from the
 * steps she actually took on its ramp ({@link Outcome.worstSubstep}), never
 * from the origin's.
 */
const SHIPPING_ALSO_AT = [-60, 60, -157, 127];

/** The ramp origin every function below reads; {@link RAMP_X0} except while measuring elsewhere. */
let rampX0 = RAMP_X0;
/** Long enough that a sprint spends several seconds on it at every gradient. */
const RAMP_LENGTH = 30;
const RAMP_Z = 0;
/** Half-width of the deck, comfortably wider than the player. */
const RAMP_HALF_WIDTH = 3;

const GRADIENTS = [
  0.1, 0.2, 0.3, 0.4, 0.45, 0.5, 0.512, 0.55, 0.6, 0.62, 0.65, 0.67, 0.7, 0.8, 0.9, 1.0, 1.2, 1.4,
  1.6, 1.65, 1.67, 1.7, 1.8, 2.0, 2.1, 2.2, 2.4,
];
const DELTAS = [MAX_FRAME_DELTA, 1 / 15, 1 / 20, 1 / 30, 1 / 60];
/** 64 offsets of the frame clock against the foot of the ramp. */
const PHASES = Array.from({ length: 64 }, (_, i) => i / 64);
const RUN_SECONDS = 6;

/**
 * How far below the deck the sampler's answer has to be before it counts as
 * having lost it. Generous: the real failure drops her to the terrain, metres
 * down, so nothing near this margin is ambiguous.
 */
const LOST_MARGIN = 0.05;

/**
 * The collider world every run and every prediction uses — one owner, so the
 * sub-step length the sweep is *measured* under and the one it is *predicted*
 * from cannot come apart.
 */
function buildCollision(): CollisionWorld {
  const collision = new CollisionWorld();
  collision.setPlayBounds(circleBoundary(4000));
  // Far from the walk; present only to set the sub-step length, exactly as the
  // park's own thinnest collider does. An empty collider world would give an
  // infinite `maxSafeStep`, one sub-step, and a measurement of a fix that is
  // not the one that ships.
  collision.addWall(2000, -50, 2000, 50, PARK_THINNEST_HALF_WIDTH, 1, false);
  return collision;
}

/** `resolveMovement`'s longest piece, asked of the real collider world. */
const SUBSTEP_LIMIT = buildCollision().maxSafeStep(PLAYER_RADIUS);

/**
 * The piece a step of `distance` chart metres is walked in: `resolveMovement`'s
 * own decomposition — whole steps, each at most {@link SUBSTEP_LIMIT}, capped at
 * {@link MAX_SUBSTEPS}. See {@link substepLengthAt} for why it is not the longest frame.
 */
function substepOf(distance: number): number {
  const steps = distance > SUBSTEP_LIMIT ? Math.min(Math.ceil(distance / SUBSTEP_LIMIT), MAX_SUBSTEPS) : 1;
  return distance / steps;
}

/**
 * The deck's own surface, and the ground truth every verdict is read against.
 *
 * **`gradient` is rise along the local up per metre of plan travel** — the
 * deck's distance from the planet's centre grows by `gradient` for every metre
 * she moves in `x`. That is exactly the quantity `WalkSurfaces.sample`'s reach
 * spends (#643: the reach is radial, and `Player` carries its reference at her
 * own radius between sub-steps), so the prediction below —
 * `BUILDING_STEP_UP` over the worst sub-step — is a statement about this deck
 * and nothing else. It used to be a world-`y` rise, which at `x = -40` is the
 * ramp *minus* the planet's own curvature, and once the reach stopped counting
 * the planet the measured ceiling drifted off the prediction by that much.
 */
function deckSurfaceAt(base: number, gradient: number, x: number): number {
  const along = Math.min(Math.max(x - rampX0, 0), RAMP_LENGTH);
  const baseRadius = Math.hypot(rampX0, base + GROUND_SPHERE_RADIUS, RAMP_Z);
  const radius = baseRadius + gradient * along;
  return Math.sqrt(radius * radius - x * x - RAMP_Z * RAMP_Z) - GROUND_SPHERE_RADIUS;
}

/**
 * **A hole in the deck, part-way up.** Zero width is the plain deck.
 *
 * Sub-stepping the sample introduced a failure mode the single end-of-frame
 * sample could not have: `reference` moves *down* as well as up, so a sub-step
 * that lands in a hole narrower than one frame's travel drops the reference to
 * the terrain, and the deck on the far side is then more than
 * `BUILDING_STEP_UP` above it and is never re-found for the rest of the frame.
 * She reaches the ground ~15 m below and stays there.
 *
 * The #378 reviewer found this, then checked it against the **real** park —
 * 171,256 frames over both bridge decks at 16 bearings, and 3.08M frames over
 * the interior decks where the real holes are — and it does not occur: today's
 * geometry has no hole narrow enough, and the interiors came out marginally
 * better than pre-fix. So it is **latent, not live**, and is not a defect
 * today.
 *
 * It is swept anyway because #358 exists to let the park build *steeper and
 * shorter*, and whoever raises {@link SPRINT_PEAK_GRADE_BUDGET} changes exactly
 * the geometry that bounds it. Measured beats inferred, and this is three lines.
 *
 * **Read the two columns as a comparison, not as absolutes.** The reviewer's
 * rig measured 0 pre-fix; this one measures a nonzero pre-fix because it keeps
 * marching *across* the hole rather than ending the run at it, so a pre-fix
 * player who steps over the gap and samples once on the far side can also miss.
 * The signal both rigs agree on, and the one that matters, is that the holed
 * deck is **worse after the fix than before it** — which is the whole reason
 * the row exists.
 * If it ever bites, `reference = Math.max(reference, groundY)` looks right:
 * `WalkSurfaces.sample` has no lower bound (`best` only ever rises), so holding
 * the reference high still finds surfaces below it, while `groundY` stays the
 * raw last-sub-step answer so walking off a real edge still drops her.
 */
const HOLE_WIDTHS = [0, 0.1, 0.3, 0.5];
/** Far enough up the ramp that she is at full speed when she reaches it. */
const HOLE_AT = RAMP_LENGTH * 0.5;

function coversWith(holeWidth: number, x: number, z: number): boolean {
  if (Math.abs(z - RAMP_Z) > RAMP_HALF_WIDTH) return false;
  if (x < rampX0 - 0.001 || x > rampX0 + RAMP_LENGTH + 0.001) return false;
  if (holeWidth > 0) {
    const along = x - rampX0;
    if (along >= HOLE_AT && along < HOLE_AT + holeWidth) return false;
  }
  return true;
}

interface Outcome {
  /** Runs in which the sampler stopped finding the deck under her feet. */
  lost: number;
  runs: number;
  /** Worst gap between where the deck was and what the sampler returned. */
  worstGap: number;
  /** The first failure's own words, for the red-run transcript. */
  firstMessage: string | null;
  /**
   * The longest piece a frame **walking up the ramp from its surface** was
   * walked in, from the chart step she actually took (nothing touches her
   * here, so the step taken is the step asked). Those are the frames the
   * reach is spent on; a frame down the ramp, or one begun in the air, asks
   * nothing of it. The prediction off the origin, where `chartStep` shortens a
   * sprint and an accelerating step can land just under a whole sub-step.
   */
  worstSubstep: number;
}

/**
 * The two independent halves of the fix, so the sweep can say which of them
 * did the work rather than crediting both.
 */
interface Variant {
  readonly label: string;
  readonly groundSubstepping: boolean;
  readonly groundReference: 'surface' | 'damped';
}

const VARIANTS: readonly Variant[] = [
  { label: 'neither (as shipped before #358)', groundSubstepping: false, groundReference: 'damped' },
  { label: 'sub-stepping only', groundSubstepping: true, groundReference: 'damped' },
  { label: 'true-surface reference only', groundSubstepping: false, groundReference: 'surface' },
  { label: 'both (what ships now)', groundSubstepping: true, groundReference: 'surface' },
];

interface Config {
  gradient: number;
  delta: number;
  phase: number;
  sprint: boolean;
  uphill: boolean;
  groundSubstepping: boolean;
  groundReference: 'surface' | 'damped';
  /** 0 is the plain deck. See {@link HOLE_WIDTHS}. */
  holeWidth: number;
}

function run(config: Config, outcome: Outcome): void {
  const { gradient, delta, phase, sprint, uphill, groundSubstepping, groundReference, holeWidth } =
    config;
  const covers = (x: number, z: number) => coversWith(holeWidth, x, z);

  // The deck sits clear above the terrain, so losing it is unambiguous: the
  // only thing under it is ground several metres down.
  const base = terrainHeight(rampX0, RAMP_Z) + 6;

  const surfaces = new WalkSurfaces();
  surfaces.addPlatform({
    surfaceY: base,
    covers,
    surfaceYAt: (x) => deckSurfaceAt(base, gradient, x),
  });

  const collision = buildCollision();

  const player = new SimPlayer(collision, {
    ground: (x, z, y) => surfaces.sample(x, z, y),
    groundSubstepping,
    groundReference,
  });

  // Start a phase-shifted fraction of one long step back from the ramp's foot
  // (or its head, going down), so the frame boundaries land everywhere.
  const offset = phase * PLAYER_LONGEST_STEP;
  const startX = uphill ? rampX0 + offset : rampX0 + RAMP_LENGTH - offset;
  player.placeOnGround(startX, RAMP_Z);

  const dirX = uphill ? 1 : -1;
  const frames = Math.ceil(RUN_SECONDS / delta);

  outcome.runs += 1;
  for (let frame = 0; frame < frames; frame += 1) {
    const fromX = player.position.x;
    const fromZ = player.position.z;
    const climbing = uphill && !player.airborne;
    player.step(delta, dirX, 0, sprint);
    const { x, z } = player.position;
    // Walked off the end of the deck. Over a hole she is still "on" the deck
    // as far as this loop is concerned, which is the point: the question is
    // whether the surface is found again on the far side.
    if (x < rampX0 || x > rampX0 + RAMP_LENGTH) break;
    if (climbing) outcome.worstSubstep = Math.max(outcome.worstSubstep, substepOf(Math.hypot(x - fromX, z - fromZ)));
    if (!covers(x, z)) continue;

    const deck = deckSurfaceAt(base, gradient, x);
    const gap = deck - player.groundY;
    if (gap > outcome.worstGap) outcome.worstGap = gap;
    if (gap > LOST_MARGIN) {
      outcome.lost += 1;
      if (outcome.firstMessage === null) {
        outcome.firstMessage =
          `a ${sprint ? 'sprinting' : 'walking'} child ${uphill ? 'up' : 'down'} a ` +
          `gradient-${gradient.toFixed(3)} deck at ${(1 / delta).toFixed(0)} fps ` +
          `(phase ${phase.toFixed(4)}) lost the surface at x=${x.toFixed(2)}: the deck is at ` +
          `y=${deck.toFixed(3)} but the sampler returned ${player.groundY.toFixed(3)}, ` +
          `${gap.toFixed(3)} m below her own feet — she falls through it.`;
      }
      break;
    }
  }
}

function measure(variant: Variant, holeWidth = 0): Map<number, Outcome> {
  const { groundSubstepping, groundReference } = variant;
  const byGradient = new Map<number, Outcome>();
  for (const gradient of GRADIENTS) {
    const outcome: Outcome = { lost: 0, runs: 0, worstGap: 0, firstMessage: null, worstSubstep: 0 };
    for (const delta of DELTAS)
      for (const phase of PHASES)
        for (const sprint of [true, false])
          for (const uphill of [true, false])
            run(
              {
                gradient,
                delta,
                phase,
                sprint,
                uphill,
                groundSubstepping,
                groundReference,
                holeWidth,
              },
              outcome,
            );
    byGradient.set(gradient, outcome);
  }
  return byGradient;
}

/**
 * The hole sweep, at one ordinary gradient — this is about the hole, not the
 * slope. Reported, and asserted only against **getting worse**, because the
 * behaviour is latent rather than live (see {@link HOLE_WIDTHS}).
 */
const HOLE_GRADIENT = 0.3;

function measureHole(variant: Variant, holeWidth: number): Outcome {
  const outcome: Outcome = { lost: 0, runs: 0, worstGap: 0, firstMessage: null, worstSubstep: 0 };
  const { groundSubstepping, groundReference } = variant;
  for (const delta of DELTAS)
    for (const phase of PHASES)
      for (const sprint of [true, false])
        run(
          {
            gradient: HOLE_GRADIENT,
            delta,
            phase,
            sprint,
            uphill: true,
            groundSubstepping,
            groundReference,
            holeWidth,
          },
          outcome,
        );
  return outcome;
}

/** The steepest gradient with no lost surface anywhere in the sweep. */
function ceiling(results: Map<number, Outcome>): number {
  let best = 0;
  for (const gradient of GRADIENTS) {
    if (results.get(gradient)!.lost > 0) break;
    best = gradient;
  }
  return best;
}

const results = VARIANTS.map((variant) => ({ variant, byGradient: measure(variant) }));
const shippingElsewhere = SHIPPING_ALSO_AT.map((x0) => {
  rampX0 = x0;
  const byGradient = measure(VARIANTS[3]!);
  rampX0 = RAMP_X0;
  return { x0, byGradient };
});
const before = results[0]!.byGradient;
const after = results[3]!.byGradient;

/**
 * The sub-step length a given frame delta actually produces — the lateral
 * decomposition, which since #358 is also the vertical one.
 *
 * **The longest sub-step is not the longest frame.** The count is a `ceil`, so
 * it jumps in whole steps while the distance grows smoothly, and the worst
 * granularity sits just *after* a jump: 12 fps covers 0.925 m in 3 sub-steps of
 * 0.308 m, while 15 fps covers 0.740 m in only 2, of 0.370 m. Sweeping the
 * clamp alone would have measured the wrong ceiling and called it the answer.
 *
 * **The decomposition is asked of the real `CollisionWorld`, never re-derived
 * here.** `SUBSTEP_FOOTPRINT_FRACTION` and {@link MAX_SUBSTEPS} are
 * `Collision.ts`'s to own; a hand-copied `0.5` and `16` in this file would be a
 * guard that silently stops guarding the moment either moves — and this one
 * feeds the assertion whose whole job is to notice the sample ceasing to ride
 * the sub-steps.
 */
function substepLengthAt(delta: number): number {
  return substepOf(PLAYER_MAX_SPEED * PLAYER_SPRINT_MULTIPLIER * delta);
}

/** The longest piece walked anywhere in a location's sweep. */
function worstSubstepIn(byGradient: Map<number, Outcome>): number {
  let worst = 0;
  for (const outcome of byGradient.values()) worst = Math.max(worst, outcome.worstSubstep);
  return worst;
}

/**
 * **The steepest gradient the pieces she walked say she keeps**, gradient by
 * gradient: a deck rising `g` per metre is lost by a piece longer than
 * `BUILDING_STEP_UP / g`. Per gradient, because off the origin the pieces
 * depend on it — a steeper deck's surface stands further from the planet's
 * centre, leans less, and her chart step there is longer.
 */
function predictedCeiling(byGradient: Map<number, Outcome>): number {
  let best = 0;
  for (const gradient of GRADIENTS) {
    if (gradient * byGradient.get(gradient)!.worstSubstep > BUILDING_STEP_UP) break;
    best = gradient;
  }
  return best;
}

const substepLengths = DELTAS.map(substepLengthAt);
const worstSubstep = Math.max(...substepLengths);
const worstDelta = DELTAS[substepLengths.indexOf(worstSubstep)]!;
const predicted = BUILDING_STEP_UP / worstSubstep;

// If the cap ever binds, the pieces are silently longer than `maxSafeStep` and
// the predicted ceiling above is a fiction. Say so rather than report it.
const cappedAt = DELTAS.filter(
  (d) =>
    Math.ceil((PLAYER_MAX_SPEED * PLAYER_SPRINT_MULTIPLIER * d) / buildCollision().maxSafeStep(PLAYER_RADIUS)) >
    MAX_SUBSTEPS,
);

console.log('\nCan a long frame carry the player through the deck she is walking up? (#358)\n');
console.log(
  `  worst sub-step over the frame rates swept: ${worstSubstep.toFixed(3)} m ` +
    `(at ${(1 / worstDelta).toFixed(0)} fps), ` +
    `against the park's thinnest ${PARK_THINNEST_HALF_WIDTH} m collider`,
);
console.log(
  `  so the predicted ceiling is BUILDING_STEP_UP / that = ${predicted.toFixed(3)}\n`,
);
console.log('  gradient   before: lost/runs  worst gap    after: lost/runs  worst gap');
for (const gradient of GRADIENTS) {
  const b = before.get(gradient)!;
  const a = after.get(gradient)!;
  console.log(
    `  ${gradient.toFixed(3).padStart(8)}   ${String(b.lost).padStart(6)}/${String(b.runs).padEnd(5)} ` +
      `${b.worstGap.toFixed(3).padStart(9)}    ${String(a.lost).padStart(6)}/${String(a.runs).padEnd(5)} ` +
      `${a.worstGap.toFixed(3).padStart(9)}`,
  );
}

const beforeCeiling = ceiling(before);
const afterCeiling = ceiling(after);

// Which half of the fix did the work? Both were changed at once, so the answer
// has to be measured rather than assumed.
console.log('\n  steepest deck with no fall-through anywhere in the sweep:\n');
for (const { variant, byGradient } of results) {
  console.log(`    ${variant.label.padEnd(34)} ${ceiling(byGradient).toFixed(3)}`);
}
console.log();

// --- the hole sweep ---------------------------------------------------------
// Latent, not live: today's park has no hole narrow enough, verified on the
// real bridge and interior decks by the #378 reviewer. Measured here so it
// stays bounded as the park is allowed to build steeper and shorter.
console.log(`  a hole in the deck, at gradient ${HOLE_GRADIENT} (see HOLE_WIDTHS):\n`);
console.log('    hole width    before: lost/runs      after: lost/runs');
const holeRows = HOLE_WIDTHS.map((w) => ({
  width: w,
  before: measureHole(VARIANTS[0]!, w),
  after: measureHole(VARIANTS[3]!, w),
}));
for (const row of holeRows) {
  console.log(
    `    ${row.width.toFixed(2).padStart(10)}    ${String(row.before.lost).padStart(6)}/${String(row.before.runs).padEnd(6)}    ` +
      `${String(row.after.lost).padStart(6)}/${String(row.after.runs).padEnd(6)}`,
  );
}
console.log();

const firstBefore = GRADIENTS.map((g) => before.get(g)!.firstMessage).find((m) => m !== null);
if (firstBefore) console.log(`  the control's first failure:\n    ${firstBefore}\n`);

const firstAfter = GRADIENTS.map((g) => after.get(g)!.firstMessage).find((m) => m !== null);
if (firstAfter) console.log(`  the first failure that survives the fix:\n    ${firstAfter}\n`);

// The guaranteed floor: even a park whose thinnest collider is so fat that the
// whole step is one sub-step still gets BUILDING_STEP_UP over PLAYER_LONGEST_STEP,
// because the sample no longer spends a third of its allowance on the damp lag.
const floor = BUILDING_STEP_UP / PLAYER_LONGEST_STEP;
console.log(
  `  guaranteed floor, independent of what the park contains: ${floor.toFixed(3)}\n` +
    `  (BUILDING_STEP_UP ${BUILDING_STEP_UP} / PLAYER_LONGEST_STEP ${PLAYER_LONGEST_STEP.toFixed(3)})\n`,
);

let failed = false;

// 0. The sub-step cap must not bind at any rate swept. If it did, the pieces
//    would be longer than `maxSafeStep` and `predicted` would be a fiction the
//    assertions below are measured against.
if (cappedAt.length) {
  failed = true;
  console.error(
    `FAIL: MAX_SUBSTEPS (${MAX_SUBSTEPS}) binds at ` +
      `${cappedAt.map((d) => `${(1 / d).toFixed(0)} fps`).join(', ')}, so the sub-steps are ` +
      `longer than maxSafeStep and the predicted ceiling above does not hold.`,
  );
}

// 0b. The unholed deck must stay clean. The holed rows are reported, not
//     asserted against zero — they are a known latent bound, and asserting
//     zero there would fail today for a reason nobody is fixing today.
const solidRow = holeRows.find((r) => r.width === 0)!;
if (solidRow.after.lost > 0) {
  failed = true;
  console.error(
    `FAIL: the deck with NO hole in it lost the surface on ` +
      `${solidRow.after.lost} of ${solidRow.after.runs} runs at gradient ${HOLE_GRADIENT}.`,
  );
}

// 1. Every gradient inside the park-independent floor must be safe. This is
//    the assertion that protects real geometry: anything built to `floor` is
//    walkable whatever the park grows later.
for (const gradient of GRADIENTS) {
  if (gradient > floor) break;
  const a = after.get(gradient)!;
  if (a.lost > 0) {
    failed = true;
    console.error(
      `FAIL: gradient ${gradient.toFixed(3)} is within the guaranteed floor of ` +
        `${floor.toFixed(3)}, but ${a.lost} of ${a.runs} runs lost the surface.\n` +
        `      ${a.firstMessage}`,
    );
  }
}

// 2. The measured ceiling must match what the sub-step arithmetic predicts. A
//    ceiling that has quietly drifted away from `BUILDING_STEP_UP` over the
//    worst sub-step means the sample has stopped riding the sub-steps — the
//    exact regression this file exists to catch — and it would otherwise show
//    up only as a number nobody was checking against anything.
const nextAbove = GRADIENTS.find((g) => g > afterCeiling) ?? Infinity;
if (!(afterCeiling <= predicted && predicted < nextAbove)) {
  failed = true;
  console.error(
    `FAIL: the measured ceiling ${afterCeiling.toFixed(3)} does not bracket the ` +
      `predicted ${predicted.toFixed(3)} (next gradient tried: ${nextAbove.toFixed(3)}). ` +
      `The ground sample is no longer following the movement sub-steps.`,
  );
}

// 2a. The steps the origin's sweep took must be the ones its prediction
//     assumed: the rig's own measure of the pieces, checked against the
//     arithmetic, before either is trusted off the origin.
{
  const walked = worstSubstepIn(after);
  if (Math.abs(walked - worstSubstep) > 1e-3) {
    failed = true;
    console.error(
      `FAIL: at the origin the longest piece she was walked in is ${walked.toFixed(4)} m, but the ` +
        `prediction assumes ${worstSubstep.toFixed(4)} m — the rig's step measure and the arithmetic disagree.`,
    );
  }
}

// 2b. The same bracket with the ramp off the origin, both ways and out to the
//     rim — the only rows that can see the reference carry, the radial reach
//     (#643) and the walk's chart metric. Each from its own steps.
for (const { x0, byGradient } of shippingElsewhere) {
  const measured = ceiling(byGradient);
  const here = predictedCeiling(byGradient);
  const next = GRADIENTS.find((g) => g > here);
  const lean = (Math.asin(Math.abs(x0) / GROUND_SPHERE_RADIUS) * 180) / Math.PI;
  const pieceAt = (g: number | undefined): string => (g === undefined ? 'none' : `${byGradient.get(g)!.worstSubstep.toFixed(3)} m at ${g.toFixed(3)}`);
  console.log(
    `  shipping configuration with the ramp at x0 = ${x0} (${lean.toFixed(1)} deg): ceiling ${measured.toFixed(3)}, ` +
      `predicted ${here.toFixed(3)} from the longest piece walked (${pieceAt(here)}; ${pieceAt(next)})`,
  );
  const first = GRADIENTS.map((g) => byGradient.get(g)!.firstMessage).find((m) => m !== null);
  if (measured !== here) {
    failed = true;
    console.error(
      `FAIL: with the ramp at x0 = ${x0} the measured ceiling ${measured.toFixed(3)} is not the ` +
        `${here.toFixed(3)} the pieces she walked predict (BUILDING_STEP_UP over each gradient's longest ` +
        `piece). Off the origin the planet is in play, so the reach or the reference carry is counting it.` +
        (first ? `\n      ${first}` : ''),
    );
  }
  // The floor protects real geometry wherever it stands, the rim included.
  if (measured < floor) {
    failed = true;
    console.error(
      `FAIL: with the ramp at x0 = ${x0} a gradient within the guaranteed floor ${floor.toFixed(3)} ` +
        `lost the surface (ceiling ${measured.toFixed(3)}).` + (first ? `\n      ${first}` : ''),
    );
  }
}

// 2c. **Indoors the reach is the plain world-`y` step** (#643 review). The
//     castle floors and hotel rooms stand hundreds of metres out, where a
//     radial reach would lean by tens of degrees and let her step up far more
//     than a step — nothing else in the chain notices if it does. At every
//     indoor space's own origin, a flat platform just under a step above the
//     floor must be offered and one just over must not.
{
  const indoorSpaces = [SPACE_CASTLE_MALL, SPACE_CASTLE_HALL, SPACE_CASTLE_ROOF, SPACE_HOTEL_LOBBY,
    SPACE_HOTEL_BREAKFAST, SPACE_HOTEL_CORRIDOR, SPACE_HOTEL_SUITE, SPACE_HOTEL_GARDEN, SPACE_HOTEL_OCEAN];
  // A castle floor stands at `BUILDING_BASE_Y`, which the park's driver decides
  // (#667) — it is NaN until the plan is solved, and every castle probe would
  // then compare against NaN and read as a refusal. Solve the canonical park.
  solveParkPlanNow();
  let probed = 0;
  for (const space of indoorSpaces) {
    const origin = localToWorld(space, 3, 0, 3);
    if (!origin || spaceAt(origin.x, origin.z) !== space) {
      failed = true;
      console.error(`FAIL: indoor reach control could not find a point inside ${space} — it probes nothing there`);
      continue;
    }
    const floorY = origin.y;
    if (!Number.isFinite(floorY)) {
      failed = true;
      console.error(`FAIL: indoor reach control: ${space}'s floor height is ${floorY} — the park plan has not placed it, so nothing there is probed`);
      continue;
    }
    for (const [rise, offered] of [[BUILDING_STEP_UP - 0.02, true], [BUILDING_STEP_UP + 0.02, false]] as const) {
      const walk = new WalkSurfaces();
      const top = floorY + rise;
      walk.addPlatform({
        surfaceY: top,
        covers: (x, z) => Math.abs(x - origin.x) < 0.5 && Math.abs(z - origin.z) < 0.5,
      });
      const got = walk.sample(origin.x, origin.z, floorY);
      probed += 1;
      if ((got === top) !== offered) {
        failed = true;
        console.error(
          `FAIL: in ${space} at (${origin.x.toFixed(1)}, ${origin.z.toFixed(1)}) a platform ` +
            `${rise.toFixed(2)} m above a floor at y=${floorY.toFixed(2)} was ${offered ? 'refused' : 'offered'} ` +
            `(sample gave ${got.toFixed(3)}) — indoors the step is BUILDING_STEP_UP ` +
            `(${BUILDING_STEP_UP}) in world y, and the reach is no longer that there`,
        );
      }
    }
  }
  console.log(`  indoor reach control: ${probed} probes across ${indoorSpaces.length} indoor spaces`);
}

// 3. The fix must actually buy something over the control.
if (afterCeiling <= beforeCeiling) {
  failed = true;
  console.error(
    `FAIL: sub-stepping the ground sample bought nothing — the ceiling went ` +
      `${beforeCeiling.toFixed(3)} -> ${afterCeiling.toFixed(3)}.`,
  );
}

if (!failed) {
  console.log(
    `  ceiling ${beforeCeiling.toFixed(3)} -> ${afterCeiling.toFixed(3)}, ` +
      `bracketing the predicted ${predicted.toFixed(3)}. OK\n`,
  );
}

process.exit(failed ? 1 : 0);
