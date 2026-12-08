/**
 * **The crowd hops and walks the same everywhere in the park, as she does.**
 *
 * `check:radial-hop` and `check:walk-metric` measure the real `Player` on her
 * body (`scripts/realPlayer.mts`; since #891 her body is a `CharacterBody` and
 * there is no hand copy of her). An NPC is moved by its own code
 * (`NpcCharacter.move`), which shares the one owner of flight on the sphere
 * (`entities/movement/gravity.ts`) with neither her body nor her update. So
 * this drives a **real `NpcCharacter`**, on the real terrain, and reads the
 * same quantities off it:
 *
 * - **a hop** at 0, 40, 80, 120 and 157 m from the origin on a world with no
 *   park edge: its apex as a radial altitude, against the origin's; how far it
 *   carries her across the ground on the way, which along the local up must be
 *   `apex · sin θ` (exactly 0 along world `+Y`); and where she settles, which
 *   must be where she took off;
 * - **a walk**, outward and tangential at the same radii: the real ground she
 *   covers, against `NPC_WALK_SPEED` times the time.
 *
 * ## Proved red
 *
 * On main b4b8b4be (the NPC's hop along world `y`, its walk in chart metres):
 * apex **0.4101 m at 157 m** against 0.5844 m at the origin, sideways **0**
 * everywhere (wanted 0.2925 m at 157 m), and the outward walk covering
 * **1.4726x** what was asked at 157 m (1.0813x at 80 m). On this branch every
 * row is within 0.0111.
 *
 * Run: `pnpm run check:npc-hop`
 */
import './headless-canvas.mjs';
import { Object3D, Vector3 } from 'three';
import { CollisionWorld } from '../src/world/Collision.ts';
import type { ParkBoundary } from '../src/world/boundary.ts';
import { planetRadiusAt, terrainHeight, yAtRadius } from '../src/world/terrain.ts';
import { GROUND_SPHERE_RADIUS } from '../src/core/constants.ts';
import { Geo } from '../src/world/geo/Geo.ts';
import { dropToGround } from '../src/world/geo/ground.ts';
import { NPC_WALK_SPEED, NpcCharacter } from '../src/entities/npc/NpcCharacter.ts';
import type { CharacterDriver, CharacterIntent, DriverContext } from '../src/entities/npc/driver.ts';
import type { NpcAvatar } from '../src/entities/npc/npcAvatar.ts';

const DT = 1 / 60;
const RADII = [0, 40, 80, 120, 157] as const;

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

function stubAvatar(): NpcAvatar {
  const part = (): Object3D => new Object3D();
  return {
    rig: { root: part(), body: part(), head: part(), leftArm: part(), rightArm: part(), leftLeg: part(), rightLeg: part() },
    headBaseY: 1,
    height: 1.3,
    setExpression: () => {},
  };
}

/** Walks the way it is told, and hops once when asked. */
class TestDriver implements CharacterDriver {
  readonly name = 'npc-hop';
  moveX = 0;
  moveZ = 0;
  hopNext = false;
  update(_context: DriverContext, intent: CharacterIntent): void {
    intent.moveX = this.moveX;
    intent.moveZ = this.moveZ;
    intent.hop = this.hopNext;
    this.hopNext = false;
  }
}

const nobody = new Vector3(1e5, 0, 1e5);
let elapsed = 0;

function child(x: number, z: number): { npc: NpcCharacter; driver: TestDriver } {
  const collision = new CollisionWorld();
  collision.setPlayBounds(BOUNDLESS);
  const driver = new TestDriver();
  const npc = new NpcCharacter(stubAvatar(), driver, collision, x, z, 0, 'npc-hop');
  // A few still frames, so she is settled on the ground before anything is asked.
  for (let f = 0; f < 30; f += 1) step(npc);
  return { npc, driver };
}

function step(npc: NpcCharacter, dt = DT): void {
  elapsed += dt;
  npc.update(dt, elapsed, nobody, false);
}

interface Hop {
  apex: number;
  lateral: number;
  drift: number;
  airborneFrames: number;
  sinLean: number;
}

function hopAt(x: number, z: number): Hop {
  const { npc, driver } = child(x, z);
  const startX = npc.position.x;
  const startZ = npc.position.z;
  const startRadius = planetRadiusAt(startX, npc.position.y, startZ);
  const sinLean = Math.hypot(startX, startZ) / startRadius;
  driver.hopNext = true;
  let apex = 0;
  let lateral = 0;
  let airborneFrames = 0;
  let settled = -1;
  for (let frame = 0; frame < 200; frame += 1) {
    step(npc);
    if (npc.isAirborne) airborneFrames += 1;
    apex = Math.max(apex, planetRadiusAt(npc.position.x, npc.position.y, npc.position.z) - startRadius);
    lateral = Math.max(lateral, Math.hypot(npc.position.x - startX, npc.position.z - startZ));
    // Read the drift where she settles: the landing's give-back rides the next step.
    if (!npc.isAirborne && frame > 2) {
      settled = settled < 0 ? 0 : settled + 1;
      if (settled >= 5) break;
    }
  }
  return { apex, lateral, drift: Math.hypot(npc.position.x - startX, npc.position.z - startZ), airborneFrames, sinLean };
}

