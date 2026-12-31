/**
 * **A hop is the same hop everywhere in the park.**
 *
 * The one assertion this file exists for: a child's jump must carry her the
 * same real height, go the way the ground's own up goes, and land her back
 * where she took off, at the middle of the park and at its rim alike, at any
 * frame rate. Nothing about how high she jumps may depend on how far she
 * stands from the origin.
 *
 * ## Why it asserts a quantity and not a success
 *
 * "She jumps, she clears the wall, she lands" could not fail: a hop 10–30 %
 * short still clears most things. So every clause reads a number off her and
 * compares it with the same number at the park's origin, where the sphere
 * contributes nothing and the radial and world-`y` forms agree exactly. The
 * origin is the control: if the rim disagrees with it, the frame is leaking.
 *
 * ## The instrument
 *
 * The real `Player` on her body (`scripts/realPlayer.mts`): her own `update`,
 * her `CharacterBody`, and the world stepped each frame as `Game.tick` steps
 * it. There is no copy of her any more (#891). A bare world holds no ground,
 * so every hop lays the planet's terrain under her (`layTerrainGround`), and
 * a deck or a box is a collider stood on the planet's up
 * (`lib/plantedBox.mts`).
 *
 * - **The planet, out to 45.5°**: 0, 40, 80, 120 and 157 m from the origin,
 *   five bearings each.
 * - **The park's own rim**: 3 m inside the canonical edge on eight bearings.
 *   This is where a child is. (The edge is a built wall now, absent from a
 *   bare world: these rows are the rim's leans, not its wall.)
 * - **A deck 3 m over the grass**, at the planet's radii: the same hop off
 *   something that is not the terrain.
 * - **Long frames**: the same standing hop at 30 fps, out to 45.5°. Only
 *   frame rates the game targets (30 fps and up; the target is 120): Jim,
 *   11 Dec 2026, *"I don't care about 12fps nonsense"* — the 12 fps rows
 *   were deleted, and the walk off the box top moved from 12 to 30 fps.
 * - **A hop landing on the run** comes down on the ground — not in it, not
 *   over it — and keeps her going, outward and inward, at 60 and 30 fps.
 * - **A box top landed on running inward** keeps her speed, and she walks off
 *   it inward at 30 fps (two faults #842's review found in the old engine).
 *
 * ## Proved red
 *
 * 30 Dec 2026, on the hills, with her up as world +Y again: apex 1.05 m at
 * 157 m, sideways 0.0000 (wanted 0.6008), 43 rows red. Exit 1.
 *
 * On main b4b8b4be (the old engine, gravity along world `y`), see
 * `HANDOFF-sphere-locomotion.md`: apex 1.2267 m at the origin and **0.8616 m
 * at 157 m**; sideways excursion **0** everywhere. On her body (#891, 8 Dec
 * 2026) with her up taken as world +Y (`CharacterBody`'s default `upAt`
 * returning `(0, 1, 0)`): the control unmoved (apex 1.2810 m), and at 157 m
 * apex **0.8997 m** (-0.3812 vs origin), sideways **0.0004 m** (wanted
 * 0.6417); at 80 m apex 1.1935, sideways 0.0002 (wanted 0.4347); the deck
 * and the 12 fps rows the same; running landings riding 0.09 m over the
 * ground. Exit 1.
 *
 * Run: `pnpm run check:radial-hop`
 */
import { Physics } from '../src/physics/Physics.ts';
import { GARDEN_PLAY_BOUNDARY, edgeRadiusAt } from '../src/world/boundary.ts';
import { planetRadiusAt, terrainNormal, upAt } from '../src/world/terrain.ts';
import { GRAVITY } from '../src/core/constants.ts';
import { GROUND_SPHERE_RADIUS } from '../src/world/parkSize.ts';
import { DEFAULT_RULES } from '../src/physics/CharacterBody.ts';
import { RealPlayer, layTerrainGround } from './realPlayer.mts';
import { altitudeOverTerrain, fromBoxFrame, inBoxFrame, plantBox } from './lib/plantedBox.mts';
import type { Collider } from '../src/physics/Physics.ts';

const DT = 1 / 60;

