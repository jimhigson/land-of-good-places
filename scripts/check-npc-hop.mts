/**
 * **The crowd hops and walks the same everywhere in the park, as she does.**
 *
 * A child of the crowd is a body in the physics world, moved by the character
 * controller hers is (`CrowdBody`, #891), with a quick path for open ground
 * that the controller's move must agree with. So this drives a **real
 * `NpcCharacter`** in the real park (its ground, its solids), with the world's
 * physics stepped after every frame as `Game.tick` steps it, and reads off it:
 *
 * - **a hop** on open ground at 40, 80 and 120 m from the park's middle:
 *   its apex as a radial altitude, against a control's on the open ground
 *   nearest the middle (from 20 m out: its very middle is the plaza); how far it carries
 *   her across the ground on the way, which along the local up must be
 *   `apex · sin θ`; and where she settles, which must be where she took off;
 * - **a walk**, outward and tangential at the same radii: the real ground she
 *   covers, against `NPC_WALK_SPEED` times the time — the quick path and the
 *   controller alike.
 *
 * - **put back on her feet** where she does not fit, with the place she is
 *   walked to taken just before she arrives: she walks on to the next, never
 *   jumps, and is not walked about for ever.
 *
 * Open ground is found, not assumed: at each radius the first bearing where a
 * body three and a half metres round stands clear of everything but the
 * ground, with room to walk six metres outward and six round from it. The
 * radii stop at 120 m: the park's ground ends at 127.
 *
 * ## Proved red
 *
 * `--mutate=flat-hop` hops along world `+Y` instead of her up (the quick path
 * and the controller both handed a world-up walk); `--mutate=slow-walk` makes
 * the quick path take nine tenths of each step. Each goes red (see the
 * handoff for the transcripts).
 *
 * Run: `pnpm run check:npc-hop`
 */