const _a = new Geo();
const _b = new Geo();

/** Real ground covered over one second of walking, after one second to reach speed, over what was asked. */
function walkRatio(x: number, z: number, dirX: number, dirZ: number): number {
  const { npc, driver } = child(x, z);
  driver.moveX = dirX;
  driver.moveZ = dirZ;
  for (let f = 0; f < 60; f += 1) step(npc);
  let real = 0;
  const previous = new Vector3().copy(npc.position);
  for (let f = 0; f < 60; f += 1) {
    step(npc);
    dropToGround(_a.setFromWorldVector(previous));
    dropToGround(_b.setFromWorldVector(npc.position));
    real += _a.arcTo(_b);
    previous.copy(npc.position);
  }
  return real / (NPC_WALK_SPEED * 60 * DT);
}

let failed = false;
const note = (line: string): void => process.stderr.write(`${line}\n`);
note('check:npc-hop — a real NpcCharacter hops and walks the same everywhere in the park');
note('');

const control = hopAt(0, 0);
note(`CONTROL (park origin): apex ${control.apex.toFixed(4)} m, drift ${control.drift.toFixed(4)} m, ${control.airborneFrames} frames airborne.`);
if (!(control.apex > 0.4) || control.airborneFrames < 10) {
  note('CONTROL FAILED: she did not hop. Nothing below means anything.');
  failed = true;
}
const walkControl = walkRatio(0, 0, 1, 0);
note(`CONTROL (park origin): walk covered ${walkControl.toFixed(4)} of NPC_WALK_SPEED x time.`);
if (Math.abs(walkControl - 1) > 0.02) {
  note('CONTROL FAILED: at the origin the walk does not cover what it was asked to — the instrument is wrong.');
  failed = true;
}
note('');

// The same tolerances as the player's own checks.
const APEX_TOLERANCE = 0.06;
const DRIFT_TOLERANCE = 0.01;
const LATERAL_TOLERANCE = 0.02;
const WALK_TOLERANCE = 0.02;
let worstApex = 0;
let worstLateral = 0;
let worstDrift = 0;
let worstWalk = 0;

for (const d of RADII) {
  if (d === 0) continue;
  const hop = hopAt(d, 0);
  const lean = (Math.asin(hop.sinLean) * 180) / Math.PI;
  const wanted = hop.apex * hop.sinLean;
  const apexError = Math.abs(hop.apex - control.apex);
  const lateralError = Math.abs(hop.lateral - wanted);
  worstApex = Math.max(worstApex, apexError);
  worstLateral = Math.max(worstLateral, lateralError);
  worstDrift = Math.max(worstDrift, hop.drift);
  const hopBad = apexError > APEX_TOLERANCE || lateralError > LATERAL_TOLERANCE || hop.drift > DRIFT_TOLERANCE;
  note(
    `  hop  d=${String(d).padStart(3)} m (lean ${lean.toFixed(1).padStart(4)} deg): apex ${hop.apex.toFixed(4)} m ` +
      `(${(hop.apex - control.apex).toFixed(4)} vs origin), across ${hop.lateral.toFixed(4)} m (wanted ${wanted.toFixed(4)}), ` +
      `drift ${hop.drift.toFixed(4)} m` + (hopBad ? '   <-- FAILED' : ''),
  );
  if (hopBad) failed = true;
  for (const [label, dirX, dirZ] of [['outward', 1, 0], ['tangential', 0, 1]] as const) {
    const ratio = walkRatio(d, 0, dirX, dirZ);
    const error = Math.abs(ratio - 1);
    worstWalk = Math.max(worstWalk, error);
    const walkBad = error > WALK_TOLERANCE;
    note(`  walk d=${String(d).padStart(3)} m ${label.padEnd(10)}: covered ${ratio.toFixed(4)} of what was asked` + (walkBad ? '   <-- FAILED' : ''));
    if (walkBad) failed = true;
  }
}

