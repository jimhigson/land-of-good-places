/**
 * **A hop is the same hop everywhere in the park.**
 *
 * The one assertion this file exists for: a child's jump must carry her the
 * same real height, go the way the ground's own up goes, and land her back
 * where she took off, at the middle of the park and at its rim alike. Nothing
 * about how high she jumps may depend on how far she stands from the origin.
 *
 * ## Why it asserts a quantity and not a success
 *
 * "She jumps, she clears the wall, she lands" could not fail: `Player`'s
 * integration lands her on whatever surface it sampled, however wrong the
 * frame is, and a hop 10–30 % short still clears most things. So every clause
 * reads a number off the simulation and compares it with the same number at the
 * park's origin, where the sphere contributes nothing and the radial and world-`y`
 * forms agree exactly. The origin is the control: if the rim disagrees with it,
 * the frame is leaking.
 *
 * ## The instrument
 *
 * `scripts/playerSim.mts` — the one copy of `Player.update`'s integration,
 * driving the real `CollisionWorld` over the real `terrainHeight`. Three sets
 * of hops:
 *
 * - **The planet, out to 45.5°**, on a world with no park edge: 0, 40, 80, 120
 *   and 157 m from the origin, five bearings each. The park's edge is nearer
 *   than that today (60–105 m on the canonical park), but the sphere goes on,
 *   and a radial fault is four times as visible at 45° as at 25°.
 * - **The park's own rim**, with its real play bounds and leash: 3 m inside
 *   the edge on eight bearings. This is where a child is.
 * - **A deck at the rim**, a walk surface 3 m over the grass: the same hop off
 *   something that is not the terrain.
 *
 * ## Proved red
 *
 * On main b4b8b4be (gravity along world `y`, no sideways half), see
 * `HANDOFF-sphere-locomotion.md` for the full transcript:
 * apex 1.2267 m at the origin and **0.8616 m at 157 m**; sideways excursion
 * **0** everywhere (wanted `apex · sin θ`, 0.8754 m at 157 m). Every mutation of
 * `entities/movement/gravity.ts` in that file's table turns this red too.
 *
 * Run: `pnpm run check:radial-hop`
 */
import { CollisionWorld } from '../src/world/Collision.ts';
import { GARDEN_PLAY_BOUNDARY, edgeRadiusAt, type ParkBoundary } from '../src/world/boundary.ts';
import { planetRadiusAt, terrainHeight } from '../src/world/terrain.ts';
import { JUMP_SPEED, SimPlayer } from './playerSim.mts';

const DT = 1 / 60;
const FRAMES = 200;

/** Distances from the park's origin, on the planet with no park edge. */
const RADII = [0, 40, 80, 120, 157] as const;
/** Several bearings, because the wave field is not radially symmetric. */
const BEARINGS = [0, Math.PI / 3, (2 * Math.PI) / 3, Math.PI, (4 * Math.PI) / 3] as const;
/** The park's own rim: this far inside its edge, on eight bearings. */
const RIM_INSET = 3;
const RIM_BEARINGS = 8;
/** The deck: a walk surface this high over the grass. */
const DECK_HEIGHT = 3;

/** A world with no park edge, so the planet can be measured past it with no leash. */
const BOUNDLESS: ParkBoundary = {
  contains: () => true,
  distanceToEdge: () => 1e6,
  area: Infinity,
  perimeter: Infinity,
  maxRadius: 1e6,
  extent: { minX: -1e6, maxX: 1e6, minZ: -1e6, maxZ: 1e6 },
  outline: () => [],
};

