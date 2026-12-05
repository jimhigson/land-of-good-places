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
 * driving the real `CollisionWorld` over the real `terrainHeight` — and the
 * real `Player` itself (`scripts/realPlayer.mts`), because a copy kept in step
 * by hand is exactly what cannot see `Player.ts` drift. Three sets of hops by
 * the copy, then the real Player's, then three clauses from #842's review
 * (each below, where it is measured):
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
import { Vector3 } from 'three';
import { CollisionWorld } from '../src/world/Collision.ts';
import { GARDEN_PLAY_BOUNDARY, edgeRadiusAt, type ParkBoundary } from '../src/world/boundary.ts';
import { planetRadiusAt, terrainHeight, yAtRadius } from '../src/world/terrain.ts';
import { GROUND_SPHERE_RADIUS } from '../src/core/constants.ts';
import { JUMP_SPEED, SimPlayer } from './playerSim.mts';
import { RealPlayer } from './realPlayer.mts';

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

// ---------------------------------------------------------------------------
// The real `Player`, not the copy (#842's review).
// ---------------------------------------------------------------------------
// Everything above drives `SimPlayer`, a hand copy of `Player.update`. With
// `Player.ts` alone broken three ways — the rise without `riseInColumn`, the
// take-off frame's sideways half not held, the walk read back without
// `realStep` — all of it stayed green. So the child's own `update` hops here
// too, against the same tolerances and its own control at the origin.

/** A standing hop by the real `Player`, measured exactly as {@link hopAt} measures the copy. */
function realHopAt(x: number, z: number, dt = DT): Hop {
  const collision = new CollisionWorld();
  collision.setPlayBounds(BOUNDLESS);
  const her = new RealPlayer(collision, x, z);
  for (let f = 0; f < 10; f += 1) her.step(dt, 0, 0, false);
  const startX = her.position.x;
  const startZ = her.position.z;
  const startRadius = planetRadiusAt(startX, her.insides.groundHeight, startZ);
  const sinLean = Math.hypot(startX, startZ) / startRadius;
  let apex = 0;
  let lateral = 0;
  let airborneFrames = 0;
  let settleFrames = -1;
  for (let frame = 0; frame < FRAMES; frame += 1) {
    her.step(dt, 0, 0, false, frame === 0);
    if (her.insides.airborne) airborneFrames += 1;
    apex = Math.max(apex, planetRadiusAt(her.position.x, her.position.y, her.position.z) - startRadius);
    lateral = Math.max(lateral, Math.hypot(her.position.x - startX, her.position.z - startZ));
    if (!her.insides.airborne && frame > 2) {
      settleFrames = settleFrames < 0 ? 0 : settleFrames + 1;
      if (settleFrames >= 5) break;
    }
  }
  return { apex, drift: Math.hypot(her.position.x - startX, her.position.z - startZ), lateral, airborneFrames, sinLean };
}

note('');
note('The real Player (`Player.update`, not the copy), on the planet with no park edge:');
const realControl = realHopAt(0, 0);
note(`  CONTROL (park origin): apex ${realControl.apex.toFixed(4)} m, drift ${realControl.drift.toFixed(4)} m, ${realControl.airborneFrames} frames airborne.`);
if (!(realControl.apex > 1.0) || realControl.airborneFrames < 10) {
  note('  CONTROL FAILED: the real Player did not hop. Nothing in this section means anything.');
  failed = true;
}
for (const d of RADII) {
  if (d === 0) continue;
  for (const bearing of [0, (2 * Math.PI) / 3]) {
    const hop = realHopAt(Math.cos(bearing) * d, Math.sin(bearing) * d);
    const lean = (Math.asin(hop.sinLean) * 180) / Math.PI;
    const wanted = hop.apex * hop.sinLean;
    const apexError = Math.abs(hop.apex - realControl.apex);
    const lateralError = Math.abs(hop.lateral - wanted);
    worstApex = Math.max(worstApex, apexError);
    worstDrift = Math.max(worstDrift, hop.drift);
    worstLateral = Math.max(worstLateral, lateralError);
    measured += 1;
    const bad = apexError > APEX_TOLERANCE || hop.drift > DRIFT_TOLERANCE || lateralError > LATERAL_TOLERANCE;
    if (bad) failed = true;
    note(
      `  real    bearing ${((bearing * 180) / Math.PI).toFixed(0).padStart(3)} d=${d.toFixed(1).padStart(5)} m (lean ${lean.toFixed(1).padStart(4)} deg): ` +
        `apex ${hop.apex.toFixed(4)} m (${(hop.apex - realControl.apex).toFixed(4)} vs origin), ` +
        `across ${hop.lateral.toFixed(4)} m (wanted ${wanted.toFixed(4)}, out by ${lateralError.toFixed(4)}), drift ${hop.drift.toFixed(4)} m` +
        (bad ? '   <-- FAILED' : ''),
    );
  }
}