import './headless-canvas.mjs';
import { Object3D, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { planetRadiusAt, terrainHeight } from '../src/world/terrain.ts';
import { upFor } from '../src/world/up.ts';
import { Geo } from '../src/world/geo/Geo.ts';
import { dropToGround } from '../src/world/geo/ground.ts';
import { NPC_WALK_SPEED, NpcCharacter } from '../src/entities/npc/NpcCharacter.ts';
import { CrowdBody } from '../src/entities/npc/crowdBody.ts';
import type { CharacterDriver, CharacterIntent, DriverContext } from '../src/entities/npc/driver.ts';
import type { NpcAvatar } from '../src/entities/npc/npcAvatar.ts';

const DT = 1 / 60;
const RADII = [40, 80, 120] as const;
const MUTATION = process.argv.find((a) => a.startsWith('--mutate='))?.slice('--mutate='.length) ?? '';

const park = quietly(() => buildHeadlessPark());
const world = park.world;
const physics = world.physics;
// One child alone: the park's own crowd and its pets out of the world, so
// nobody standing about is in the way of a walk this measures.
world.npcs.dispose();
physics.flush();

if (MUTATION === 'slow-walk') {
  const walk = CrowdBody.prototype.walk;
  CrowdBody.prototype.walk = function (this: CrowdBody, vx: number, vz: number, dt: number, hop?: number): void {
    walk.call(this, vx * 0.9, vz * 0.9, dt, hop);
  };
}
if (MUTATION === 'lean-hop') {
  // Each frame in the air, carried 2 cm sideways along world x: a hop that
  // does not rise along her up.
  const walk = CrowdBody.prototype.walk;
  CrowdBody.prototype.walk = function (this: CrowdBody, vx: number, vz: number, dt: number, hop?: number): void {
    walk.call(this, vx, vz, dt, hop);
    if (this.airborne) {
      const f = this.body.feet;
      const vUp = this.body.vUp;
      this.body.place(f.x + 0.02, f.y, f.z);
      this.body.vUp = vUp;
    }
  };
}

/** Clear of everything but the ground for three and a half metres round, on the first bearing that is, with room to walk. */
const ROOM = { radius: 3.5, height: 4 } as const;
const LANE = { radius: 1.2, height: 3 } as const;
function clearOfAllButGround(shape: { radius: number; height: number }, x: number, z: number): boolean {
  // Looked for from just over the terrain there: up leans, so a ray from high
  // above `(x, z)` comes down somewhere else.
  const ground = physics.groundBelow(x, terrainHeight(x, z) + 3, z, 10);
  if (!ground || physics.infoOf(ground.collider)?.what !== 'ground') return false;
  const up = upFor(ground.x, ground.y, ground.z, new Vector3());
  return physics.standsClear(shape, ground.x + up.x * 0.05, ground.y + up.y * 0.05, ground.z + up.z * 0.05, { exclude: ground.collider });
}
/**
 * Open ground about `d` m out: the first bearing (every 5 degrees) at radius
 * `d` that is clear, then the same at radii further from `d`, a metre at a time,
 * out to `band` m either side. What is measured is the lean at the spot it
 * finds, which is read from that spot, so a metre or two off `d` measures the
 * same thing. Exactly `d` m out can be built over on every bearing: seed 5
 * restart 20 of the combined layout has no open bearing at 40.0 m.
 */
function openSpot(d: number, band = 0): { x: number; z: number } | null {
  for (let k = 0; k <= 2 * band; k += 1) {
    const r = d + (k % 2 === 0 ? k / 2 : -(k + 1) / 2);
    for (let deg = 0; deg < 360; deg += 5) {
      const ox = Math.cos((deg * Math.PI) / 180);
      const oz = Math.sin((deg * Math.PI) / 180);
      const x = r * ox;
      const z = r * oz;
      if (!clearOfAllButGround(ROOM, x, z)) continue;
      let lanes = true;
      for (let m = 1; m <= 6 && lanes; m += 1) {
        lanes = clearOfAllButGround(LANE, x + ox * m, z + oz * m) && clearOfAllButGround(LANE, x - oz * m, z + ox * m);
      }
      if (lanes) return { x, z };
    }
  }
  return null;
}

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
const made: NpcCharacter[] = [];

function child(x: number, z: number): { npc: NpcCharacter; driver: TestDriver } {
  // One at a time: the last one out of the world before the next is made.
  for (const old of made.splice(0)) old.dispose();
  const driver = new TestDriver();
  const npc = new NpcCharacter(stubAvatar(), driver, world.physics, x, z, 0, 'npc-hop');
  made.push(npc);
  // A few still frames, so she is settled on the ground before anything is asked.
  for (let f = 0; f < 30; f += 1) step(npc);
  return { npc, driver };
}

function step(npc: NpcCharacter, dt = DT): void {
  elapsed += dt;
  npc.update(dt, elapsed, nobody, false);
  physics.step(dt);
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

const spots = new Map<number, { x: number; z: number }>();
/** How far from each of {@link RADII} {@link openSpot} may look for open ground, metres. */
const RADIUS_BAND = 5;
for (const d of RADII) {
  const spot = openSpot(d, RADIUS_BAND);
  if (!spot) {
    note(`NO OPEN GROUND within ${RADIUS_BAND} m of ${d} m out — nothing measured there. That is a broken harness, not a passing crowd.`);
    failed = true;
    continue;
  }
  spots.set(d, spot);
}
let origin: { x: number; z: number } | null = null;
for (let d = 20; d < 40 && !origin; d += 1) origin = openSpot(d);
if (!origin) {
  note('NO OPEN GROUND between 20 and 40 m out for the control — nothing below means anything.');
  failed = true;
  origin = { x: 0, z: 0 };
}
const control = hopAt(origin.x, origin.z);
note(`CONTROL (${Math.hypot(origin.x, origin.z).toFixed(1)} m out, at (${origin.x.toFixed(2)}, ${origin.z.toFixed(2)})): apex ${control.apex.toFixed(4)} m, drift ${control.drift.toFixed(4)} m, ${control.airborneFrames} frames airborne.`);
if (!(control.apex > 0.4) || control.airborneFrames < 10) {
  note('CONTROL FAILED: she did not hop. Nothing below means anything.');
  failed = true;
}
const originOut = Math.hypot(origin.x, origin.z) || 1;
const walkControl = walkRatio(origin.x, origin.z, origin.x / originOut, origin.z / originOut);
note(`CONTROL (${Math.hypot(origin.x, origin.z).toFixed(1)} m out): walk covered ${walkControl.toFixed(4)} of NPC_WALK_SPEED x time.`);
if (Math.abs(walkControl - 1) > 0.02) {
  note('CONTROL FAILED: on open ground the walk does not cover what it was asked to — the instrument is wrong.');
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
  const spot = spots.get(d);
  if (!spot) continue;
  const hop = hopAt(spot.x, spot.z);
  const lean = (Math.asin(hop.sinLean) * 180) / Math.PI;
  const wanted = hop.apex * hop.sinLean;
  const apexError = Math.abs(hop.apex - control.apex);
  const lateralError = Math.abs(hop.lateral - wanted);
  worstApex = Math.max(worstApex, apexError);
  worstLateral = Math.max(worstLateral, lateralError);
  worstDrift = Math.max(worstDrift, hop.drift);
  const hopBad = apexError > APEX_TOLERANCE || lateralError > LATERAL_TOLERANCE || hop.drift > DRIFT_TOLERANCE;
  note(
    `  hop  d=${Math.hypot(spot.x, spot.z).toFixed(0).padStart(3)} m at (${spot.x.toFixed(1)}, ${spot.z.toFixed(1)}) (lean ${lean.toFixed(1).padStart(4)} deg): apex ${hop.apex.toFixed(4)} m ` +
      `(${(hop.apex - control.apex).toFixed(4)} vs origin), across ${hop.lateral.toFixed(4)} m (wanted ${wanted.toFixed(4)}), ` +
      `drift ${hop.drift.toFixed(4)} m` + (hopBad ? '   <-- FAILED' : ''),
  );
  if (hopBad) failed = true;
  const r = Math.hypot(spot.x, spot.z);
  const ox = spot.x / r;
  const oz = spot.z / r;
  for (const [label, dirX, dirZ] of [['outward', ox, oz], ['tangential', -oz, ox]] as const) {
    const ratio = walkRatio(spot.x, spot.z, dirX, dirZ);
    const error = Math.abs(ratio - 1);
    worstWalk = Math.max(worstWalk, error);
    const walkBad = error > WALK_TOLERANCE;
    note(`  walk d=${r.toFixed(0).padStart(3)} m ${label.padEnd(10)}: covered ${ratio.toFixed(4)} of what was asked` + (walkBad ? '   <-- FAILED' : ''));
    if (walkBad) failed = true;
  }
}

// ------------------------------------------------- put back on her feet
/**
 * **Let go somewhere she does not fit, she is walked to where she does, and
 * never jumps**, even when somebody stops there just before she arrives: the
 * way every child gets off a big ride (`beginScripted` … `endScripted`) and up
 * from a seat. Forced, not waited for: a body is held on the very place she is
 * making for, on the frame before she gets there. `takings` places are taken
 * so, one after another; taken for ever, she must still be on her feet soon.
 */
function putBack(spot: { x: number; z: number }, takings: number): { taken: number; longest: number; from: string; up: number } {
  const { npc } = child(spot.x, spot.z);
  const inside = npc as unknown as { escorting: boolean; escortTo: Vector3 };
  const standing: NpcCharacter[] = [];
  const standAt = (at: Vector3): void => {
    const other = new NpcCharacter(stubAvatar(), new TestDriver(), physics, at.x, at.z, 0, 'npc-hop other');
    other.beginSeated(at.x, at.y, at.z, 0, 0);
    standing.push(other);
    made.push(other);
  };
  npc.beginScripted();
  npc.setScriptedPose(npc.position.x, npc.position.y, npc.position.z, 0);
  standAt(npc.position);
  for (const other of standing) other.update(DT, elapsed, nobody, false);
  physics.step(DT);
  npc.endScripted();
  let taken = 0;
  const lastTaken = new Vector3(Infinity, 0, 0);
  let longest = 0;
  let from = 'nowhere';
  let up = Number.NaN;
  const last = new Vector3().copy(npc.position);
  for (let frame = 0; frame < 1200; frame += 1) {
    if (taken < takings && inside.escorting && !inside.escortTo.equals(lastTaken) && npc.position.distanceTo(inside.escortTo) <= 3 * DT * 1.5) {
      standAt(inside.escortTo);
      lastTaken.copy(inside.escortTo);
      taken += 1;
    }
    for (const other of standing) other.update(DT, elapsed, nobody, false);
    step(npc);
    const went = npc.position.distanceTo(last);
    if (went > longest) {
      longest = went;
      from = `frame ${frame}, after ${taken} taken`;
    }
    last.copy(npc.position);
    if (Number.isNaN(up) && frame > 1 && npc.onOwnFeet) up = frame * DT;
  }
  return { taken, longest, from, up };
}
/** Her walk to it is 3 m/s, 0.05 m a frame; twice that is a jump. */
const PUT_BACK_STEP = 0.1;
const putBackSpot = [...spots.values()][0] ?? origin;
note('');
for (const takings of [0, 1, 2]) {
  const back = putBack(putBackSpot, takings);
  const bad = back.taken !== takings || back.longest > PUT_BACK_STEP || !(back.up < 5);
  note(`  put back on her feet, ${back.taken} of ${takings} places taken as she got there: longest step ${back.longest.toFixed(3)} m (${PUT_BACK_STEP} allowed; ${back.from}), on her own feet after ${back.up.toFixed(2)} s (5 allowed)` + (bad ? '   <-- FAILED' : ''));
  if (bad) failed = true;
}
{
  const back = putBack(putBackSpot, Infinity);
  const bad = back.taken < 3 || !(back.up < 5);
  note(`  every place taken as she got there: she gives up after ${back.taken} and is on her own feet after ${back.up.toFixed(2)} s (at least 3, and 5 s allowed); longest step ${back.longest.toFixed(3)} m (${back.from})` + (bad ? '   <-- FAILED' : ''));
  if (bad) failed = true;
}

note('');
note(
  `Worst apex error ${worstApex.toFixed(4)} m (tolerance ${APEX_TOLERANCE}); worst sideways error ` +
    `${worstLateral.toFixed(4)} m (${LATERAL_TOLERANCE}); worst drift ${worstDrift.toFixed(4)} m (${DRIFT_TOLERANCE}); ` +
    `worst walk error ${worstWalk.toFixed(4)} (${WALK_TOLERANCE}).`,
);
note(
  'What this check does NOT cover: an NPC meeting a solid mid-hop, a deck, an interior, or the ' +
    "crowd's stepping aside — every hop and walk here is one child alone on open ground. A landing's " +
    'give-back onto the radial line is the controller\'s (her body\'s), not measured here.',
);
if (failed) {
  note('');
  note('check:npc-hop FAILED');
}
process.exit(failed ? 1 : 0);
