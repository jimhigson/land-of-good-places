/**
 * **Can a long frame carry her through a deck she is running up or down?**
 *
 * ```
 * pnpm run check:deck-fallthrough
 * ```
 *
 * The vertical twin of `measure-wall-tunnelling.mts`, and issue #358: a
 * six-year-old fell through the bridge she was running across. Then the cause
 * was the old engine's ground *sample* — asked once a frame, from a lagging
 * height, it stopped finding a steep deck and handed back the terrain metres
 * below. Since #891 there is no sample: a deck is a solid in the physics world
 * (`solids.ts`, `'mesh'` — its own drawn triangles), she is a body
 * (`CharacterBody`) whose every move is a swept cast of her capsule, and the
 * question is whether that cast ever lets a long frame carry her into or
 * through one.
 *
 * It drives the **real** `Player` (`scripts/realPlayer.mts`), on her body, on
 * a deck built the way a bridge's is — a triangle mesh, a closed slab 0.3 m
 * thick, standing 6 m over the planet's ground so that losing it is
 * unambiguous.
 *
 * ### The deck
 *
 * A ramp that rises **`gradient` along the planet's up per metre along its
 * ground, everywhere on it** — a logarithmic spiral about the planet's centre,
 * so a deck that climbs at 0.5 climbs at 0.5 at its foot and at its head,
 * wherever on the planet it stands. Its rise is capped at 15 m, so a steep
 * one is short. Swept at the park's middle, and at the rim (45° round the
 * planet, where up is half sideways) for a few gradients: there the old world
 * `y` is the wrong way, and a body that fell along it would leave the deck.
 *
 * ### What is swept, and what is asserted
 *
 * Gradients from 0.1 to 2.4 — the park builds to `SPRINT_PEAK_GRADE_BUDGET`
 * (0.512) and a check refuses above `SPRINT_LOCAL_GRADE_CEILING` (0.670); her
 * body climbs to `maxClimbDeg` (50°, a gradient of 1.19) and no steeper — up
 * and down, walking and sprinting, at 30 and 60 fps, from four starting
 * offsets of the frame clock against the deck (a fall-through is a
 * coincidence of where a frame boundary falls). Only frame rates the game
 * targets (30 fps and up; the target is 120): Jim, 11 Dec 2026, *"I don't
 * care about 12fps nonsense"* — the 12, 15 and 20 fps runs were deleted.
 *
 * 1. **Never under the deck.** On every frame her feet are over it, they are
 *    no more than {@link LOST_MARGIN} under its surface. Falling through puts
 *    them six metres under; sinking into the slab puts them inside it.
 * 2. **Down every deck, she gets to the bottom** on it (airborne for a moment
 *    down a steep one is fine: she lands on it again).
 * 3. **Up every deck she can climb, she gets to the top**: every gradient up to
 *    1.1 (47.7°, under her 50°). Steeper than her climb is reported every run
 *    (how far up she got), not asserted — that is her climb, not a fall.
 *    **Up a deck steeper than her climb, sliding back off its foot is
 *    correct** (Jim, 11 Dec 2026: *"Yes, accept sliding back"*): the run ends
 *    the frame she is back past its foot, counted in the "slid back" column.
 *    Before, she then fell the 6 m to the ground, walked on under the deck —
 *    round its end, not through it — and clause 1 called her lost. Clause 1
 *    still asks every frame up to that one: her feet over the deck and under
 *    its surface is her through it, wherever she is on it.
 * 4. **A hole in the deck**, 0.1 to 0.5 m wide, at 0.3: narrower than she is,
 *    so she runs over it, never down it, and still gets to the top. (It was a
 *    latent hole in the old sample's sub-stepping; for a body it is a gap in
 *    the floor narrower than her feet.)
 *
 * 5. **Pushed straight along a deck, she stays on it**: no run leaves by a
 *    side. Added 8 Dec 2026 because at the rim she did (below).
 *
 * ### Proved red (8 Dec 2026)
 *
 * Mutation: in `CharacterBody.sweep`, a fall of more than 5 cm in a frame is
 * applied in full instead of as far as the cast allows — her fall no longer
 * swept, which is exactly the tunnelling this file exists to see:
 *
 * ```
 * _moved.set(m.x, m.y, m.z);
 * { const want = this.ask.dot(this.up); if (want < -0.05) _moved.addScaledVector(this.up, want - _moved.dot(this.up)); }
 * ```
 *
 * Exit 1: "she lost the deck (8 of 80 runs): walking up a 1.300 deck at x0
 * 0.0, 12 fps, phase 0: on frame 69 her feet are 4.167 m under the deck's
 * surface 0.42 m along it", and the same at 1.67 and 2.4 in the middle and
 * 2.4 at the rim (4.0–4.6 m under). Geometry: this file's own constants —
 * slab 0.3 m thick, 6 m wide, 6 m clear of the ground, rise capped at 15 m,
 * segments 0.25 m. Unmutated, the deepest her feet go under any deck is
 * 0.0000 m.
 *
 * ### Proved red again (11 Dec 2026), with sliding back accepted
 *
 * The mutation above no longer reaches any case: it was red only at 12 fps,
 * whose runs are gone, and on 11 Dec its 30/60 fps runs are green. A fall
 * through a deck now: her sweep, whenever her move goes down, does not see a
 * mesh — a deck is a triangle mesh, the ground under it is not — so she drops
 * through the slab and the ground catches her:
 *
 * ```
 * // CharacterBody.sweep
 * const falling = this.ask.dot(this.up) < 0;
 * this.controller.computeColliderMovement(this.collider, this.ask, this.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined,
 *   falling ? (c: RAPIER_NS.Collider) => c.shape.type !== this.R.ShapeType.TriMesh : undefined);
 * ```
 *
 * Exit 1, 34 problems: "she lost the deck (32 of 32 runs): walking up a 0.100
 * deck at x0 0.0, 30 fps, phase 0: on frame 29 her feet are 0.625 m under the
 * deck's surface 6.90 m along it", lost on 14 of the 16 decks — and on a deck
 * she cannot climb, through it before she slid back: "sprinting up a 1.300
 * deck at x0 0.0, 30 fps, phase 0: on frame 26 her feet are 0.625 m under the
 * deck's surface 0.69 m along it" (4 of 32 runs). Geometry as above (slab
 * 0.3 m, 6 m wide, 6 m clear, rise capped at 15 m, segments 0.25 m).
 * Unmutated: 0 lost, deepest 0.0000 m, every up run on 1.3, 1.67 and 2.4
 * (16 each, and 2.4 at the rim) slid back off its foot.
 *
 * ### Red unmutated, on 8 Dec 2026: two defects in `Player`'s walk
 *
 * Neither is a fall-through; both are in how `Player.update` keeps the walk
 * its body moved (`body.velocity` back to a plan `x, z`, rescaled to the
 * speed moved), and both are reported to #891, not fixed here:
 *
 * - **At the rim she leaves a deck by its side**, pushed straight up it:
 *   at 45° the plan round trip grows any sideways part of her walk by about
 *   1/cos² a frame while she is short of full speed, which on a climb she
 *   always is. 4–28 of 80 runs per rim deck.
 * - **Uphill she slows with frame rate** — the speed table printed every run:
 *   up the park's own 0.512 ramps, 5.4 m/s at 12 fps, 2.6 at 60, 1.3 at 120;
 *   up 1.1 she does not get to the top in 20 s at 60 fps on 8 of 40 runs.
 */