// ---------------------------------------------------------------------------
// A fall that goes past a surface is given back onto her radial line.
// ---------------------------------------------------------------------------
// A fall stops at the lower of the ground under her and the ground under
// where the step is taking her (`fallStoppedAt`). A surface higher than both,
// met during the frame, is fallen past: the landing stands her back up on it
// in her column, and the give-back returns that overshoot's sideways half on
// the next step, so she ends on the radial line she fell along. Nothing on
// open ground overshoots any more, so nothing above can see the give-back go:
// in #842's review it was removed from the copy and from `NpcCharacter`, and
// every check stayed green.
//
// So the overshoot is made on purpose. She hops straight up, with the stick
// untouched, so her whole flight is on the radial line through where she took
// off. On the way down, the ground is swapped for a sphere 2 cm under her
// (the stand-in for a top she is carried over mid-fall). The frame's fall
// carries her past it, and she must end on that radial line.
const GIVE_BACK_LEAD = 0.02;
const OFF_LINE_TOLERANCE = 0.005;

/** How far `p` is from the radial line through `t`, in metres. */
function offRadialLine(p: Vector3, t: Vector3): number {
  const ux = t.x;
  const uy = t.y + GROUND_SPHERE_RADIUS;
  const uz = t.z;
  const ul = Math.hypot(ux, uy, uz);
  const qx = p.x;
  const qy = p.y + GROUND_SPHERE_RADIUS;
  const qz = p.z;
  const along = (qx * ux + qy * uy + qz * uz) / ul;
  return Math.hypot(qx - (along * ux) / ul, qy - (along * uy) / ul, qz - (along * uz) / ul);
}

interface OvershootRun {
  offLine: number;
  /** Did the swap happen, and did she land on the swapped ground? Otherwise the row measured nothing. */
  measured: boolean;
}

function overshootRun(who: 'real' | 'copy', x: number, fps: number): OvershootRun {
  const collision = new CollisionWorld();
  collision.setPlayBounds(BOUNDLESS);
  let swapped = -1;
  const ground = (px: number, pz: number): number => (swapped > 0 ? yAtRadius(px, pz, swapped) : terrainHeight(px, pz));
  let position: Vector3;
  let airborne: () => boolean;
  let falling: () => boolean;
  let groundHeight: () => number;
  let step: (jump: boolean) => void;
  if (who === 'real') {
    const her = new RealPlayer(collision, x, 0);
    her.player.groundSampler = (px, pz) => ground(px, pz);
    for (let f = 0; f < 10; f += 1) her.step(1 / fps, 0, 0, false);
    position = her.position;
    airborne = () => her.insides.airborne;
    falling = () => her.insides.verticalVelocity < 0;
    groundHeight = () => her.insides.groundHeight;
    step = (jump) => her.step(1 / fps, 0, 0, false, jump);
  } else {
    const her = new SimPlayer(collision, { ground: (px, pz) => ground(px, pz) });
    her.placeOnGround(x, 0);
    position = her.position;
    airborne = () => her.airborne;
    falling = () => her.verticalVelocity < 0;
    groundHeight = () => her.groundHeight;
    step = (jump) => {
      if (jump) {
        her.verticalVelocity = JUMP_SPEED;
        her.airborne = true;
      }
      her.step(1 / fps, 0, 0, false);
    };
  }
  const takeOff = position.clone();
  const startRadius = planetRadiusAt(takeOff.x, takeOff.y, takeOff.z);
  let settled = -1;
  for (let frame = 0; frame < fps * 3; frame += 1) {
    step(frame === 0);
    const radius = planetRadiusAt(position.x, position.y, position.z);
    if (swapped < 0 && airborne() && falling() && radius - startRadius < 0.5) swapped = radius - GIVE_BACK_LEAD;
    if (swapped > 0 && !airborne()) {
      settled = settled < 0 ? 0 : settled + 1;
      if (settled >= 5) break;
    }
  }
  const onSwapped = swapped > 0 && Math.abs(planetRadiusAt(position.x, groundHeight(), position.z) - swapped) < 0.01;
  return { offLine: offRadialLine(position, takeOff), measured: onSwapped };
}