interface Hop {
  /** Highest radial altitude above her take-off ground, in metres. */
  apex: number;
  /** How far she settled from where she took off, in metres. */
  drift: number;
  /**
   * The furthest her body got from her take-off column — the **positive**
   * proof the hop is radial: `apex · sin θ` along the up, exactly 0 along
   * world `+Y` because her `x, z` never change. The apex clause alone cannot
   * tell the frames apart: it goes to `apex · cos θ`, a smaller number in the
   * same place, and a reader could talk themselves into a tolerance.
   */
  lateral: number;
  /** Frames spent off the ground. */
  airborneFrames: number;
  /** `sin θ` of the up where she took off: her distance from the planet's axis over her radius. */
  sinLean: number;
}

function hopAt(x: number, z: number, bounds: ParkBoundary, raise = 0): Hop {
  const collision = new CollisionWorld();
  collision.setPlayBounds(bounds);
  const player = new SimPlayer(collision, { ground: (px, pz) => terrainHeight(px, pz) + raise });
  player.placeOnGround(x, z);

  const startX = player.position.x;
  const startZ = player.position.z;
  // Her take-off ground as a radius from the planet's centre: every altitude
  // below is against this one fixed datum, so the instrument never asks "what
  // is the ground under her now", the question that is hard to get right
  // mid-hop.
  const startRadius = planetRadiusAt(startX, player.groundY, startZ);
  const sinLean = Math.hypot(startX, startZ) / startRadius;

  // Take off: exactly what `Player` sets on a jump.
  player.verticalVelocity = JUMP_SPEED;
  player.airborne = true;

  let apex = 0;
  let lateral = 0;
  let airborneFrames = 0;
  // **Read the drift where she settles, not at the instant of impact**: the
  // landing's sideways give-back rides the next frame's step. Five frames so a
  // future multi-frame settle would still be seen.
  let settleFrames = -1;
  for (let frame = 0; frame < FRAMES; frame += 1) {
    player.step(DT, 0, 0, false);
    if (player.airborne) airborneFrames += 1;
    // Measured off the position the game would draw her at, not echoed back
    // from `hopClearance`.
    const altitude = planetRadiusAt(player.position.x, player.position.y, player.position.z) - startRadius;
    if (altitude > apex) apex = altitude;
    const across = Math.hypot(player.position.x - startX, player.position.z - startZ);
    if (across > lateral) lateral = across;
    if (!player.airborne && frame > 2) {
      settleFrames = settleFrames < 0 ? 0 : settleFrames + 1;
      if (settleFrames >= 5) break;
    }
  }

  return { apex, drift: Math.hypot(player.position.x - startX, player.position.z - startZ), lateral, airborneFrames, sinLean };
}

let failed = false;
const note = (line: string): void => process.stderr.write(`${line}\n`);

note('check:radial-hop — a hop is the same hop everywhere in the park');
note('');

// The control: the park's origin, where the ground is tangent to horizontal
// and the radial frame and world +Y are the same direction to the last decimal.
const control = hopAt(0, 0, BOUNDLESS);
note(`CONTROL (park origin, 0.0 deg of lean): apex ${control.apex.toFixed(4)} m, drift ${control.drift.toFixed(4)} m, ${control.airborneFrames} frames airborne.`);
if (!(control.apex > 1.0)) {
  note('CONTROL FAILED: she did not leave the ground. Nothing below means anything.');
  failed = true;
}
if (control.airborneFrames < 10) {
  note(`CONTROL FAILED: only ${control.airborneFrames} frames airborne — the hop is not being simulated.`);
  failed = true;
}
note('');

// How far the apex may differ from the control's: the sampled peak moves a
// little with the wave field under her, never with how far out she stands.
const APEX_TOLERANCE = 0.06;
// She must settle on the column she took off from. #621 saw 0.0319 m at 157 m
// with the landing's give-back taken out, so 0.01 has been seen to fire.
const DRIFT_TOLERANCE = 0.01;
// How far the sideways excursion may be from `apex · sin θ`. A hop that does
// not move sideways is out by 0.875 m at 157 m and 0.39 m at the park's rim.
const LATERAL_TOLERANCE = 0.02;

