/**
 * **What does she walk up, and what does her jump carry her over?** Measured
 * on the real `Player`, on her body, with nothing done for her.
 *
 * ```
 * pnpm run check:hop-clearance
 * ```
 *
 * Since #891 there is no auto-hop: a child walking at a wall is stopped by it
 * unless it is no taller than her step (`BUILDING_STEP_UP`, the controller's
 * own `stepHeight`), and anything taller is a jump, pressed. Each measurement
 * drives the real `Player` (`scripts/realPlayer.mts`: her own `update`, her
 * `CharacterBody`, the world stepped every frame as `Game.tick` steps it) on
 * the planet's ground at the park's middle, at a wall stood on the planet's
 * up (`lib/plantedBox.mts`) whose top is measured from the floor she walks on
 * at its face. Over means her middle past the far face, within the wall's
 * length — over the top, or onto it and off the far side; slid round its end
 * is not over. There is no "popped" any more: her body is never inside a wall
 * to be pushed out of one.
 *
 * 1. **The apex.** A standing hop at 12–144 fps. Her body integrates gravity
 *    exactly, so the peak — her height on any rising frame plus the rise her
 *    speed still holds — must be `JUMP_APEX_HEIGHT` (`JUMP_SPEED² / 2g`), to
 *    within {@link APEX_TOLERANCE}, at every frame rate.
 * 2. **The step.** Walking at a wall, no jump, the stick held for 4 s, at 12,
 *    30 and 60 fps, walking and sprinting, square on and at 40°: every wall
 *    up to her step must be climbed and gone over, and none from her step and
 *    2 cm to 1.2 m. Scanned, not bisected: nothing promises the answer is
 *    monotone, and on 8 Dec 2026 it was not.
 * 3. **The jump.** For each wall thickness the park builds a hoppable wall at
 *    (`HOPPABLE_WALL_HALF_THICKNESSES`) and one either side, at the same frame
 *    rates, gaits and angles: every wall from her step to the jump's
 *    ceiling for that crossing ({@link jumpCeiling}: a metre, or the line
 *    {@link CEILING_LINE} for a thick one) must
 *    be got over by a well-timed jump (pressed at seven distances around the
 *    one that puts her apex over the wall's middle; the best taken, as a
 *    child who times it). And, measured but not asserted, the tallest wall a
 *    jump gets her onto: her body steps up mid-air too, so it is her apex and
 *    a step, not her apex.
 *
 * ## Proved red (8 Dec 2026)
 *
 * With `JUMP_SPEED` 3.0 (apex 0.2647 m): the apex fails at every frame rate
 * and 24 of the 60 jump rows refuse walls under the jump's ceiling; exit 1.
 * Unmutated, the step clause is red on `CharacterBody` itself — see
 * `HANDOFF-physics-891-player.md` / the #891 hops report: on the planet's up
 * she walks onto walls of 0.645–0.805 m without jumping (pressed against the
 * face, her footing is taken from the wall and the step is measured from
 * there), and at 40° refuses one of exactly 0.62 m.
 *
 * ## The 40° rows, 11 Dec 2026
 *
 * After #891 merged, the 40° rows still said she walked onto 0.645 and
 * 0.665 m walls at every frame rate. She had not: aslant, she slides along
 * the face, the terrain under her rises along the wall (4 cm by 2.4 m along)
 * and its flat top does not, and she went up where it was 0.604–0.622 m over
 * her floor. So the step is judged where she went up ({@link Rig.climbedStep}),
 * and each such wall is printed with both heights. Proved red the same day,
 * on the same rig (walls 0.3 m half-thick, the terrain round the origin), with
 * `STEP_MARGIN` 0.105 in `CharacterBody.ts`: "12 fps walk 0 deg: CLIMBED
 * WITHOUT A JUMP 0.645 (0.645 where she went up) … 0.725 (0.725 …)", exit 1.
 */