import { Physics } from '../src/physics/Physics.ts';
import { PLAYER_RADIUS, SPRINT_LOCAL_GRADE_CEILING, SPRINT_PEAK_GRADE_BUDGET } from '../src/core/constants.ts';
import { GROUND_SPHERE_RADIUS } from '../src/world/parkSize.ts';
import { DEFAULT_RULES } from '../src/physics/CharacterBody.ts';
import { terrainHeight } from '../src/world/terrain.ts';
import { RealPlayer, layTerrainGround } from './realPlayer.mts';
import { RadialRamp } from './lib/radialRamp.mts';

const note = (line: string): void => process.stderr.write(`${line}\n`);

/** The deck's top over the ground at its foot, metres: losing the deck is falling that far. */
const DECK_CLEARANCE = 6;
/** How far along the ground the deck runs, metres, unless its rise caps it. */
const DECK_LENGTH = 30;
/** The most a deck rises, metres: a steep deck is short. */
const DECK_RISE = 15;
/** The slab's thickness, metres: a bridge deck's, about. */
const DECK_THICKNESS = 0.3;
/** Half its width, metres: comfortably wider than she is. */
const DECK_HALF_WIDTH = 3;
/** How finely the deck's curve is drawn, metres of ground per segment. */
const DECK_SEGMENT = 0.25;
/** How far under the deck's surface her feet may be before she has lost it, metres. The real failure is six metres. */
const LOST_MARGIN = 0.05;