let worstApex = 0;
let worstDrift = 0;
let worstLateral = 0;
let measured = 0;

function judge(label: string, x: number, z: number, bounds: ParkBoundary, raise: number, always: boolean): void {
  const d = Math.hypot(x, z);
  const hop = hopAt(x, z, bounds, raise);
  // The up where she stood, not `d / R`: a deck 3 m up leans a little less.
  const sinLean = hop.sinLean;
  const lean = (Math.asin(sinLean) * 180) / Math.PI;
  measured += 1;
  const apexError = Math.abs(hop.apex - control.apex);
  // The sideways travel a hop along the local up must make.
  const expectedLateral = hop.apex * sinLean;
  const lateralError = Math.abs(hop.lateral - expectedLateral);
  worstApex = Math.max(worstApex, apexError);
  worstDrift = Math.max(worstDrift, hop.drift);
  worstLateral = Math.max(worstLateral, lateralError);
  const bad = apexError > APEX_TOLERANCE || hop.drift > DRIFT_TOLERANCE || lateralError > LATERAL_TOLERANCE;
  if (bad) failed = true;
  if (bad || always) {
    note(
      `  ${label} d=${d.toFixed(1).padStart(5)} m (lean ${lean.toFixed(1).padStart(4)} deg): ` +
        `apex ${hop.apex.toFixed(4)} m (${(hop.apex - control.apex).toFixed(4)} vs origin), ` +
        `across ${hop.lateral.toFixed(4)} m (wanted ${expectedLateral.toFixed(4)}, out by ${lateralError.toFixed(4)}), ` +
        `drift ${hop.drift.toFixed(4)} m` +
        (bad ? '   <-- FAILED' : ''),
    );
  }
}

note('The planet, no park edge:');
for (const d of RADII) {
  for (const bearing of BEARINGS) {
    if (d === 0 && bearing !== 0) continue;
    judge(`planet  bearing ${((bearing * 180) / Math.PI).toFixed(0).padStart(3)}`, Math.cos(bearing) * d, Math.sin(bearing) * d, BOUNDLESS, 0, bearing === 0);
  }
}
note('');
note(`The park's own rim, ${RIM_INSET} m inside its edge, with its real bounds:`);
for (let i = 0; i < RIM_BEARINGS; i += 1) {
  const bearing = (i / RIM_BEARINGS) * Math.PI * 2;
  const d = edgeRadiusAt(GARDEN_PLAY_BOUNDARY, bearing) - RIM_INSET;
  judge(`rim     bearing ${((bearing * 180) / Math.PI).toFixed(0).padStart(3)}`, Math.cos(bearing) * d, Math.sin(bearing) * d, GARDEN_PLAY_BOUNDARY, 0, true);
}
note('');
note(`A deck ${DECK_HEIGHT} m over the grass, at the planet's radii:`);
for (const d of RADII) judge('deck    bearing   0', d, 0, BOUNDLESS, DECK_HEIGHT, true);

note('');
note(
  `Measured ${measured} hops. Worst apex error ${worstApex.toFixed(4)} m (tolerance ${APEX_TOLERANCE}); ` +
    `worst landing drift ${worstDrift.toFixed(4)} m (tolerance ${DRIFT_TOLERANCE}); ` +
    `worst sideways error ${worstLateral.toFixed(4)} m (tolerance ${LATERAL_TOLERANCE}).`,
);
// What is still not covered, on every run: a green line must not imply cover
// this file does not give.
note('');
note(
  'What this check does NOT cover: a hop that meets a solid on the way (a wall, a ' +
    'ceiling, a crack) — every hop here is in open air over a smooth surface. Those ' +
    'are check:hop-clearance, check:wall-tunnelling, check:solids and the procgen ' +
    "invariants' business; an NPC's hop is check:npc-hop's.",
);

if (failed) {
  note('');
  note('check:radial-hop FAILED');
}
process.exit(failed ? 1 : 0);