import { Physics } from '../src/physics/Physics.ts';
import {
  BUILDING_STEP_UP,
  GRAVITY,
  HOPPABLE_WALL_HALF_THICKNESSES,
  JUMP_SPEED,
  PLAYER_MAX_SPEED,
  PLAYER_RADIUS,
  PLAYER_SPRINT_MULTIPLIER,
} from '../src/core/constants.ts';
import { JUMP_APEX_HEIGHT } from '../src/entities/Player.ts';
import { DEFAULT_RULES } from '../src/physics/CharacterBody.ts';
import type { Collider } from '../src/physics/Physics.ts';
import { planetRadiusAt, terrainHeight } from '../src/world/terrain.ts';
import { RealPlayer, layTerrainGround } from './realPlayer.mts';
import { altitudeOverTerrain, fromBoxFrame, inBoxFrame, plantBox } from './lib/plantedBox.mts';

const note = (line: string): void => process.stderr.write(`${line}\n`);

/** How far her measured apex may be from `JUMP_APEX_HEIGHT`, metres: her body integrates gravity exactly, so the two are one number. */
const APEX_TOLERANCE = 0.001;
/**
 * **The ceiling a well-timed jump must carry her over, for a wall she must
 * cross `crossing` metres of** — the wall's footprint plus her own width on
 * both sides (`2·(halfThickness + PLAYER_RADIUS)`): never less than
 * {@link CEILING_FLAT}, and falling along {@link CEILING_LINE} for a thick
 * wall, which her body stays over for longer than a thin one. The line is
 * fitted *under* the tallest wall she was measured to get over at 20–120 fps,
 * walking and sprinting, at 0–40°: 1.100 m across a 0.22 m-thick wall, 1.045 m
 * across 0.34 m, 0.879 m across 0.60 m, so it is a lower bound everywhere.
 * Below her apex (`JUMP_APEX_HEIGHT`, 1.2812 m) by design: a jump is timed, not
 * perfect.
 */
const CEILING_FLAT = 1.0;
function CEILING_LINE(crossing: number): number {
  return 1.574 - 0.3 * crossing;
}
function jumpCeiling(crossing: number): number {
  return Math.max(CEILING_FLAT, CEILING_LINE(crossing));
}
const problems: string[] = [];

/** How far either side of the wall's middle the laid ground goes, metres. */
const GROUND_REACH = 12;
/** How far along her path from the wall's middle she starts, metres: room to reach a sprint and take off early. */
const RUN_UP = 8;
/** Her feet no further over the ground than this, metres: she is down on it (stood, they rest 0.013 m over it). */
const ON_FLOOR = 0.05;
/** The wall's length: long enough for a 40° approach, short enough that the planet does not drop from under its ends. */
const WALL_HALF_LENGTH = 7;

/** One world per measurement row: the ground, and a wall swapped in per attempt. */
class Rig {
  readonly physics = new Physics();
  readonly her: RealPlayer;
  private wall: Collider | null = null;
  halfThickness = 0;
  /**
   * The step she took onto the wall in the last {@link attempt}, where she
   * took it: its top over the floor at its face, where she was on the last
   * frame she was still down on that floor. `null` if she never stood over it.
   *
   * The wall's top is flat and the ground under it is not: walking aslant
   * into it, she slides along its face, and 2.4 m along (the 40° rows) the
   * terrain under her had risen 4 cm, so a wall 0.665 m over the floor at
   * its middle was 0.626 m over hers where she went up — her step and its
   * margin, which she is right to take. A wall's height is only a fact
   * about where she stood — **on the floor**, not where her middle came over
   * the wall: that is up to half a metre further along, and on the hills
   * (30 Dec 2026) the ground along this wall falls 9 cm a metre, so a step of
   * 0.63 m was read as 0.69.
   */
  climbedStep: number | null = null;