// A fall that goes past a surface is given back onto the radial line it fell
// along: `check:radial-hop`'s clause, for the crowd. With the give-back taken
// out of `NpcCharacter` this file stayed green (#842's review), because
// nothing on open ground overshoots any more. So the overshoot is made: a
// standing hop, the ground swapped on the way down for a sphere 2 cm under her.
const OFF_LINE_TOLERANCE = 0.005;
function offRadialLine(p: Vector3, t: Vector3): number {
  const u = new Vector3(t.x, t.y + GROUND_SPHERE_RADIUS, t.z).normalize();
  const q = new Vector3(p.x, p.y + GROUND_SPHERE_RADIUS, p.z);
  return q.sub(u.multiplyScalar(q.dot(u))).length();
}
let worstOffLine = 0;
note('');
note(`A fall that goes past a surface is given back: a standing hop, the ground swapped on the way down for a sphere 0.02 m under her (within ${OFF_LINE_TOLERANCE} m of her radial line):`);
for (const deg of [0, 15, 26]) {
  const x = GROUND_SPHERE_RADIUS * Math.sin((deg * Math.PI) / 180);
  const { npc, driver } = child(x, 0);
  let swapped = -1;
  npc.groundSampler = (px, pz) => (swapped > 0 ? yAtRadius(px, pz, swapped) : terrainHeight(px, pz));
  const takeOff = npc.position.clone();
  const startRadius = planetRadiusAt(takeOff.x, takeOff.y, takeOff.z);
  driver.hopNext = true;
  let previous = startRadius;
  let settled = -1;
  let landedOnIt = false;
  for (let frame = 0; frame < 200; frame += 1) {
    step(npc);
    const radius = planetRadiusAt(npc.position.x, npc.position.y, npc.position.z);
    if (swapped < 0 && npc.isAirborne && radius < previous && radius - startRadius < 0.3) swapped = radius - 0.02;
    previous = radius;
    if (swapped > 0 && !npc.isAirborne) {
      landedOnIt = landedOnIt || Math.abs(radius - swapped) < 0.01;
      settled = settled < 0 ? 0 : settled + 1;
      if (settled >= 5) break;
    }
  }
  const off = offRadialLine(npc.position, takeOff);
  const bad = !landedOnIt || off > OFF_LINE_TOLERANCE;
  if (deg > 0) worstOffLine = Math.max(worstOffLine, off);
  note(`  ${String(deg).padStart(2)} deg out${deg === 0 ? ' (control)' : '          '}: ${landedOnIt ? `off her radial line ${off.toFixed(4)} m` : 'MEASURED NOTHING (no swap, or not landed on it)'}` + (bad ? '   <-- FAILED' : ''));
  if (bad) failed = true;
}

// A hop landing while she walks outward is stopped at the ground: the ground
// ahead is compared in her own column (`NpcCharacter.groundAhead`). The
// landing's give-back is how far inside her radial line the landing left her.
const OUTWARD_TOLERANCE = 0.005;
let worstOutward = 0;
note('');
note(`A hop landing while she walks, 26 deg out: how far inside her radial line the landing left her (within ${OUTWARD_TOLERANCE} m):`);
for (const [label, dir] of [['outward', 1], ['inward ', -1]] as const) {
  const cells: string[] = [];
  let bad = false;
  for (const fps of [60, 30, 12]) {
    let worst = 0;
    let landings = 0;
    for (let phase = 0; phase < 8; phase += 1) {
      const { npc, driver } = child(GROUND_SPHERE_RADIUS * Math.sin((26 * Math.PI) / 180) - dir * 4, 0);
      const held = (npc as unknown as { heldSideways: Vector3 }).heldSideways;
      driver.moveX = dir;
      for (let frame = 0; frame < Math.round(fps / 2) + phase; frame += 1) step(npc, 1 / fps);
      driver.hopNext = true;
      let wasAirborne = false;
      for (let frame = 0; frame < fps * 2; frame += 1) {
        step(npc, 1 / fps);
        if (wasAirborne && !npc.isAirborne) {
          landings += 1;
          worst = Math.max(worst, Math.hypot(held.x, held.z));
          break;
        }
        wasAirborne = npc.isAirborne;
      }
    }
    worstOutward = Math.max(worstOutward, worst);
    if (landings === 0 || worst > OUTWARD_TOLERANCE) bad = true;
    cells.push(landings === 0 ? `${fps} fps NEVER LANDED (asserts nothing)` : `${fps} fps ${worst.toFixed(4)} m (${landings} landings)`);
  }
  note(`  ${label}: ${cells.join(', ')}` + (bad ? '   <-- FAILED' : ''));
  if (bad) failed = true;
}

note('');
note(
  `Off the radial line after a fall given back ${worstOffLine.toFixed(4)} m (${OFF_LINE_TOLERANCE}); ` +
    `left inside it by a landing on the walk ${worstOutward.toFixed(4)} m (${OUTWARD_TOLERANCE}).`,
);
note(
  `Worst apex error ${worstApex.toFixed(4)} m (tolerance ${APEX_TOLERANCE}); worst sideways error ` +
    `${worstLateral.toFixed(4)} m (${LATERAL_TOLERANCE}); worst drift ${worstDrift.toFixed(4)} m (${DRIFT_TOLERANCE}); ` +
    `worst walk error ${worstWalk.toFixed(4)} (${WALK_TOLERANCE}).`,
);
note(
  'What this check does NOT cover: an NPC meeting a solid mid-hop, a deck, an interior, or the ' +
    "crowd's push-apart — every run here is one child alone on open grass.",
);
if (failed) {
  note('');
  note('check:npc-hop FAILED');
}
process.exit(failed ? 1 : 0);