/** Distances from the park's origin. */
const RADII = [0, 40, 80, 120, 157] as const;
/** Several bearings, because the wave field is not radially symmetric. */
const BEARINGS = [0, Math.PI / 3, (2 * Math.PI) / 3, Math.PI, (4 * Math.PI) / 3] as const;
/** The park's own rim: this far inside its edge, on eight bearings. */
const RIM_INSET = 3;
const RIM_BEARINGS = 8;
/** The deck: a top this high over the grass. */
const DECK_HEIGHT = 3;
/** How long she stands before a standing hop, seconds. */
const SETTLE_SECONDS = 3;

interface Hop {
  /** Highest radial altitude above her take-off spot, in metres. */
  apex: number;
  /** How far she settled from where she took off, in metres. */
  drift: number;
  /**
   * The furthest her body got from her take-off column — the **positive**
   * proof the hop is radial: `apex · sin θ` along the up, exactly 0 along
   * world `+Y` because her `x, z` never change.
   */
  lateral: number;
  /** Frames spent off the ground. */
  airborneFrames: number;
  /** `sin θ` of the up where she took off. */
  sinLean: number;
  /**
   * How far the slope she lands on can carry her, metres: the ground stops
   * her part way through a frame, and what is left of that frame's fall goes
   * along it — at most the whole frame's, by the slope's sine. 0 on a deck.
   * Until the hills (30 Dec 2026) the ground had no slope to its own up, and
   * this was nothing: at 30 fps on the 5 degrees now at the park's middle it
   * is 1.9 cm, and she comes to rest 1.4 cm down it.
   */
  downSlope: number;
}

/**
 * Where her take-off column falls in a cell of the laid ground, metres from a
 * vertex. Not on one: a capsule landing at 12 fps square on a mesh vertex
 * slipped about a centimetre in a fixed direction (a contact artefact of the
 * triangle mesh, reported on #891; 12 fps is no longer run) — a thing
 * about the mesh, not about which way up is, and it would otherwise be read
 * as the radial drift this check exists for.
 */
const OFF_VERTEX = 0.1;
const CELL = 0.25;

/** A world holding the planet's ground for a few metres round `(x, z)`, and a deck there if asked. */
function worldAt(x: number, z: number, deck = 0, offVertex = OFF_VERTEX, reach = 6): Physics {
  const physics = new Physics();
  layTerrainGround(physics, x - reach - offVertex, x + reach - offVertex, z - reach - offVertex, z + reach - offVertex, CELL);
  if (deck > 0) plantBox(physics, x, z, { halfX: 3, halfZ: 3, height: deck }, 'deck');
  return physics;
}

/** A standing hop by the real `Player`: jump pressed on the first frame, measured until she has settled. */
function hopAt(x: number, z: number, fps = 60, deck = 0, offVertex = OFF_VERTEX): Hop {
  const dt = 1 / fps;
  const physics = worldAt(x, z, deck, offVertex);
  const her = new RealPlayer(physics, x, z);
  if (deck > 0) {
    const top = physics.groundBelow(x, her.position.y + deck + 2, z, deck + 4);
    if (top) her.teleportTo(top.x, top.y, top.z);
  }
  // Settled first: a body stood exactly on the floor rises to its skin over
  // a couple of seconds, and on a slope that rise carries a few millimetres
  // sideways — a placement's, not the hop's.
  for (let f = 0; f < fps * SETTLE_SECONDS; f += 1) her.step(dt, 0, 0, false);
  const start = her.position.clone();
  const startRadius = planetRadiusAt(start.x, start.y, start.z);
  const sinLean = Math.hypot(start.x, start.z) / startRadius;
  let apex = 0;
  let lateral = 0;
  let airborneFrames = 0;
  // **Read the drift where she settles, not at the instant of impact**: five
  // frames on the ground, so a multi-frame settle would still be seen.
  let settleFrames = -1;
  for (let frame = 0; frame < fps * 3; frame += 1) {
    her.step(dt, 0, 0, false, frame === 0);
    if (her.insides.airborne) airborneFrames += 1;
    apex = Math.max(apex, planetRadiusAt(her.position.x, her.position.y, her.position.z) - startRadius);
    // In the air: what the ground does with her once she is down is `drift`.
    if (her.insides.airborne) lateral = Math.max(lateral, Math.hypot(her.position.x - start.x, her.position.z - start.z));
    if (!her.insides.airborne && frame > 2) {
      settleFrames = settleFrames < 0 ? 0 : settleFrames + 1;
      if (settleFrames >= 5) break;
    }
  }
  const slope = deck > 0 ? 0 : Math.sin(terrainNormal(x, z).angleTo(upAt(start.x, start.y, start.z)));
  return { apex, drift: Math.hypot(her.position.x - start.x, her.position.z - start.z), lateral, airborneFrames, sinLean, downSlope: Math.sqrt(2 * GRAVITY * apex) * dt * slope };
}