note('');
note(
  `A fall that goes past a surface is given back: a standing hop, the ground swapped on the way down for a sphere ` +
    `${GIVE_BACK_LEAD} m under her; she must end on her own radial line (within ${OFF_LINE_TOLERANCE} m):`,
);
let worstOffLine = 0;
for (const who of ['real', 'copy'] as const) {
  for (const deg of [0, 15, 26]) {
    const x = GROUND_SPHERE_RADIUS * Math.sin((deg * Math.PI) / 180);
    const cells: string[] = [];
    let bad = false;
    for (const fps of [60, 30, 12]) {
      const run = overshootRun(who, x, fps);
      if (!run.measured) {
        bad = true;
        cells.push(`${fps} fps MEASURED NOTHING (no swap, or not landed on it)`);
        continue;
      }
      if (deg > 0) worstOffLine = Math.max(worstOffLine, run.offLine);
      if (run.offLine > OFF_LINE_TOLERANCE) bad = true;
      cells.push(`${fps} fps ${run.offLine.toFixed(4)} m`);
    }
    if (bad) failed = true;
    note(`  ${who.padEnd(4)} ${String(deg).padStart(2)} deg out${deg === 0 ? ' (control)' : '          '}: off her radial line ${cells.join(', ')}${bad ? '   <-- FAILED' : ''}`);
  }
}

// ---------------------------------------------------------------------------
// A hop landing while she runs outward is stopped at the ground (#842's review).
// ---------------------------------------------------------------------------
// `fallStoppedAt` compares the ground under her with the ground ahead. Read in
// its own column, the same radial ground one step further out stands
// `s · tan θ` lower in `y`, so a hop landing while she ran outward was not
// stopped at it: it overshot and was clamped back up her column, inside her
// radial line. The landing's give-back is how far inside: read off her, at
// the frame she lands, over eight phases of the frame clock.
const OUTWARD_TOLERANCE = 0.005;

function landingGiveBack(who: 'real' | 'copy', fps: number, dir: number, sprint: boolean, phase: number): number {
  const collision = new CollisionWorld();
  collision.setPlayBounds(BOUNDLESS);
  const x = GROUND_SPHERE_RADIUS * Math.sin((26 * Math.PI) / 180) - dir * 8;
  const jumpAt = Math.round(fps * 0.6) + phase;
  if (who === 'real') {
    const her = new RealPlayer(collision, x, 0);
    for (let frame = 0; frame < fps * 3; frame += 1) {
      const wasAirborne = her.insides.airborne;
      her.step(1 / fps, dir, 0, sprint, frame === jumpAt);
      if (wasAirborne && !her.insides.airborne) return Math.hypot(her.insides.heldSideways.x, her.insides.heldSideways.z);
    }
    return Number.NaN;
  }
  const her = new SimPlayer(collision, { ground: (px, pz) => terrainHeight(px, pz) });
  her.placeOnGround(x, 0);
  const held = (her as unknown as { heldSideways: Vector3 }).heldSideways;
  for (let frame = 0; frame < fps * 3; frame += 1) {
    const wasAirborne = her.airborne;
    if (frame === jumpAt) {
      her.verticalVelocity = JUMP_SPEED;
      her.airborne = true;
    }
    her.step(1 / fps, dir, 0, sprint);
    if ((wasAirborne || frame === jumpAt) && !her.airborne) return Math.hypot(held.x, held.z);
  }
  return Number.NaN;
}