  constructor() {
    layTerrainGround(this.physics, -GROUND_REACH, GROUND_REACH, -GROUND_REACH, GROUND_REACH, 0.25);
    this.her = new RealPlayer(this.physics, 0, -RUN_UP);
  }

  /**
   * A wall along x through the park's middle, `halfThickness` either side of
   * z = 0, its top `height` over **the floor she stands on at its face** —
   * the ground there is a couple of millimetres under the ground at the
   * wall's middle (the planet curves away), and her step is measured from
   * where she walks, so the wall is too.
   */
  setWall(height: number, halfThickness: number): void {
    if (this.wall) this.physics.remove(this.wall);
    this.halfThickness = halfThickness;
    const face = halfThickness + PLAYER_RADIUS;
    const drop = terrainHeight(0, 0) - terrainHeight(0, -face);
    this.wall = plantBox(this.physics, 0, 0, { halfX: WALL_HALF_LENGTH, halfZ: halfThickness, height: height - drop }, 'wall');
  }

  /** The wall's top over the floor at its face, `x` along it (its own frame). */
  stepAt(x: number): number {
    const wall = this.wall!;
    const face = this.halfThickness + PLAYER_RADIUS;
    const at = fromBoxFrame(wall, x, 0, -face);
    const floor = inBoxFrame(wall, at.x, terrainHeight(at.x, at.z), at.z);
    // flat-ok: both in the wall's own frame, its y the planet's up at its middle — 0.6 degrees off it 2.4 m along, a ten-thousandth of her step
    return wall.halfExtents().y - floor.y;
  }

  /** Where she is across the wall: its own z, so 0 is its middle and `halfThickness` its far face. */
  across(): number {
    const p = this.her.position;
    return inBoxFrame(this.wall!, p.x, p.y, p.z).z;
  }

  /**
   * Runs her at the wall from {@link RUN_UP} m out along a path `angle`
   * degrees off square, at `fps`, jumping (if `jumpAt` is a number) the frame
   * her middle comes within `jumpAt` metres of the wall's middle along z.
   * True if her middle gets past the far face.
   */
  attempt(angleDeg: number, sprint: boolean, fps: number, jumpAt: number | null): boolean {
    const a = (angleDeg * Math.PI) / 180;
    const dirX = Math.sin(a);
    const dirZ = Math.cos(a);
    const her = this.her;
    her.teleportTo(-dirX * RUN_UP, terrainHeight(-dirX * RUN_UP, -dirZ * RUN_UP), -dirZ * RUN_UP, a);
    for (let f = 0; f < 3; f += 1) her.step(1 / fps, 0, 0, false);
    const past = this.halfThickness + PLAYER_RADIUS + 0.05;
    this.climbedStep = null;
    let stoodAt = 0;
    let pressed = false;
    let jumpedFrame = -1;
    // Four seconds: a child holding the stick into a wall holds it.
    const frames = Math.ceil(fps * 4);
    for (let frame = 0; frame < frames; frame += 1) {
      const z = this.across();
      const from = her.position;
      if (altitudeOverTerrain(from.x, from.y, from.z) < ON_FLOOR) stoodAt = inBoxFrame(this.wall!, from.x, from.y, from.z).x;
      const jump = jumpAt !== null && !pressed && z >= -jumpAt;
      if (jump) pressed = true;
      her.step(1 / fps, dirX, dirZ, sprint, jump);
      if (jump && her.insides.body.vUp > 0) jumpedFrame = frame;
      const local = inBoxFrame(this.wall!, her.position.x, her.position.y, her.position.z);
      if (this.climbedStep === null && local.z > -this.halfThickness) this.climbedStep = this.stepAt(stoodAt);
      // Round the end is not over: slid along the face to the end, she has
      // gone round it.
      if (Math.abs(local.x) > WALL_HALF_LENGTH - PLAYER_RADIUS) return false;
      if (local.z > past) return true;
      // Back on the near side's ground after the jump, short of the wall: over.
      if (jumpedFrame >= 0 && frame > jumpedFrame + 2 && !her.insides.airborne && this.across() < -this.halfThickness) {
        const standingOnWall = her.insides.body.ground?.handle === this.wall?.handle;
        if (!standingOnWall) return false;
      }
    }
    return false;
  }
}