let failed = false;
const note = (line: string): void => process.stderr.write(`${line}\n`);

note('check:radial-hop — a hop is the same hop everywhere in the park (the real Player, on her body)');
note('');

// The control: the park's origin, where the ground is tangent to horizontal
// and the radial frame and world +Y are the same direction to the last decimal.
const control = hopAt(0, 0);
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
// little with the frame clock and the wave field under her, never with how
// far out she stands.
const APEX_TOLERANCE = 0.06;
// She must settle on the column she took off from, give or take what the slope she lands on carries her (`Hop.downSlope`).
const DRIFT_TOLERANCE = 0.01;
// How far the sideways excursion may be from `apex · sin θ`. A hop that does
// not move sideways is out by 0.875 m at 157 m and 0.39 m at the park's rim.
const LATERAL_TOLERANCE = 0.02;

let worstApex = 0;
let worstDrift = 0;
let worstLateral = 0;
let measured = 0;

function judge(label: string, x: number, z: number, always: boolean, fps = 60, deck = 0): void {
  const d = Math.hypot(x, z);
  const hop = hopAt(x, z, fps, deck);
  const lean = (Math.asin(hop.sinLean) * 180) / Math.PI;
  measured += 1;
  const apexError = Math.abs(hop.apex - control.apex);
  const expectedLateral = hop.apex * hop.sinLean;
  const lateralError = Math.abs(hop.lateral - expectedLateral);
  worstApex = Math.max(worstApex, apexError);
  worstDrift = Math.max(worstDrift, hop.drift);
  worstLateral = Math.max(worstLateral, lateralError);
  const grounded = hop.airborneFrames >= 5;
  const bad = !grounded || apexError > APEX_TOLERANCE || hop.drift > DRIFT_TOLERANCE + hop.downSlope || lateralError > LATERAL_TOLERANCE;
  if (bad) failed = true;
  if (bad || always) {
    note(
      `  ${label} d=${d.toFixed(1).padStart(5)} m (lean ${lean.toFixed(1).padStart(4)} deg): ` +
        `apex ${hop.apex.toFixed(4)} m (${(hop.apex - control.apex).toFixed(4)} vs origin), ` +
        `across ${hop.lateral.toFixed(4)} m (wanted ${expectedLateral.toFixed(4)}, out by ${lateralError.toFixed(4)}), ` +
        `drift ${hop.drift.toFixed(4)} m (the slope's ${hop.downSlope.toFixed(4)})` +
        (grounded ? '' : `, ONLY ${hop.airborneFrames} FRAMES IN THE AIR`) +
        (bad ? '   <-- FAILED' : ''),
    );
  }
}

note('The planet:');
for (const d of RADII) {
  for (const bearing of BEARINGS) {
    if (d === 0 && bearing !== 0) continue;
    judge(`planet  bearing ${((bearing * 180) / Math.PI).toFixed(0).padStart(3)}`, Math.cos(bearing) * d, Math.sin(bearing) * d, bearing === 0);
  }
}
note('');
note(`The park's own rim, ${RIM_INSET} m inside its edge:`);
for (let i = 0; i < RIM_BEARINGS; i += 1) {
  const bearing = (i / RIM_BEARINGS) * Math.PI * 2;
  const d = edgeRadiusAt(GARDEN_PLAY_BOUNDARY, bearing) - RIM_INSET;
  judge(`rim     bearing ${((bearing * 180) / Math.PI).toFixed(0).padStart(3)}`, Math.cos(bearing) * d, Math.sin(bearing) * d, true);
}
note('');
note(`A deck ${DECK_HEIGHT} m over the grass, at the planet's radii:`);
for (const d of RADII) judge('deck    bearing   0', d, 0, true, 60, DECK_HEIGHT);
note('');
note('Long frames — the same standing hop at 30 fps:');
for (const fps of [30]) {
  for (const deg of [0, 15, 26, 45.5]) {
    const x = GROUND_SPHERE_RADIUS * Math.sin((deg * Math.PI) / 180);
    judge(`${String(fps).padStart(2)} fps   ${String(deg).padStart(4)} deg  `, x, 0, true, fps);
  }
}


