/**
 * **A child covers the ground she is told she covers, in every direction.**
 *
 * `PLAYER_MAX_SPEED` is metres per second of *real ground*. On the planet the
 * ground leans: 45.5 deg at 157 m from the park's origin. Her body
 * (`CharacterBody.move`) lays her walk onto the ground at its own speed — a
 * walk is metres over the ground, whichever way up leans — and this is the
 * check that it does, measured on the real `Player` walking on her body over
 * the planet's ground (`scripts/realPlayer.mts`), stepping the world each
 * frame as `Game.tick` does.
 *
 * ## What would be wrong, and the direction it would go
 *
 * On the cap the plan (x, z) coordinate of a surface point is `R sin θ` and its
 * arc from the pole is `R θ`, so `d(plan)/d(arc) = cos θ`. A walk asked for in
 * plan metres where ground metres were meant covers `1 / cos θ` too much ground
 * walking outward — **1.43x at the rim** — and exactly the right amount walking
 * sideways, where plan and ground agree. A walk laid flat and not rescaled
 * (only its part along the ground kept) covers `cos θ` too little outward. Either
 * shows up radially and not tangentially, which is what makes this measurable
 * rather than a uniform fudge.
 *
 * ## Two controls, and why each is here
 *
 * 1. **The park's origin.** No lean, so every bearing must read 1.000. If it
 *    does not, the arc measurement is wrong and nothing below means anything.
 * 2. **Tangential at every radius.** The plan does not compress tangentially,
 *    so this must read 1.000 out at the rim too. Without it, an arc measurement
 *    that were simply inflated everywhere — by the wave field, say — would look
 *    exactly like the radial bug.
 *
 * A bare world holds no ground of its own, so each walk lays the planet's
 * (`layTerrainGround`) over the strip she walks. Its rows at the canonical
 * park's rim keep the old gate on her distance to the play boundary: the
 * boundary is a built wall now, absent from a bare world, but a row that comes
 * within the margin is still reported rather than asserted.
 *
 * ## Proved red
 *
 * On main b4b8b4be (the old engine), nothing converted, outward at 157 m read
 * **1.5824**; see `HANDOFF-sphere-locomotion.md`. On her body (#891, 8 Dec
 * 2026), with `CharacterBody.move`'s rescale taken out (the walk laid onto the
 * ground and kept at its laid length): outward at 157 m **0.2357**, inward
 * 0.2514, outward at 80 m 0.9146, outward 20 m inside the canonical park's
 * edge 0.92–0.94 — and the controls held, origin 0.998–0.999 and tangential
 * 0.9988 at 157 m. Worst radial error 0.7643 against 0.02; exit 1.
 *
 * Run: `pnpm run check:walk-metric`
 */
import { Vector3 } from 'three';
import { CollisionWorld } from '../src/world/Collision.ts';
import { GARDEN_PLAY_BOUNDARY, edgeRadiusAt, type ParkBoundary } from '../src/world/boundary.ts';
import { Geo } from '../src/world/geo/Geo.ts';
import { dropToGround } from '../src/world/geo/ground.ts';
import { PLAYER_MAX_SPEED } from '../src/core/constants.ts';
import { RealPlayer, layTerrainGround } from './realPlayer.mts';

const DT = 1 / 60;
/** Long enough to be well past `approach`'s ramp, short enough not to wander far. */
const SETTLE_FRAMES = 60;
const MEASURE_FRAMES = 60;

const RADII = [0, 40, 80, 120, 157] as const;
/** The park's own rows start this far inside its edge, on these bearings. */
const RIM_INSET = 20;
const RIM_BEARINGS = [0, Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4] as const;

/** A world with no park edge: the planet measured past it, with no leash. */
const BOUNDLESS: ParkBoundary = {
  contains: () => true,
  distanceToEdge: () => 1e6,
  area: Infinity,
  perimeter: Infinity,
  maxRadius: 1e6,
  extent: { minX: -1e6, maxX: 1e6, minZ: -1e6, maxZ: 1e6 },
  outline: () => [],
};

const _a = new Geo();
const _b = new Geo();

/**
 * How far she really walked over the ground, in metres — the arc along the
 * surface between successive ground points, not the chart distance and not the
 * straight line through the air.
 */
