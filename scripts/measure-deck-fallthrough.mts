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
 * and down, walking and sprinting, at `MAX_FRAME_DELTA` (1/12 s: the slow
 * phone's frame, the one that carries a sprint `PLAYER_LONGEST_STEP`) and 15,
 * 20, 30 and 60 fps, from four starting offsets of the frame clock against the
 * deck (a fall-through is a coincidence of where a frame boundary falls).
 *
 * 1. **Never under the deck.** On every frame her feet are over it, they are
 *    no more than {@link LOST_MARGIN} under its surface. Falling through puts
 *    them six metres under; sinking into the slab puts them inside it.
 * 2. **Down every deck, she gets to the bottom** on it (airborne for a moment
 *    down a steep one is fine: she lands on it again).
 * 3. **Up every deck she can climb, she gets to the top**: every gradient up to
 *    1.1 (47.7°, under her 50°). Steeper than her climb is reported every run
 *    (how far up she got), not asserted — that is her climb, not a fall.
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
 */
import { Vector3 } from 'three';
import { CollisionWorld } from '../src/world/Collision.ts';
import { GROUND_SPHERE_RADIUS, MAX_FRAME_DELTA, PLAYER_RADIUS, SPRINT_LOCAL_GRADE_CEILING, SPRINT_PEAK_GRADE_BUDGET } from '../src/core/constants.ts';
import { DEFAULT_RULES } from '../src/physics/CharacterBody.ts';
import { terrainHeight } from '../src/world/terrain.ts';
import { RealPlayer, layTerrainGround } from './realPlayer.mts';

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
const DELTAS = [MAX_FRAME_DELTA, 1 / 15, 1 / 20, 1 / 30, 1 / 60];
const PHASES = [0, 0.25, 0.5, 0.75];
/** Long enough for her slowest climb (see the speed table) to reach the top: this check asks whether she gets there, not how fast. */
const RUN_SECONDS = 20;
const HOLES = [0.1, 0.3, 0.5];
const HOLE_GRADIENT = 0.3;

const centre = new Vector3(0, -GROUND_SPHERE_RADIUS, 0);

/**
 * One deck: a log spiral in the plane z = 0 about the planet's centre,
 * starting `DECK_CLEARANCE` over the ground at plan `x0`, climbing towards +x.
 * Angles are measured as `atan2(x, y)` from the centre, so +x is increasing
 * angle; the deck's radius at angle `a` is `r0 · exp(gradient · (a − a0))`,
 * which climbs `gradient` per metre along it everywhere.
 */
class Deck {
  readonly a0: number;
  readonly a1: number;
  readonly r0: number;
  readonly gradient: number;
  /** The angles a hole spans, if any. */
  readonly hole: readonly [number, number] | null;

  constructor(x0: number, gradient: number, holeWidth = 0) {
    const foot = new Vector3(x0, terrainHeight(x0, 0), 0).sub(centre);
    this.r0 = foot.length() + DECK_CLEARANCE;
    this.a0 = Math.atan2(foot.x, foot.y);
    this.gradient = gradient;
    const length = Math.min(DECK_LENGTH, DECK_RISE / gradient);
    // Along its foot's radius: the ground length is near enough this, and the
    // deck's own is the same times sqrt(1 + gradient²).
    this.a1 = this.a0 + length / this.r0;
    if (holeWidth > 0) {
      const at = this.a0 + (length * 0.5) / this.r0;
      this.hole = [at, at + holeWidth / this.radiusAt(at)];
    } else {
      this.hole = null;
    }
  }

  radiusAt(a: number): number {
    return this.r0 * Math.exp(this.gradient * (a - this.a0));
  }

  /** The point on the deck's surface at angle `a`, `z` across. */
  surface(a: number, z: number, under = 0): Vector3 {
    const r = this.radiusAt(a) - under;
    return new Vector3(Math.sin(a) * r, Math.cos(a) * r, z).add(centre);
  }

  /** The deck's angle and her height over its surface (along the radius) at `p`, and whether she is over it. */
  measure(p: Vector3): { a: number; over: boolean; inHole: boolean; height: number } {
    const dx = p.x - centre.x;
    const dy = p.y - centre.y;
    const a = Math.atan2(dx, dy);
    const height = Math.hypot(dx, dy) - this.radiusAt(a);
    const over = a >= this.a0 && a <= this.a1 && Math.abs(p.z) <= DECK_HALF_WIDTH;
    const inHole = this.hole !== null && a >= this.hole[0] && a <= this.hole[1];
    return { a, over, inHole, height };
  }

  /** Builds the slab (two, round a hole) into the physics world as triangle meshes, as a bridge's drawn deck is. */
  build(collision: CollisionWorld): void {
    const spans: [number, number][] = this.hole ? [[this.a0, this.hole[0]], [this.hole[1], this.a1]] : [[this.a0, this.a1]];
    for (const [from, to] of spans) this.slab(collision, from, to);
    collision.physics.stepWorld();
  }

  private slab(collision: CollisionWorld, from: number, to: number): void {
    const n = Math.max(1, Math.ceil(((to - from) * this.r0) / DECK_SEGMENT));
    const vertices: number[] = [];
    // Four corners a section: top −z, top +z, bottom −z, bottom +z.
    for (let i = 0; i <= n; i += 1) {
      const a = from + ((to - from) * i) / n;
      for (const [under, z] of [[0, -DECK_HALF_WIDTH], [0, DECK_HALF_WIDTH], [DECK_THICKNESS, -DECK_HALF_WIDTH], [DECK_THICKNESS, DECK_HALF_WIDTH]] as const) {
        const p = this.surface(a, z, under);
        vertices.push(p.x, p.y, p.z);
      }
    }
    const indices: number[] = [];
    const quad = (a: number, b: number, c: number, d: number): void => {
      indices.push(a, b, c, a, c, d);
    };
    for (let i = 0; i < n; i += 1) {
      const s = i * 4;
      const t = s + 4;
      quad(s, t, t + 1, s + 1); // top
      quad(s + 2, s + 3, t + 3, t + 2); // bottom
      quad(s, s + 2, t + 2, t); // side −z
      quad(s + 1, t + 1, t + 3, s + 3); // side +z
    }
    quad(0, 1, 3, 2); // foot end
    const e = n * 4;
    quad(e, e + 2, e + 3, e + 1); // head end
    const physics = collision.physics;
    physics.addStatic(physics.R.ColliderDesc.trimesh(new Float32Array(vertices), new Uint32Array(indices)), 'deck');
  }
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
}

function newTally(): Tally {
  return { runs: 0, lost: 0, deepest: 0, firstLost: null, upRuns: 0, topped: 0, furthestUp: 0, downRuns: 0, bottomed: 0, firstStuck: null, veered: 0, firstVeered: null };
}

/** Every run on one deck: one world, one child, teleported for each. */
function sweep(x0: number, gradient: number, holeWidth = 0, tally = newTally()): Tally {
  const deck = new Deck(x0, gradient, holeWidth);
  const collision = new CollisionWorld();
  // The ground under the deck, so a child who falls through it lands
  // somewhere, metres down, rather than falling for ever.
  const foot = deck.surface(deck.a0, 0);
  const head = deck.surface(deck.a1, 0);
  layTerrainGround(collision, Math.min(foot.x, head.x) - 4, Math.max(foot.x, head.x) + 4, -DECK_HALF_WIDTH - 4, DECK_HALF_WIDTH + 4, 0.5);
  deck.build(collision);
  const her = new RealPlayer(collision, foot.x, foot.z);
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
  const deck = new Deck(0, gradient);
  const collision = new CollisionWorld();
  const foot = deck.surface(deck.a0, 0);
  const head = deck.surface(deck.a1, 0);
  layTerrainGround(collision, Math.min(foot.x, head.x) - 4, Math.max(foot.x, head.x) + 4, -DECK_HALF_WIDTH - 4, DECK_HALF_WIDTH + 4, 0.5);
  deck.build(collision);
  const start = deck.surface(deck.a0 + 1 / deck.r0, 0, -0.02);
  const her = new RealPlayer(collision, start.x, start.z);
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
console.log('  where       gradient   lost/runs  deepest under   up: topped/runs furthest   down: bottomed/runs  off a side');

function report(where: string, gradient: number, t: Tally, label = gradient.toFixed(3)): void {
  const steep = gradient > MUST_CLIMB;
  console.log(
    `  ${where.padEnd(10)}  ${label.padStart(8)}   ${String(t.lost).padStart(4)}/${String(t.runs).padEnd(4)}  ${t.deepest.toFixed(4).padStart(9)} m     ` +
      `${String(t.topped).padStart(4)}/${String(t.upRuns).padEnd(4)} ${(t.furthestUp * 100).toFixed(0).padStart(4)}%` +
      `   ${String(t.bottomed).padStart(4)}/${String(t.downRuns).padEnd(4)}  ${String(t.veered).padStart(3)}${steep ? '   (up: over her climb, not asserted)' : ''}`,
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
  const rates = [12, 30, 60, 120];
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