// ---------------------------------------------------------------------------
// A hop landing on the run comes down on the ground, and keeps her going.
// ---------------------------------------------------------------------------
// The old engine stopped a fall at the lower of the ground under her and the
// ground ahead, read in her column, and a hop landing while she ran outward
// overshot and was clamped back (#842's review). Her body sweeps the fall
// against the ground itself; what is left to get wrong is where the sweep
// stops her and what the landing does to her walk. So: 26 deg out, running
// outward and inward, the jump pressed on eight phases of the frame clock,
// read off her: on the landing frame her feet are not in the ground, a few
// frames on they ride no higher than her own run does — the control, the same
// run with no jump, which on the laid mesh rides between her body's skin
// (`DEFAULT_RULES.skin`) and a few millimetres over it at long frames — and
// the landing has kept her ground speed.
const IN_THE_GROUND = -0.005;
const OVER_HER_RUN = 0.005;
const SETTLED_AFTER = 3;
const KEPT_SPEED = 0.9;

interface Landing {
  /** Her feet over the ground on the landing frame, metres. */
  landed: number;
  /** …and {@link SETTLED_AFTER} frames on. */
  settled: number;
  kept: number;
}

function runningWorld(x0: number, dir: number): Physics {
  const physics = new Physics();
  layTerrainGround(physics, Math.min(x0, x0 + dir * 30) - 3, Math.max(x0, x0 + dir * 30) + 3, -3, 3, CELL);
  return physics;
}
const runStart = (dir: number): number => GROUND_SPHERE_RADIUS * Math.sin((26 * Math.PI) / 180) - dir * 8;

/** The control: the highest her feet ride over the ground running the same run with no jump, past its first half-second. */
function runningHeight(fps: number, dir: number, sprint: boolean): number {
  const her = new RealPlayer(runningWorld(runStart(dir), dir), runStart(dir), 0);
  let high = -Infinity;
  for (let frame = 0; frame < fps * 2.5; frame += 1) {
    her.step(1 / fps, dir, 0, sprint);
    if (frame > fps / 2) high = Math.max(high, altitudeOverTerrain(her.position.x, her.position.y, her.position.z));
  }
  return high;
}

function runningLanding(fps: number, dir: number, sprint: boolean, phase: number): Landing | null {
  const her = new RealPlayer(runningWorld(runStart(dir), dir), runStart(dir), 0);
  const jumpAt = Math.round(fps * 0.6) + phase;
  let jumped = false;
  let landing: { landed: number; kept: number; frame: number } | null = null;
  for (let frame = 0; frame < fps * 3; frame += 1) {
    const wasAirborne = her.insides.airborne;
    const speed = Math.hypot(her.insides.velocity.x, her.insides.velocity.z);
    her.step(1 / fps, dir, 0, sprint, frame === jumpAt);
    if (frame === jumpAt) jumped = her.insides.airborne;
    const altitude = altitudeOverTerrain(her.position.x, her.position.y, her.position.z);
    if (!landing && jumped && wasAirborne && !her.insides.airborne) {
      landing = { landed: altitude, kept: Math.hypot(her.insides.velocity.x, her.insides.velocity.z) / speed, frame };
    }
    if (landing && frame === landing.frame + SETTLED_AFTER) return { landed: landing.landed, settled: altitude, kept: landing.kept };
  }
  return null;
}