const CLIMB_LIMIT = Math.tan((DEFAULT_RULES.maxClimbDeg * Math.PI) / 180);
const GRADIENTS = [0.1, 0.3, SPRINT_PEAK_GRADE_BUDGET, SPRINT_LOCAL_GRADE_CEILING, 0.9, 1.1, 1.3, 1.67, 2.4];
/** The steepest she must get up: under her climb with room to spare. */
const MUST_CLIMB = 1.1;
const AT_THE_RIM = [0.3, SPRINT_LOCAL_GRADE_CEILING, 1.1, 2.4];
/** Where the rim deck starts: 45° round the planet. */
const RIM_X = -GROUND_SPHERE_RADIUS * Math.SQRT1_2;
/** Frame steps: the rates the game targets, 30 fps and up (see the header). */
const DELTAS = [1 / 30, 1 / 60];
const PHASES = [0, 0.25, 0.5, 0.75];
/** Long enough for her slowest climb (see the speed table) to reach the top: this check asks whether she gets there, not how fast. */
const RUN_SECONDS = 20;
const HOLES = [0.1, 0.3, 0.5];
const HOLE_GRADIENT = 0.3;

/** One deck, built by the one owner of a ramp on the planet (`lib/radialRamp.mts`). */
function deckFor(x0: number, gradient: number, holeWidth = 0): RadialRamp {
  return new RadialRamp({
    x0,
    rise: gradient,
    length: Math.min(DECK_LENGTH, DECK_RISE / gradient),
    clearance: DECK_CLEARANCE,
    halfWidth: DECK_HALF_WIDTH,
    thickness: DECK_THICKNESS,
    hole: holeWidth,
    segment: DECK_SEGMENT,
  });
}

interface Tally {
  runs: number;
  lost: number;
  /** Deepest her feet went under the surface while over it, metres. */
  deepest: number;
  firstLost: string | null;
  upRuns: number;
  /** Up runs that got to the top. */
  topped: number;
  /** Furthest up any up run got, as a share of the deck. */
  furthestUp: number;
  downRuns: number;
  bottomed: number;
  firstStuck: string | null;
  /** Runs, pushed straight along the deck, that left it by a side. */
  veered: number;
  firstVeered: string | null;
  /** Up runs, on a deck steeper than her climb, that slid back off its foot: correct (clause 3). */
  slidBack: number;
}

function newTally(): Tally {
  return { runs: 0, lost: 0, deepest: 0, firstLost: null, upRuns: 0, topped: 0, furthestUp: 0, downRuns: 0, bottomed: 0, firstStuck: null, veered: 0, firstVeered: null, slidBack: 0 };
}