note('');
note(`A hop landing while she runs, 26 deg out: how far inside her radial line the landing left her (within ${OUTWARD_TOLERANCE} m):`);
let worstOutward = 0;
for (const who of ['real', 'copy'] as const) {
  for (const [label, dir] of [['outward', 1], ['inward ', -1]] as const) {
    for (const sprint of [true, false]) {
      const cells: string[] = [];
      let bad = false;
      for (const fps of [60, 30, 12]) {
        let worst = 0;
        for (let phase = 0; phase < 8; phase += 1) {
          const giveBack = landingGiveBack(who, fps, dir, sprint, phase);
          if (!Number.isFinite(giveBack)) {
            bad = true;
            worst = Number.NaN;
            break;
          }
          worst = Math.max(worst, giveBack);
        }
        if (!(worst <= OUTWARD_TOLERANCE)) bad = true;
        if (Number.isFinite(worst)) worstOutward = Math.max(worstOutward, worst);
        cells.push(`${fps} fps ${Number.isFinite(worst) ? worst.toFixed(4) : 'NEVER LANDED'}`);
      }
      if (bad) failed = true;
      note(`  ${who.padEnd(4)} ${label} ${sprint ? 'sprint' : 'walk  '}: ${cells.join(', ')}${bad ? '   <-- FAILED' : ''}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Landing on a solid's top while running inward keeps her speed (#842's review).
// ---------------------------------------------------------------------------
// One piece of a step nearer the middle of the park, a solid's real top stands
// `s · tan θ` higher in `y`. Resolved at the height she had in the column
// before (`resolveMovement` without `carry`), it went solid with her inside
// it, and the pinch guard refused the step: a landing on a box top running
// inward stopped her dead at 30 fps and below. A 5 m box with a 0.6 m real
// top, a real Player running at it inward, the jump pressed at nine distances
// from its face; every landing on the top must keep 90 % of her speed.
// And main's older form of the same fault: standing on that top 28.5 deg out
// and walking inward at 12 fps, she never got off.
const KEPT_SPEED = 0.9;

note('');
note(`Landing on a box top running inward (5 m box, 0.6 m real top), the real Player: speed kept on the landing frame (at least ${KEPT_SPEED}):`);
let worstKept = Infinity;
for (const deg of [0, 15, 26, 28.5]) {
  const cx = GROUND_SPHERE_RADIUS * Math.sin((deg * Math.PI) / 180);
  for (const sprint of [false, true]) {
    const cells: string[] = [];
    let bad = false;
    for (const fps of [60, 30, 12]) {
      let onTop = 0;
      let kept = Infinity;
      for (let lead = 0.2; lead < 2.3; lead += 0.25) {
        const collision = new CollisionWorld();
        collision.setPlayBounds(BOUNDLESS);
        collision.addBox(cx, 0, 2.5, 2.5, 0, 0, terrainHeight(cx, 0) + 0.6, false, true);
        const her = new RealPlayer(collision, cx + 4.6, 0);
        let jumped = false;
        for (let frame = 0; frame < fps * 3; frame += 1) {
          const jump = !jumped && her.position.x - (cx + 2.5) <= lead;
          if (jump) jumped = true;
          const wasAirborne = her.insides.airborne;
          const speed = Math.hypot(her.insides.velocity.x, her.insides.velocity.z);
          her.step(1 / fps, -1, 0, sprint, jump);
          if (wasAirborne && !her.insides.airborne) {
            // On the top: over its footprint and stood at its own top in her column.
            const over = Math.abs(her.position.x - cx) < 2.5 + 0.5 && Math.abs(her.position.z) < 2.5;
            const topHere = collision.highestTopAt(her.position.x, her.position.z, her.position.y + 1);
            if (over && Math.abs(her.insides.groundHeight - topHere) < 0.05) {
              onTop += 1;
              kept = Math.min(kept, Math.hypot(her.insides.velocity.x, her.insides.velocity.z) / speed);
            }
            break;
          }
        }
      }
      if (onTop === 0) {
        bad = true;
        cells.push(`${fps} fps NO LANDING ON THE TOP (asserts nothing)`);
        continue;
      }
      if (kept < KEPT_SPEED) bad = true;
      worstKept = Math.min(worstKept, kept);
      cells.push(`${fps} fps ${kept.toFixed(3)} (${onTop} on the top)`);
    }
    if (bad) failed = true;
    note(`  ${String(deg).padStart(4)} deg ${sprint ? 'sprint' : 'walk  '}: ${cells.join(', ')}${bad ? '   <-- FAILED' : ''}`);
  }
}
for (const deg of [26, 28.5]) {
  const cx = GROUND_SPHERE_RADIUS * Math.sin((deg * Math.PI) / 180);
  const collision = new CollisionWorld();
  collision.setPlayBounds(BOUNDLESS);
  collision.addBox(cx, 0, 2.5, 2.5, 0, 0, terrainHeight(cx, 0) + 0.6, false, true);
  const her = new RealPlayer(collision, cx, 0);
  her.player.teleport(cx, 0);
  const startedOnTop = her.position.y > terrainHeight(cx, 0) + 0.4;
  let blocked = 0;
  let off = -1;
  for (let frame = 0; frame < 24; frame += 1) {
    her.step(1 / 12, -1, 0, false);
    if (her.insides.blocked) blocked += 1;
    if (off < 0 && cx - her.position.x > 2.5 + 0.7) off = frame;
  }
  const bad = !startedOnTop || off < 0 || blocked > 2;
  if (bad) failed = true;
  note(
    `  walking inward off the top, ${deg} deg, 12 fps: ${startedOnTop ? '' : 'DID NOT START ON THE TOP, '}` +
      `${off >= 0 ? `off at frame ${off}` : 'NEVER GOT OFF in 2 s'}, blocked ${blocked} of 24 frames` +
      (bad ? '   <-- FAILED' : ''),
  );
}

note('');
note(
  `Measured ${measured} hops. Worst apex error ${worstApex.toFixed(4)} m (tolerance ${APEX_TOLERANCE}); ` +
    `worst landing drift ${worstDrift.toFixed(4)} m (tolerance ${DRIFT_TOLERANCE}); ` +
    `worst sideways error ${worstLateral.toFixed(4)} m (tolerance ${LATERAL_TOLERANCE}). ` +
    `Off the radial line after a fall given back ${worstOffLine.toFixed(4)} m (${OFF_LINE_TOLERANCE}); ` +
    `left inside it by a landing on the run ${worstOutward.toFixed(4)} m (${OUTWARD_TOLERANCE}); ` +
    `speed kept landing on a top ${worstKept.toFixed(3)} (${KEPT_SPEED}).`,
);
// What is still not covered, on every run: a green line must not imply cover
// this file does not give.
note('');
note(
  'What this check does NOT cover: a hop that meets a solid on the way (a wall, a ' +
    'ceiling, a crack) — apart from landing on one box top running inward, every hop ' +
    'here is in open air over a smooth surface. Those are check:hop-clearance, ' +
    "check:wall-tunnelling, check:solids and the procgen invariants' business; an " +
    "NPC's hop is check:npc-hop's.",
);

if (failed) {
  note('');
  note('check:radial-hop FAILED');
}
process.exit(failed ? 1 : 0);