note('');
note(
  `A hop landing while she runs, 26 deg out: her feet no deeper than ${-IN_THE_GROUND} m in the ground on the ` +
    `landing frame, ${SETTLED_AFTER} frames on no more than ${OVER_HER_RUN} m over the highest her run rides with no ` +
    `jump (the control), and at least ${KEPT_SPEED} of her speed kept:`,
);
let worstSink = 0;
let worstHover = -Infinity;
let worstRunKept = Infinity;
for (const [label, dir] of [['outward', 1], ['inward ', -1]] as const) {
  for (const sprint of [true, false]) {
    const cells: string[] = [];
    let bad = false;
    for (const fps of [60, 30]) {
      const control = runningHeight(fps, dir, sprint);
      let low = Infinity;
      let high = -Infinity;
      let kept = Infinity;
      let landings = 0;
      for (let phase = 0; phase < 8; phase += 1) {
        const landing = runningLanding(fps, dir, sprint, phase);
        if (!landing) continue;
        landings += 1;
        low = Math.min(low, landing.landed, landing.settled);
        high = Math.max(high, landing.settled);
        kept = Math.min(kept, landing.kept);
      }
      if (landings < 8 || !Number.isFinite(control)) {
        bad = true;
        cells.push(`${fps} fps ${8 - landings} of 8 NEVER JUMPED OR NEVER LANDED, control ${control.toFixed(4)}`);
        continue;
      }
      worstSink = Math.max(worstSink, -low);
      worstHover = Math.max(worstHover, high - control);
      worstRunKept = Math.min(worstRunKept, kept);
      if (low < IN_THE_GROUND || high > control + OVER_HER_RUN || kept < KEPT_SPEED) bad = true;
      cells.push(`${fps} fps feet ${low.toFixed(4)}..${high.toFixed(4)} m (her run ${control.toFixed(4)}), kept ${kept.toFixed(3)}`);
    }
    if (bad) failed = true;
    note(`  ${label} ${sprint ? 'sprint' : 'walk  '}: ${cells.join('; ')}${bad ? '   <-- FAILED' : ''}`);
  }
}