/** Every run on one deck: one world, one child, teleported for each. */
function sweep(x0: number, gradient: number, holeWidth = 0, tally = newTally()): Tally {
  const deck = deckFor(x0, gradient, holeWidth);
  const physics = new Physics();
  // The ground under the deck, so a child who falls through it lands
  // somewhere, metres down, rather than falling for ever.
  const foot = deck.surface(deck.a0, 0);
  const head = deck.surface(deck.a1, 0);
  layTerrainGround(physics, Math.min(foot.x, head.x) - 4, Math.max(foot.x, head.x) + 4, -DECK_HALF_WIDTH - 4, DECK_HALF_WIDTH + 4, 0.5);
  deck.build(physics);
  const her = new RealPlayer(physics, foot.x, foot.z);
  const span = deck.a1 - deck.a0;
  // A metre of ground, in angle.
  const metre = 1 / deck.r0;
  const what = (dt: number, sprint: boolean, up: boolean, phase: number): string =>
    `${sprint ? 'sprinting' : 'walking'} ${up ? 'up' : 'down'} a ${gradient.toFixed(3)} deck${holeWidth > 0 ? ` with a ${holeWidth} m hole` : ''} ` +
    `at x0 ${x0.toFixed(1)}, ${(1 / dt).toFixed(0)} fps, phase ${phase}`;

  for (const dt of DELTAS) {
    for (const phase of PHASES) {
      for (const sprint of [false, true]) {
        for (const up of [true, false]) {
          // Start a phase of one frame's travel in from the end she starts at.
          const travel = 7.4 * (sprint ? 1.5 : 1) * dt;
          const offset = (1 + phase * travel) * metre;
          const a = up ? deck.a0 + offset : deck.a1 - offset;
          const start = deck.surface(a, 0, -0.02);
          her.teleportTo(start.x, start.y, start.z, up ? Math.PI / 2 : -Math.PI / 2);
          for (let f = 0; f < 3; f += 1) her.step(dt, 0, 0, false);
          tally.runs += 1;
          if (up) tally.upRuns += 1;
          else tally.downRuns += 1;
          let best = 0;
          let arrived = false;
          const frames = Math.ceil(RUN_SECONDS / dt);
          for (let frame = 0; frame < frames; frame += 1) {
            her.step(dt, up ? 1 : -1, 0, sprint);
            const feet = her.insides.body.feet;
            const m = deck.measure(feet);
            if (up) best = Math.max(best, Math.min(1, (m.a - deck.a0) / span));
            if (m.over && !m.inHole) {
              const under = -m.height;
              tally.deepest = Math.max(tally.deepest, under);
              if (under > LOST_MARGIN) {
                tally.lost += 1;
                tally.firstLost ??=
                  `${what(dt, sprint, up, phase)}: on frame ${frame} her feet are ${under.toFixed(3)} m under the deck's surface ` +
                  `${((m.a - deck.a0) * deck.r0).toFixed(2)} m along it, at (${feet.x.toFixed(2)}, ${feet.y.toFixed(2)}, ${feet.z.toFixed(2)})`;
                break;
              }
            }
            if (up && m.a > deck.a1 - 0.5 * metre && m.height > -LOST_MARGIN) {
              arrived = true;
              break;
            }
            if (!up && m.a < deck.a0 + 0.5 * metre && m.height > -LOST_MARGIN) {
              arrived = true;
              break;
            }
            // Back past the foot of a deck she cannot climb: she slid back off
            // it, on it to the last frame (clause 1 asked every one). Done.
            if (up && gradient > CLIMB_LIMIT && m.a < deck.a0) {
              tally.slidBack += 1;
              break;
            }
            if (!m.over && m.a <= deck.a1 && m.a >= deck.a0) {
              // Off a side, pushed straight along it: something turned her walk.
              tally.veered += 1;
              tally.firstVeered ??=
                `${what(dt, sprint, up, phase)}: pushed straight ${up ? 'up' : 'down'} it, she left by its side on frame ${frame}, ` +
                `${((m.a - deck.a0) * deck.r0).toFixed(2)} m along, at (${feet.x.toFixed(2)}, ${feet.y.toFixed(2)}, ${feet.z.toFixed(2)})`;
              break;
            }
          }
          if (up) {
            tally.furthestUp = Math.max(tally.furthestUp, best);
            if (arrived) tally.topped += 1;
          } else if (arrived) {
            tally.bottomed += 1;
          }
          const mustArrive = !up || gradient <= MUST_CLIMB;
          if (mustArrive && !arrived) {
            tally.firstStuck ??= `${what(dt, sprint, up, phase)}: did not get to the ${up ? 'top' : 'bottom'} in ${RUN_SECONDS} s (got ${(best * 100).toFixed(0)}% of the way up)`;
          }
        }
      }
    }
  }
  return tally;
}

/** Her mean walk up a deck at the middle, walking, over its second quarter: metres along the ground a second. */
function climbSpeed(gradient: number, dt: number): number {
  const deck = deckFor(0, gradient);
  const physics = new Physics();
  const foot = deck.surface(deck.a0, 0);
  const head = deck.surface(deck.a1, 0);
  layTerrainGround(physics, Math.min(foot.x, head.x) - 4, Math.max(foot.x, head.x) + 4, -DECK_HALF_WIDTH - 4, DECK_HALF_WIDTH + 4, 0.5);
  deck.build(physics);
  const start = deck.surface(deck.a0 + 1 / deck.r0, 0, -0.02);
  const her = new RealPlayer(physics, start.x, start.z);
  her.teleportTo(start.x, start.y, start.z, Math.PI / 2);
  const span = deck.a1 - deck.a0;
  let from = Number.NaN;
  let t = 0;
  for (let frame = 0; frame < RUN_SECONDS / dt; frame += 1) {
    her.step(dt, 1, 0, false);
    const share = (deck.measure(her.insides.body.feet).a - deck.a0) / span;
    if (Number.isNaN(from) && share >= 0.25) from = share;
    else if (!Number.isNaN(from)) t += dt;
    if (share >= 0.5) return ((share - from) * span * deck.r0) / t;
  }
  return Number.NaN;
}