// ---------------------------------------------------------------- 1. the apex

note('check:hop-clearance — what she walks up and what her jump carries her over (the real Player, on her body)');
note('');
note(`JUMP_APEX_HEIGHT (algebraic) ${JUMP_APEX_HEIGHT.toFixed(4)} m, which her body's peak must match to ${APEX_TOLERANCE} m`);
{
  const rig = new Rig();
  rig.setWall(0.05, 0.05);
  for (const fps of [12, 20, 30, 60, 90, 120, 144]) {
    const her = rig.her;
    her.teleportTo(0, terrainHeight(0, -6), -6);
    // Settled to her skin first (a body stood on the floor rises to it over a
    // couple of seconds), so the take-off height is the one she jumps from.
    for (let f = 0; f < fps * 3; f += 1) her.step(1 / fps, 0, 0, false);
    const start = planetRadiusAt(her.position.x, her.position.y, her.position.z);
    let sampled = 0;
    let apex = 0;
    let airborne = 0;
    for (let frame = 0; frame < fps * 2; frame += 1) {
      her.step(1 / fps, 0, 0, false, frame === 0);
      if (her.insides.airborne) airborne += 1;
      const height = planetRadiusAt(her.position.x, her.position.y, her.position.z) - start;
      sampled = Math.max(sampled, height);
      // Integrated exactly, so on any frame still rising the speed in hand
      // finishes the rise: the true peak, wherever it falls between frames.
      const vUp = her.insides.body.vUp;
      if (her.insides.airborne && vUp >= 0) apex = Math.max(apex, height + (vUp * vUp) / (2 * GRAVITY));
    }
    const off = Math.abs(apex - JUMP_APEX_HEIGHT);
    const bad = !(airborne > 3) || !(off <= APEX_TOLERANCE);
    if (bad) problems.push(`the apex at ${fps} fps is ${apex.toFixed(4)} m (${airborne} frames in the air), ${off.toFixed(4)} m from JUMP_APEX_HEIGHT ${JUMP_APEX_HEIGHT.toFixed(4)}`);
    note(`  ${String(fps).padStart(3)} fps: apex ${apex.toFixed(4)} m (highest frame ${sampled.toFixed(4)} m), ${airborne} frames in the air${bad ? '   <-- FAILED' : ''}`);
  }
}

// ---------------------------------------------------------------- 2. the step

const FRAME_RATES = [12, 30, 60] as const;
const GAITS = [false, true] as const;
const ANGLES = [0, 40] as const;
/** How far over her step a wall she walks onto may be: an edge of exactly the step must not be a coin toss, and no more than that. */
const STEP_ALLOWANCE = 0.02;
/** The walls walked at: up to her step, every one must be climbed; over it and the allowance, none. Scanned, not bisected — nothing promises the answer is monotone. */
const STEP_SCAN = [
  ...[0.3, 0.45, 0.55, 0.6, BUILDING_STEP_UP],
  ...Array.from({ length: Math.round((1.2 - (BUILDING_STEP_UP + STEP_ALLOWANCE)) / 0.02) + 1 }, (_, i) => BUILDING_STEP_UP + STEP_ALLOWANCE + 0.005 + i * 0.02),
];