// ---------------------------------------------------------------------------
// Landing on a solid's top while running inward keeps her speed (#842's review).
// ---------------------------------------------------------------------------
// One piece of a step nearer the middle of the park, a solid's top stands
// `s · tan θ` higher in `y`; the old engine resolved the landing at the height
// she had before and stopped her dead at 30 fps and below. A box 12 m long
// (a sprinting jump carries her 8.6 m, clean over the old 5 m one) with a
// 0.6 m top, the real Player running at it inward, the jump pressed at nine
// distances from its face. "On the top" is her body's own answer — the
// collider she stands on is the box — and the landing is one from above: she
// was falling (or level) the frame before. Every such landing keeps 90 % of
// her speed on the landing frame.
//
// A jump that meets the box's top corner **on the way up** is a hop that meets
// a solid, which is check:hop-clearance's to judge, not a landing: her rise is
// stopped by the corner and she is set on the top. Counted here, with the speed
// she has three frames on, and NOT asserted.
//
// And standing on that top 26 and 28.5 deg out and walking inward at 30 fps,
// she must get off.
note('');
note(
  `Landing on a box top running inward (12 m box, 0.6 m top), the real Player: speed kept on the landing frame ` +
    `(at least ${KEPT_SPEED}; corners met on the way up, ${SETTLED_AFTER} frames on, not asserted):`,
);
let worstKept = Infinity;
let worstCaught = Infinity;
const BOX_HALF = 6;
const BOX_HALF_WIDE = 2.5;
const BOX_TOP = 0.6;
function boxWorld(cx: number): { physics: Physics; box: Collider } {
  const physics = new Physics();
  layTerrainGround(physics, cx - 12, cx + 12, -4, 4, CELL);
  const box = plantBox(physics, cx, 0, { halfX: BOX_HALF, halfZ: BOX_HALF_WIDE, height: BOX_TOP });
  return { physics, box };
}
const speedOf = (her: RealPlayer): number => Math.hypot(her.insides.velocity.x, her.insides.velocity.z);
for (const deg of [0, 15, 26, 28.5]) {
  const cx = GROUND_SPHERE_RADIUS * Math.sin((deg * Math.PI) / 180);
  for (const sprint of [false, true]) {
    const cells: string[] = [];
    let bad = false;
    for (const fps of [60, 30]) {
      let onTop = 0;
      let caught = 0;
      let kept = Infinity;
      let keptCaught = Infinity;
      for (let lead = 0.2; lead < 2.3; lead += 0.25) {
        const { physics, box } = boxWorld(cx);
        const her = new RealPlayer(physics, cx + BOX_HALF + 2.1, 0);
        // Stood first, so the first frame's jump is a jump: a body not yet
        // held up by anything cannot take off.
        for (let f = 0; f < 5; f += 1) her.step(1 / fps, 0, 0, false);
        let pressed = false;
        let jumped = false;
        let landed: { frame: number; speed: number } | null = null;
        for (let frame = 0; frame < fps * 3; frame += 1) {
          const jump = !pressed && her.position.x - (cx + BOX_HALF) <= lead;
          if (jump) pressed = true;
          const wasAirborne = her.insides.airborne;
          const wasRising = her.insides.body.vUp > 0;
          const speed = speedOf(her);
          her.step(1 / fps, -1, 0, sprint, jump);
          if (jump) jumped = her.insides.body.vUp > 0;
          if (landed && frame === landed.frame + SETTLED_AFTER) {
            keptCaught = Math.min(keptCaught, speedOf(her) / landed.speed);
            break;
          }
          // Only the landing of the jump: a walk up the 0.6 m box (it is
          // within her step) before the jump is pressed is not one.
          if (!landed && jumped && wasAirborne && !her.insides.airborne) {
            if (her.insides.body.ground?.handle !== box.handle) break;
            if (!wasRising) {
              onTop += 1;
              kept = Math.min(kept, speedOf(her) / speed);
              break;
            }
            caught += 1;
            landed = { frame, speed };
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
      worstCaught = Math.min(worstCaught, keptCaught);
      cells.push(`${fps} fps ${kept.toFixed(3)} (${onTop} on the top${caught > 0 ? `; ${caught} met its corner rising, ${keptCaught.toFixed(3)}` : ''})`);
    }
    if (bad) failed = true;
    note(`  ${String(deg).padStart(4)} deg ${sprint ? 'sprint' : 'walk  '}: ${cells.join(', ')}${bad ? '   <-- FAILED' : ''}`);
  }
}
/** The walk off the top's frame rate: 30 fps, the lowest the game targets. */
const WALK_OFF_FPS = 30;
for (const deg of [26, 28.5]) {
  const cx = GROUND_SPHERE_RADIUS * Math.sin((deg * Math.PI) / 180);
  const { physics, box } = boxWorld(cx);
  // Stood on the top 1.5 m in from its inward edge, then walked inward: off it
  // within the 2 s, or stuck.
  const over = fromBoxFrame(box, -BOX_HALF + 1.5, 3, 0);
  const her = new RealPlayer(physics, over.x, over.z);
  const top = physics.groundBelow(over.x, over.y, over.z, 6);
  if (top) her.teleportTo(top.x, top.y, top.z);
  her.step(1 / WALK_OFF_FPS, 0, 0, false);
  const startedOnTop = her.insides.body.ground?.handle === box.handle;
  let blocked = 0;
  let off = -1;
  for (let frame = 0; frame < WALK_OFF_FPS * 2; frame += 1) {
    her.step(1 / WALK_OFF_FPS, -1, 0, false);
    if (her.insides.blocked) blocked += 1;
    if (off < 0 && inBoxFrame(box, her.position.x, her.position.y, her.position.z).x < -BOX_HALF - 0.7) off = frame;
  }
  const bad = !startedOnTop || off < 0 || blocked > 2;
  if (bad) failed = true;
  note(
    `  walking inward off the top, ${deg} deg, ${WALK_OFF_FPS} fps: ${startedOnTop ? '' : 'DID NOT START ON THE TOP, '}` +
      `${off >= 0 ? `off at frame ${off}` : 'NEVER GOT OFF in 2 s'}, blocked ${blocked} of ${WALK_OFF_FPS * 2} frames` +
      (bad ? '   <-- FAILED' : ''),
  );
}

note('');
note(
  `Measured ${measured} standing hops. Worst apex error ${worstApex.toFixed(4)} m (tolerance ${APEX_TOLERANCE}); ` +
    `worst landing drift ${worstDrift.toFixed(4)} m (tolerance ${DRIFT_TOLERANCE} and the slope's); ` +
    `worst sideways error ${worstLateral.toFixed(4)} m (tolerance ${LATERAL_TOLERANCE}). ` +
    `Running landings: deepest ${worstSink.toFixed(4)} m into the ground (${-IN_THE_GROUND}), ` +
    `highest ${worstHover.toFixed(4)} m over her own run (${OVER_HER_RUN}), speed kept ${worstRunKept.toFixed(3)} (${KEPT_SPEED}); ` +
    `speed kept landing on a top ${worstKept.toFixed(3)} (${KEPT_SPEED}); meeting its corner rising, ${worstCaught.toFixed(3)} three frames on (not asserted).`,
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