const problems: string[] = [];
const started = performance.now();

console.log('\ncheck:deck-fallthrough — can a long frame carry her through a deck? (#358, on her body since #891)\n');
console.log(
  `  a slab ${DECK_THICKNESS} m thick, ${2 * DECK_HALF_WIDTH} m wide, ${DECK_CLEARANCE} m over the ground; ` +
    `${DELTAS.map((d) => `${(1 / d).toFixed(0)}`).join('/')} fps x ${PHASES.length} phases x walk/sprint x up/down; her climb ${DEFAULT_RULES.maxClimbDeg} deg = gradient ${CLIMB_LIMIT.toFixed(3)}\n`,
);
console.log('  where       gradient   lost/runs  deepest under   up: topped/runs furthest   down: bottomed/runs  off a side  slid back');

function report(where: string, gradient: number, t: Tally, label = gradient.toFixed(3)): void {
  const steep = gradient > MUST_CLIMB;
  console.log(
    `  ${where.padEnd(10)}  ${label.padStart(8)}   ${String(t.lost).padStart(4)}/${String(t.runs).padEnd(4)}  ${t.deepest.toFixed(4).padStart(9)} m     ` +
      `${String(t.topped).padStart(4)}/${String(t.upRuns).padEnd(4)} ${(t.furthestUp * 100).toFixed(0).padStart(4)}%` +
      `   ${String(t.bottomed).padStart(4)}/${String(t.downRuns).padEnd(4)}  ${String(t.veered).padStart(3)}  ${String(t.slidBack).padStart(9)}${steep ? '   (up: over her climb, not asserted; sliding back off its foot is correct)' : ''}`,
  );
  if (t.veered > 0) problems.push(`${t.veered} of ${t.runs} runs left the deck by its side: ${t.firstVeered}`);
  if (t.lost > 0) problems.push(`she lost the deck (${t.lost} of ${t.runs} runs): ${t.firstLost}`);
  if (t.bottomed < t.downRuns) problems.push(`${t.downRuns - t.bottomed} of ${t.downRuns} runs down did not get to the bottom: ${t.firstStuck}`);
  if (!steep && t.topped < t.upRuns) problems.push(`${t.upRuns - t.topped} of ${t.upRuns} runs up a deck she can climb did not get to the top: ${t.firstStuck}`);
}

for (const gradient of GRADIENTS) report('middle', gradient, sweep(0, gradient));
for (const gradient of AT_THE_RIM) report('rim 45 deg', gradient, sweep(RIM_X, gradient));
for (const hole of HOLES) report(`hole ${hole} m`, HOLE_GRADIENT, sweep(0, HOLE_GRADIENT, hole));

// How fast she climbs, by frame rate: measured, not asserted (this check asks
// whether she gets up, not how quickly). Said every run because on 8 Dec 2026
// it was strongly frame-rate dependent — see the header.
{
  const rates = [30, 60, 120];
  note(`\n  (not asserted) her steady walk up a deck at the park's middle, metres along the ground a second (flat: ${(7.4).toFixed(1)}):`);
  note(`    gradient ${rates.map((r) => `${String(r).padStart(5)} fps`).join(' ')}`);
  for (const gradient of [0.3, SPRINT_PEAK_GRADE_BUDGET, SPRINT_LOCAL_GRADE_CEILING, MUST_CLIMB]) {
    const speeds = rates.map((fps) => climbSpeed(gradient, 1 / fps));
    note(`    ${gradient.toFixed(3).padStart(8)} ${speeds.map((v) => v.toFixed(2).padStart(9)).join(' ')}`);
  }
}

note(
  `\n  (not asserted) decks steeper than her ${DEFAULT_RULES.maxClimbDeg} deg climb: the "furthest" column is how far up she got. ` +
    `Sides of the deck and her climb on it are not this check's question — check:hop-clearance owns her step.`,
);
console.log(`\n  ${((performance.now() - started) / 1000).toFixed(1)} s`);

if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s):`);
  for (const p of problems) console.error(`  - ${p}`);
  console.error('\ncheck:deck-fallthrough FAILED');
  process.exit(1);
}
console.log(
  `\nOK: over ${GRADIENTS.length + AT_THE_RIM.length + HOLES.length} decks her feet never went more than ${LOST_MARGIN} m under one, ` +
    `every run down got to the bottom, and every run up a deck she can climb (to ${MUST_CLIMB}) got to the top.`,
);