note('');
note(
  `The step — walking at a wall, no jump, 4 s of stick (her step ${DEFAULT_RULES.stepHeight} m): every wall up to ` +
    `${BUILDING_STEP_UP} m climbed and gone over, none from ${(BUILDING_STEP_UP + STEP_ALLOWANCE).toFixed(2)} m to 1.2 m:`,
);
let stepRows = 0;
let stepBad = 0;
for (const fps of FRAME_RATES) {
  for (const sprint of GAITS) {
    for (const angle of ANGLES) {
      const rig = new Rig();
      const refused: string[] = [];
      const climbed: string[] = [];
      /** Over her step at the wall's middle, and within it where she went up ({@link Rig.climbedStep}). */
      const along: string[] = [];
      for (const h of STEP_SCAN) {
        rig.setWall(h, 0.3);
        const over = rig.attempt(angle, sprint, fps, null);
        if (h <= BUILDING_STEP_UP && !over) refused.push(h.toFixed(3));
        if (h > BUILDING_STEP_UP + STEP_ALLOWANCE && over) {
          const step = rig.climbedStep ?? h;
          const told = `${h.toFixed(3)} (${step.toFixed(3)} where she went up)`;
          if (step > BUILDING_STEP_UP + STEP_ALLOWANCE) climbed.push(told);
          else along.push(told);
        }
      }
      stepRows += 1;
      const bad = refused.length > 0 || climbed.length > 0;
      if (bad) {
        stepBad += 1;
        if (refused.length > 0) problems.push(`${fps} fps ${sprint ? 'sprinting' : 'walking'} at ${angle} deg she does not walk onto a wall of ${refused.join(', ')} m — within her ${BUILDING_STEP_UP} m step`);
        if (climbed.length > 0) problems.push(`${fps} fps ${sprint ? 'sprinting' : 'walking'} at ${angle} deg she walks onto a wall of ${climbed.join(', ')} m without jumping — over her step`);
      }
      note(
        `  ${String(fps).padStart(3)} fps ${sprint ? 'sprint' : 'walk  '} ${String(angle).padStart(2)} deg: ` +
          `${refused.length > 0 ? `REFUSED ${refused.join(' ')}` : 'every step climbed'}; ` +
          `${climbed.length > 0 ? `CLIMBED WITHOUT A JUMP ${climbed.join(' ')}` : 'nothing taller'}${bad ? '   <-- FAILED' : ''}`,
      );
      if (along.length > 0) {
        note(`        walked along its face to where it is her step, and up: ${along.join(', ')}`);
      }
    }
  }
}

// ---------------------------------------------------------------- 3. the jump

const PARK_HALF_THICKNESSES: readonly number[] = HOPPABLE_WALL_HALF_THICKNESSES;
const SWEPT_HALF_THICKNESSES = [...new Set([0.15, ...PARK_HALF_THICKNESSES, 0.6])].sort((a, b) => a - b);
/** Take-off offsets either side of the one that puts her apex over the wall's middle, metres. */
const TIMINGS = [0, -0.2, 0.2, -0.4, 0.4, -0.6, 0.6] as const;
/** The walls jumped at, from her step up to the jump's ceiling (scanned: nothing promises monotone). */
const JUMP_SCAN_STEP = 0.02;