function walkRun(startX: number, startZ: number, dirX: number, dirZ: number, bounds: ParkBoundary): {
  real: number;
  intended: number;
  minEdge: number;
} {
  const collision = new CollisionWorld();
  collision.setPlayBounds(bounds);
  // The strip she walks, and a margin: the settle and the measure together are
  // under 15 m at walking speed.
  const reach = 25;
  const endX = startX + dirX * reach;
  const endZ = startZ + dirZ * reach;
  layTerrainGround(collision, Math.min(startX, endX) - 3, Math.max(startX, endX) + 3, Math.min(startZ, endZ) - 3, Math.max(startZ, endZ) + 3, 0.25);
  const player = new RealPlayer(collision, startX, startZ);

  for (let f = 0; f < SETTLE_FRAMES; f += 1) player.step(DT, dirX, dirZ, false);

  let real = 0;
  let minEdge = Infinity;
  const previous = new Vector3().copy(player.position);
  for (let f = 0; f < MEASURE_FRAMES; f += 1) {
    player.step(DT, dirX, dirZ, false);
    dropToGround(_a.setFromWorldVector(previous));
    dropToGround(_b.setFromWorldVector(player.position));
    real += _a.arcTo(_b);
    // The park's edge is not a circle, so this asks the boundary for its own
    // radius on her bearing rather than assuming one.
    const bearing = Math.atan2(player.position.z, player.position.x);
    const here = Math.hypot(player.position.x, player.position.z);
    minEdge = Math.min(minEdge, bounds === BOUNDLESS ? Infinity : edgeRadiusAt(bounds, bearing) - here);
    previous.copy(player.position);
  }
  return { real, intended: PLAYER_MAX_SPEED * MEASURE_FRAMES * DT, minEdge };
}

let failed = false;
const note = (line: string): void => process.stderr.write(`${line}\n`);

note('check:walk-metric — a child covers the ground she is told she covers');
note('');

/** How far from 1.000 the covered/intended ratio may sit. */
const TOLERANCE = 0.02;
/** She must stay this far inside the play bounds, or the leash is what is being measured. */
const EDGE_MARGIN = 5;

let worstRadial = 0;
let worstTangential = 0;
let leashed = false;

function row(label: string, startX: number, startZ: number, dirX: number, dirZ: number, bounds: ParkBoundary, tangential: boolean): void {
  const d = Math.hypot(startX, startZ);
  const { real, intended, minEdge } = walkRun(startX, startZ, dirX, dirZ, bounds);
  const ratio = real / intended;
  const error = Math.abs(ratio - 1);
  if (minEdge < EDGE_MARGIN) {
    leashed = true;
    note(`  ${label}: came within ${minEdge.toFixed(2)} m of the play boundary — the leash may be what this row measured. NOT ASSERTED.`);
    return;
  }
  if (tangential) worstTangential = Math.max(worstTangential, error);
  else worstRadial = Math.max(worstRadial, error);
  const bad = error > TOLERANCE;
  if (bad) failed = true;
  const lean = ((Math.asin(Math.min(1, d / 220)) * 180) / Math.PI).toFixed(1);
  note(
    `  ${label} d=${d.toFixed(1).padStart(5)} m (lean ${lean.padStart(4)} deg): ` +
      `covered ${real.toFixed(3)} m for ${intended.toFixed(3)} m asked — ratio ${ratio.toFixed(4)}${bad ? '   <-- FAILED' : ''}`,
  );
}

note('The real Player on her body, on the planet with no park edge (outward is +x from (d, 0), tangential +z):');
for (const d of RADII) {
  row('outward   ', d, 0, 1, 0, BOUNDLESS, false);
  if (d === 0) {
    // The control's other bearings: no lean, so every way must read 1.000.
    row('origin +z ', 0, 0, 0, 1, BOUNDLESS, true);
    row('origin -x ', 0, 0, -1, 0, BOUNDLESS, true);
    continue;
  }
  row('inward    ', d, 0, -1, 0, BOUNDLESS, false);
  row('tangential', d, 0, 0, 1, BOUNDLESS, true);
}
note('');
note(`The canonical park, from ${RIM_INSET} m inside its edge, with its real bounds:`);
for (const bearing of RIM_BEARINGS) {
  const d = edgeRadiusAt(GARDEN_PLAY_BOUNDARY, bearing) - RIM_INSET;
  const ox = Math.cos(bearing);
  const oz = Math.sin(bearing);
  const deg = ((bearing * 180) / Math.PI).toFixed(0).padStart(3);
  row(`bearing ${deg} outward   `, ox * d, oz * d, ox, oz, GARDEN_PLAY_BOUNDARY, false);
  row(`bearing ${deg} inward    `, ox * d, oz * d, -ox, -oz, GARDEN_PLAY_BOUNDARY, false);
  row(`bearing ${deg} tangential`, ox * d, oz * d, -oz, ox, GARDEN_PLAY_BOUNDARY, true);
}

note('');
note(
  `Worst radial error ${worstRadial.toFixed(4)}, worst tangential error ` +
    `${worstTangential.toFixed(4)} (tolerance ${TOLERANCE}). ` +
    `The tangential column is the control: the chart does not compress ` +
    `tangentially, so it must read 1.0000 at every radius, and an arc ` +
    `measurement that were simply inflated would fail it too.`,
);
if (leashed) {
  note('');
  note(
    'At least one row was skipped for coming inside the play boundary margin. ' +
      'That is the instrument refusing to report the soft leash as a walking ' +
      'speed, which is a mistake eng/radial-collide made and could not see.',
  );
}
if (failed) {
  note('');
  note('check:walk-metric FAILED');
}
process.exit(failed ? 1 : 0);