interface Row {
  halfThickness: number;
  fps: number;
  sprint: boolean;
  angle: number;
  /** The jump's ceiling for this thickness ({@link jumpCeiling}). */
  promised: number;
  /** Walls up to that ceiling she could not get over. */
  refused: number[];
}
const rows: Row[] = [];
note('');
note(
  `The jump — every wall from her step to the jump's ceiling (the taller of ${CEILING_FLAT} m ` +
    `and the line for the crossing), at ${JUMP_SCAN_STEP * 100} cm, must be jumped:`,
);
for (const halfThickness of SWEPT_HALF_THICKNESSES) {
  for (const fps of FRAME_RATES) {
    for (const sprint of GAITS) {
      for (const angle of ANGLES) {
        const rig = new Rig();
        const speed = PLAYER_MAX_SPEED * (sprint ? PLAYER_SPRINT_MULTIPLIER : 1);
        // Her apex over the wall's middle: up for JUMP_SPEED / GRAVITY seconds,
        // across at her speed's square-on part.
        const ideal = speed * Math.cos((angle * Math.PI) / 180) * (JUMP_SPEED / GRAVITY);
        const promised = jumpCeiling(2 * (halfThickness + PLAYER_RADIUS));
        const refused: number[] = [];
        for (let h = BUILDING_STEP_UP + JUMP_SCAN_STEP; h <= promised + 1e-9; h += JUMP_SCAN_STEP) {
          rig.setWall(h, halfThickness);
          if (!TIMINGS.some((t) => rig.attempt(angle, sprint, fps, ideal + t))) refused.push(h);
        }
        // And the promise itself, exactly.
        rig.setWall(promised, halfThickness);
        if (!TIMINGS.some((t) => rig.attempt(angle, sprint, fps, ideal + t))) refused.push(promised);
        rows.push({ halfThickness, fps, sprint, angle, promised, refused });
        note(
          `  half ${halfThickness.toFixed(2)} ${String(fps).padStart(3)} fps ${sprint ? 'sprint' : 'walk  '} ${String(angle).padStart(2)} deg: ` +
            `up to ${promised.toFixed(3)} m ${refused.length === 0 ? 'all jumped' : `REFUSED ${refused.map((h) => h.toFixed(2)).join(' ')}   <-- FAILED`}`,
        );
      }
    }
  }
}

// How tall a wall a jump gets her onto: measured, not asserted. Her body steps
// up as well as jumps, so a jump that brings her feet within a step of a top,
// pressed against its face, stands her on it (`CharacterBody`: the step's
// check holds only from a floor she walked from, and a jump leaves that
// behind). Said every run so the number is in front of whoever reads this.
note('');
for (const sprint of GAITS) {
  const rig = new Rig();
  let tallestOver = 0;
  for (let h = 1.0; h <= 3.0 + 1e-9; h += 0.1) {
    rig.setWall(h, 0.3);
    const speed = PLAYER_MAX_SPEED * (sprint ? PLAYER_SPRINT_MULTIPLIER : 1);
    if (TIMINGS.some((t) => rig.attempt(0, sprint, 60, speed * (JUMP_SPEED / GRAVITY) + t))) tallestOver = h;
  }
  note(`  (not asserted) the tallest wall 0.6 m thick a ${sprint ? 'sprinting' : 'walking'} jump gets her over, square on at 60 fps: ${tallestOver.toFixed(1)} m (to 0.1 m, up to 3 m)`);
}

// ---------------------------------------------------------------- what can fail, from the jump

for (const r of rows) {
  if (r.refused.length === 0) continue;
  problems.push(
    `half=${r.halfThickness.toFixed(2)} ${r.fps}fps ${r.sprint ? 'sprint' : 'walk'} angle=${r.angle}: the jump ceiling promises a hop ` +
      `over ${r.promised.toFixed(3)} m but no well-timed jump got her over ${r.refused.map((h) => h.toFixed(2)).join(', ')} m`,
  );
}

if (problems.length > 0) {
  note('');
  note(`${problems.length} problem(s):`);
  for (const p of problems) note(`  - ${p}`);
  note('');
  note('check:hop-clearance FAILED');
  process.exitCode = 1;
} else {
  note('');
  note(
    `OK, and what that covers:\n` +
      `  - her apex is JUMP_APEX_HEIGHT ${JUMP_APEX_HEIGHT.toFixed(4)} m to within ${APEX_TOLERANCE} m at 12-144 fps\n` +
      `  - over ${stepRows} walks (12-60 fps, walking and sprinting, square on and at 40 deg) she climbs every wall up to her ` +
      `${BUILDING_STEP_UP} m step and none from ${(BUILDING_STEP_UP + STEP_ALLOWANCE).toFixed(2)} m to 1.2 m: no auto-hop\n` +
      `  - over ${rows.length} rows a well-timed jump gets her over every wall up to the jump's ceiling\n` +
      `  - NOT covered: the park's own walls and what a child can reach in the park — check:solids and the procgen invariants`,
  );
}
