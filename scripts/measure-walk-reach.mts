/**
 * **Does her step-up agree with the planet? (#643, restated for her body, #891)**
 *
 * Her step is `BUILDING_STEP_UP` (0.62 m), and the question this measures is
 * *which way* that is counted — up the world `y` axis, or along the local up
 * (away from the planet's centre) — and whether the difference ever decides a
 * real stride on the real park. She is a body
 * (`CharacterBody`) and a step is whatever its swept cast lets her climb
 * along her own up, so the question is put to the body:
 *
 * ```
 * node --import ./scripts/ts-extension-resolver-register.mjs scripts/measure-walk-reach.mts
 * ```
 *
 * It drives the **real** `Player` (`realPlayer.mts`) at a sprint, at every
 * frame rate `measure-deck-fallthrough` sweeps and 4 start phases, across
 * every bridge, every station platform and the castle's facade steps, on 16
 * bearings each plus the site's own approach axis, **in the built park's own
 * physics world**. Every frame she is on the ground at both ends is judged
 * against what the world has under her new column — the first solid under it,
 * looked for from two metres over where her feet were (`Physics.groundBelow`),
 * the highest built thing she could have climbed onto:
 *
 * - **world demand**: that surface's height over her old feet, up the world `y`;
 * - **radial demand**: its distance from the planet's centre minus her old
 *   feet's — the rise along her own up, which is the frame #641's grade clause
 *   measures in.
 *
 * A stride is a *continuous climb* when its radial demand is inside
 * `BUILDING_STEP_UP` — an honest foot would take it. Asserted, per site:
 *
 * - **no honest climb refused**: a surface within a radial step above her feet
 *   is one she is up on after the frame (she is not stopped at a rise she may
 *   take) — on it, or past it: on a stair her rounded bottom, wider than three
 *   treads, rides the nose of the step beyond, her feet over the tread under
 *   her middle (counted and said, the most it comes to, never failed). Under
 *   it by more than {@link ON_IT} is refused, and so is a grounded frame she
 *   is held in for {@link STALL_HELD} s (under a quarter of her stride a
 *   frame) with a rise she may take right in front of her ({@link riseAhead};
 *   a frame or two slowed on a stair's nose is a hitch, counted and said). **The surface is the one down
 *   her own column** — from over her feet along her own up. Until 9 Dec it was
 *   asked from two metres up the world's y and read at her (x, z): on the
 *   planet that ray comes down 2 sin(lean) m off her middle (0.35 m at the
 *   bridge) and read the deck or step beside her as the ground under her, so
 *   52,238 frames of seed 5 "refused" a climb she was making at full speed
 *   (`MEASURE_WALK_REACH_COLUMN=world-y` asks it that way again: red);
 * - **no over-tall step admitted**: a surface more than a radial step above
 *   her old feet is never one she stands on after a grounded frame with no
 *   jump (the step leaking, as `measure-hop-clearance` finds against walls);
 * - **not void**: some march climbed onto every site, or it measured nothing.
 *
 * Two more clauses ride along, each with its own control: the **route
 * lattice's** step verdict against the physics rule (`NavGrid` is on the physics
 * world since #891: its edges join two levels whose heights along up are within
 * the body's step; asked of `NavGrid.forEachStep`, the two straight neighbours of
 * every cell — 9 Dec 2026, seed 5: 163,302 pairs, 0 disagree; a world-`y` rule
 * would disagree on 336), and a **deck of known
 * local grade** laid on the planet at six radii and sprinted up and down — she
 * must never be carried more than `LOST_MARGIN` under it (no fall-through) at
 * any grade up to the planner's own `SPRINT_PEAK_GRADE_BUDGET`.
 *
 * `MEASURE_WALK_REACH_MUTATE=`: `no-step` — her step is taken away
 * (`DEFAULT_RULES.stepHeight` = 0.05), so honest climbs must be refused;
 * `any-step` — her step is made 1.5 m, so over-tall steps must be admitted.
 *
 * Only outdoors: indoors up is `+Y` and the two measures are identical.
 */
import './headless-canvas.mjs';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { Physics, PEOPLE_GROUPS } from '../src/physics/Physics.ts';
import { RealPlayer, layTerrainGround } from './realPlayer.mts';
import { RadialRamp } from './lib/radialRamp.mts';
import {
  BUILDING_STEP_UP,
  MAX_FRAME_DELTA,
  PLAYER_RADIUS,
  SPRINT_PEAK_GRADE_BUDGET,
} from '../src/core/constants.ts';
import { GROUND_SPHERE_RADIUS } from '../src/world/parkSize.ts';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';
import {
  BUILDING_CENTRE_X,
  BUILDING_CENTRE_Z,
  ENTRANCE_RAMP,
} from '../src/world/building/layout.ts';
import { isOutdoors, upFor } from '../src/world/up.ts';
import { Vector3 } from 'three';
import { NavGrid, NAV_CELL as navCellSize } from '../src/world/NavGrid.ts';
import { PLAYER_PUT_DOWN } from '../src/entities/Player.ts';
import { GARDEN_PLAY_BOUNDARY } from '../src/world/boundary.ts';
import { terrainHeight } from '../src/world/terrain.ts';
import { DEFAULT_RULES, narrowTopped } from '../src/physics/CharacterBody.ts';

const R = GROUND_SPHERE_RADIUS;
const radiusOf = (x: number, y: number, z: number): number => Math.hypot(x, y + R, z);

const { world } = quietly(() => buildHeadlessPark());
const physics = world.physics;
physics.flush();

// --- nav against physics ------------------------------------------------------
// `NavGrid` decides steps without calling the sampler: its edges, its line walk
// and its level separation compare two heights against `BUILDING_STEP_UP`. If
// that comparison is world-`y` while the reach is radial, a tapped route walks
// her up a step her feet refuse (or round one they would take). Every pair of
// 8-neighbour nodes on the garden lattice is asked of the grid's own
// `stepAdmits` and compared with the physics' rule — the radial rise between the
// two, which is what the reach spends once the reference is carried.
const navGrid = new NavGrid(world.physics, PLAYER_PUT_DOWN, GARDEN_PLAY_BOUNDARY, world.routeConnectors);
navGrid.canStandAt(0, 0, 0);
const grid = navGrid as unknown as {
  cells: number;
  originX: number;
  originZ: number;
  blocked: Uint8Array;
  levelStart: Int32Array;
  nodeHeight: Float32Array;
  /** Per node: 0 when it stands at its cell's centre, else which off-centre point of the cell its body fits at. */
  nodeSample: Uint8Array;
  /** A step touching an off-centre node is also walked against the world: whether her body fits all along it. */
  stepClear: (a: number, b: number) => boolean;
  /** The lattice's own neighbours of a node: every level it steps to, the connector edges too (`NavGrid.forEachStep`). */
  forEachStep: (node: number, visit: (neighbour: number, cost: number, via: number) => void) => void;
};
let navPairs = 0;
/**
 * Pairs with an end standing off its cell's centre. The lattice joins those
 * only if the step rule admits them AND her body fits all along the step
 * (`NavGrid`'s `stepClear`: two off-centre stand points can sit either side of
 * a thin wall). So their expected verdict is the physics' rule and the walk;
 * the step-rule half is asserted exactly as for every other pair. Counted, and
 * the ones the walk alone refused said, on every run.
 */
let navPartialPairs = 0;
let navPartialWalkRefused = 0;
let navDisagree = 0;
let navUpRefused = 0;
let worldDisagree = 0;
let firstNav: string | null = null;
for (let cz = 0; cz < grid.cells; cz += 1) {
  for (let cx = 0; cx < grid.cells; cx += 1) {
    const cell = cz * grid.cells + cx;
    if (grid.blocked[cell] === 1) continue;
    // The two straight neighbours: their verdict is the step rule alone (a diagonal also needs somewhere to
    // stand in both cells whose corner it cuts, which is not about heights). The grid's own verdict is the
    // set of nodes `forEachStep` visits from `a` — the route lattice no longer has the `stepAdmits` / `hopBand`
    // of the old engine's (#891: a step joins two levels whose heights ALONG UP are within the body's step).
    for (const [dx, dz] of [[1, 0], [0, 1]] as const) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= grid.cells || nz >= grid.cells) continue;
      const other = nz * grid.cells + nx;
      if (grid.blocked[other] === 1) continue;
      for (let a = grid.levelStart[cell]!; a < grid.levelStart[cell + 1]!; a += 1) {
        const admitted = new Set<number>();
        grid.forEachStep.call(navGrid, a, (neighbour) => admitted.add(neighbour));
        for (let b = grid.levelStart[other]!; b < grid.levelStart[other + 1]!; b += 1) {
          const ha = grid.nodeHeight[a]!;
          const hb = grid.nodeHeight[b]!;
          const cellSize = navCellSize;
          const pax = grid.originX + cx * cellSize;
          const paz = grid.originZ + cz * cellSize;
          const pbx = grid.originX + nx * cellSize;
          const pbz = grid.originZ + nz * cellSize;
          const radial = radiusOf(pbx, hb, pbz) - radiusOf(pax, ha, paz);
          const physics = Math.abs(radial) <= BUILDING_STEP_UP;
          const worldRule = Math.abs(hb - ha) <= BUILDING_STEP_UP;
          const nav = admitted.has(b);
          let expected = physics;
          if (grid.nodeSample[a] !== 0 || grid.nodeSample[b] !== 0) {
            navPartialPairs += 1;
            if (physics && !grid.stepClear.call(navGrid, a, b)) {
              navPartialWalkRefused += 1;
              expected = false;
            }
          }
          navPairs += 1;
          if (worldRule !== physics) worldDisagree += 1;
          if (nav !== expected) {
            navDisagree += 1;
            if (nav && !expected) navUpRefused += 1;
            firstNav ??=
              `(${pax.toFixed(1)}, ${paz.toFixed(1)}) y=${ha.toFixed(3)} -> (${pbx.toFixed(1)}, ` +
              `${pbz.toFixed(1)}) y=${hb.toFixed(3)}: world dy ${(hb - ha).toFixed(3)}, radial ` +
              `${radial.toFixed(3)} — nav ${nav ? 'admits' : 'refuses'}, physics ${physics ? 'admits' : 'refuses'}` +
              (expected !== physics ? ', but her body does not fit along the step' : '');
          }
        }
      }
    }
  }
}

const DELTAS = [MAX_FRAME_DELTA, 1 / 15, 1 / 20, 1 / 30, 1 / 60];
const PHASES = Array.from({ length: 4 }, (_, i) => i / 4);
const BEARINGS = Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2);
const HALF_RUN = 16;

interface Site {
  readonly label: string;
  readonly x: number;
  readonly z: number;
  /**
   * The bearings the site is marched on: the 16 fixed compass bearings plus
   * the site's **own approach axis, read off the built geometry** — a bridge's
   * path direction, the facade steps' climbing axis. A narrow, long climb is
   * only climbable along its axis; marched 9 degrees off it, every run meets
   * the hump side-on as a 2-4 m cliff and nothing is measured. That is what
   * seed 5's bridge did (path at 144 deg, between the compass's 135 and
   * 157.5) — the instrument had assumed the old park's bridges happened to
   * line up with a compass bearing.
   */
  readonly bearings: readonly number[];
  /** How far out each march starts: past the end of the site's own climb. */
  readonly halfRun: number;
}

/** A bearing (`dx = sin b`, `dz = cos b`) and its reverse, from a plan direction. */
const axisBearings = (dirX: number, dirZ: number): number[] => {
  const b = Math.atan2(dirX, dirZ);
  return [b, b + Math.PI];
};

/** How far `covers` holds out from (x, z) along a plan direction, both ways — the climb's own length. */
function coveredReach(covers: (x: number, z: number) => boolean, x: number, z: number, dirX: number, dirZ: number): number {
  let reach = 0;
  for (const sign of [1, -1]) {
    let t = 0;
    while (t < 200 && covers(x + sign * dirX * t, z + sign * dirZ * t)) t += 0.05;
    reach = Math.max(reach, t);
  }
  return reach;
}

const sites: Site[] = [];
for (const c of world.train.crossings) {
  const bridge = world.train.bridges.find((b) => b.deckCovers(c.x, c.z));
  if (bridge) {
    const reach = coveredReach((x, z) => bridge.covers(x, z), c.x, c.z, c.pathDirX, c.pathDirZ);
    sites.push({
      label: `bridge @(${c.x.toFixed(1)}, ${c.z.toFixed(1)})`,
      x: c.x,
      z: c.z,
      bearings: [...BEARINGS, ...axisBearings(c.pathDirX, c.pathDirZ)],
      halfRun: Math.max(HALF_RUN, reach + 2),
    });
  }
}
for (const s of world.train.stationTapAreas()) {
  sites.push({ label: `station @(${s.x.toFixed(1)}, ${s.z.toFixed(1)})`, x: s.x, z: s.z, bearings: BEARINGS, halfRun: HALF_RUN });
}
{
  const fp = ENTRANCE_RAMP.footprint;
  const x = BUILDING_CENTRE_X + (fp.minX + fp.maxX) / 2;
  const z = BUILDING_CENTRE_Z + (fp.minZ + fp.maxZ) / 2;
  // Facade-local to world on the plan is a pure translation (`facadeX`/`facadeZ`;
  // the castle frame's bearing is 0), so the ramp's local axis is the world one.
  const axis = ENTRANCE_RAMP.axis === 'z' ? axisBearings(0, 1) : axisBearings(1, 0);
  sites.push({ label: `facade steps @(${x.toFixed(1)}, ${z.toFixed(1)})`, x, z, bearings: [...BEARINGS, ...axis], halfRun: HALF_RUN });
}


interface Tally {
  /** Frames climbing onto a built surface she could take (radial rise within a step). */
  continuous: number;
  worstWorld: number;
  worstRadial: number;
  /** Honest climbs (radial rise within a step) she did not end the frame standing on. */
  wrongRefusals: number;
  /** Radially too-tall steps she ended a grounded frame standing on (or over). */
  wrongAdmissions: number;
  /** Honest climbs she ended up past: her feet over the surface under her middle, on the nose of the step beyond. */
  onNoses: number;
  /** …and the most her feet were over that surface, metres. */
  highestOverTread: number;
  /** Times she was held {@link STALL_HELD} s (under {@link STALLED} of her stride a frame) with a rise she may take right in front of her: refused. */
  stalls: number;
  /** …and every frame of those, held or not (one frame slowed on a stair's nose is a hitch). */
  stallFrames: number;
  /** Grounded frames she was stopped in at all, whatever was in front of her (what {@link stalls} were looked for in). */
  stopped: number;
  firstStall: string | null;
  firstWrong: string | null;
  /** The smallest radial rise of a climb too tall to take — what a VOID site was met with instead. */
  smallestCliff: number;
  smallestCliffAt: string | null;
  /**
   * Marches not walked: their start was inside a building, where no put-down
   * fits her body (it hands back the spot it was asked, with her under the
   * building's surface), so every frame of the march would read as a climb
   * refused that no child could ever meet.
   */
  insideStarts: number;
  firstInside: string | null;
  /** Marches walked. */
  runs: number;
  frames: number;
}

/** How far over her feet's old place the ground under her new column is looked for from, metres. */
const LOOK_FROM = 2;
/** She stands on a surface when her feet are this close to it, radially, metres: a skin and the terrain's wobble. */
const ON_IT = 0.05;
/** Her sprint, metres a second: the stride a frame asks for. */
const SPRINT = 5.5;
/** A grounded frame that made less than this share of her stride along the march is one she was stopped in. */
const STALLED = 0.25;
/** Stopped at a rise she may take for this long, seconds, she is refused it; shorter is a hitch. */
const STALL_HELD = 0.2;
/** How far ahead of her middle, along her march laid on her ground, a rise she is stopped at is looked for (her radius is 0.62). */
const AHEAD = [0.2, 0.4, 0.6, 0.75];
const _march = new Vector3();
const _aheadUp = new Vector3();
/** Her body, for whether she fits standing on a rise in front of her. */
const HER_SHAPE = { radius: PLAYER_RADIUS, height: KID_HEIGHT };
/** No steeper than this is a top she stands on: her controller's climb. */
const COS_STANDS = Math.cos((DEFAULT_RULES.maxClimbDeg * Math.PI) / 180);
/**
 * **A rise she may take right in front of her**: going out from her middle
 * along her march laid on her ground ({@link AHEAD}), the first built surface
 * more than {@link ON_IT} over her feet along her own up, each looked for down
 * its own column. It is one she may take when it is within her step, a top
 * she stands on (no steeper than her climb — a wall's face, met by a ray
 * down it, is not), and her body fits standing on it there. A rise too tall,
 * or steep, or with no room for her on it is what stopped her, and ends the
 * look. Bare ground is a hillside, never a step. **Nor is an edge**: a top
 * narrower than her foot (a fence's rail) she hops and never steps onto —
 * her step's own rule, `narrowTopped`, asked here rather than restated.
 */
function riseAhead(at: { x: number; y: number; z: number }, up: Vector3, dx: number, dz: number): { rise: number; what: string } | null {
  _march.set(dx, 0, dz).addScaledVector(up, -(dx * up.x + dz * up.z)).normalize();
  for (const reach of AHEAD) {
    const x = at.x + _march.x * reach + up.x * LOOK_FROM;
    const y = at.y + _march.y * reach + up.y * LOOK_FROM;
    const z = at.z + _march.z * reach + up.z * LOOK_FROM;
    const u = upFor(x, y, z, _aheadUp);
    const hit = physics.world.castRayAndGetNormal(new physics.R.Ray({ x, y, z }, { x: -u.x, y: -u.y, z: -u.z }), LOOK_FROM + 3, true, physics.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, her.insides.body.collider);
    if (!hit) continue;
    const what = physics.infoOf(hit.collider)?.what ?? '?';
    if (what === 'ground') continue;
    const sx = x - u.x * hit.timeOfImpact;
    const sy = y - u.y * hit.timeOfImpact;
    const sz = z - u.z * hit.timeOfImpact;
    const rise = radiusOf(sx, sy, sz) - radiusOf(at.x, at.y, at.z);
    if (rise <= ON_IT) continue;
    const flat = hit.normal.x * u.x + hit.normal.y * u.y + hit.normal.z * u.z >= COS_STANDS;
    const fits = flat && rise <= BUILDING_STEP_UP && !narrowTopped(hit.collider, u) && physics.standsClear(HER_SHAPE, sx + u.x * 0.02, sy + u.y * 0.02, sz + u.z * 0.02, { people: false, exclude: her.insides.body.collider });
    return fits ? { rise, what } : null;
  }
  return null;
}

const mutate = process.env['MEASURE_WALK_REACH_MUTATE'] ?? '';
/**
 * `MEASURE_WALK_REACH_COLUMN=world-y` — the ground under her looked for from
 * two metres up the world's y and read at her (x, z), as before 9 Dec: on the
 * planet that ray comes down 2 sin(lean) m off her middle. Said on stderr.
 */
const COLUMN_FROM_WORLD_Y = process.env['MEASURE_WALK_REACH_COLUMN'] === 'world-y';
if (COLUMN_FROM_WORLD_Y) process.stderr.write('measure-walk-reach: MEASURE_WALK_REACH_COLUMN=world-y — the ground under her is read off her column 2 sin(lean) m away, as before 9 Dec\n');
const _up = new Vector3();
if (!['', 'no-step', 'any-step'].includes(mutate)) throw new Error(`MEASURE_WALK_REACH_MUTATE=${mutate}: expected no-step or any-step`);

// The mutation is made before her body is built: the controller takes its step when it is made.
const rules = DEFAULT_RULES as { stepHeight: number };
if (mutate === 'no-step') rules.stepHeight = 0.05;
if (mutate === 'any-step') rules.stepHeight = 1.5;
// **People out of the world**: this measure is of the built steps, and a
// child standing in her way is not one — a crowd child (Bodhi) on the station
// platform at (21.67, -78.84) held her still for 556 frames of the marches,
// "a step refused" with no step refusing her. Whether people block her is
// theirs to measure (everyone is solid, Jim 8 Dec); said on every run.
let peopleOut = 0;
world.physics.world.forEachCollider((c) => {
  if (c.isEnabled() && c.collisionGroups() === PEOPLE_GROUPS) {
    c.setEnabled(false);
    peopleOut += 1;
  }
});
world.physics.stepWorld();
process.stderr.write(`measure-walk-reach: ${peopleOut} people taken out of the world — the steps are measured, not who stands on them\n`);
const her = quietly(() => new RealPlayer(world.physics, 0, 0));

const report: { site: Site; lean: number; tally: Tally }[] = [];


for (const site of sites) {
  if (!isOutdoors(site.x, site.z)) continue;
  const tally: Tally = {
    continuous: 0,
    worstWorld: -Infinity,
    worstRadial: -Infinity,
    wrongRefusals: 0,
    wrongAdmissions: 0,
    onNoses: 0,
    highestOverTread: 0,
    stalls: 0,
    stallFrames: 0,
    stopped: 0,
    firstStall: null,
    firstWrong: null,
    insideStarts: 0,
    firstInside: null,
    smallestCliff: Infinity,
    smallestCliffAt: null,
    runs: 0,
    frames: 0,
  };
  for (const bearing of site.bearings) {
    const dx = Math.sin(bearing);
    const dz = Math.cos(bearing);
    for (const delta of DELTAS) {
      for (const phase of PHASES) {
        const offset = phase * 0.925;
        const sx = site.x - dx * (site.halfRun + offset);
        const sz = site.z - dz * (site.halfRun + offset);
        her.teleportTo(sx, terrainHeight(sx, sz), sz, bearing);
        // Settle on whatever is under her (the put-down rule may have moved her), at rest.
        for (let f = 0; f < 3; f += 1) her.step(1 / 60, 0, 0, false);
        // **A start inside a building is not a march.** Sixteen metres either
        // side of a site can fall inside a building's walls (seed 5 restart 20:
        // the station at (44.6, -21.0) and the reptile house 16 m off it, its
        // inside a ring of walls and plinth). There the put-down finds nowhere
        // her body fits and says so, she is left at the ground under the
        // building's surface, and every frame of the march then reads as a
        // climb refused — 3,200 of them, none a step a child could walk to.
        // Asked down her own column, as the march asks: a built surface over
        // her feet at the start is her inside it. Counted and said per site.
        {
          const at = her.position;
          const u = upFor(at.x, at.y, at.z, _up);
          const over = physics.groundBelow(at.x + u.x * LOOK_FROM, at.y + u.y * LOOK_FROM, at.z + u.z * LOOK_FROM, LOOK_FROM + 3, { people: false });
          if (over !== null && physics.infoOf(over.collider)?.what !== 'ground' && radiusOf(over.x, over.y, over.z) - radiusOf(at.x, at.y, at.z) > ON_IT) {
            tally.insideStarts += 1;
            tally.firstInside ??=
              `(${at.x.toFixed(2)}, ${at.y.toFixed(3)}, ${at.z.toFixed(2)}), ${(radiusOf(over.x, over.y, over.z) - radiusOf(at.x, at.y, at.z)).toFixed(3)} m under ` +
              `${physics.infoOf(over.collider)?.what ?? 'a solid'}`;
            continue;
          }
        }
        tally.runs += 1;
        const frames = Math.ceil((2 * site.halfRun) / (5.5 * delta));
        let last = { x: her.position.x, y: her.position.y, z: her.position.z, airborne: her.insides.airborne };
        let stalledFor = 0;
        for (let f = 0; f < frames; f += 1) {
          her.step(delta, dx, dz, true);
          tally.frames += 1;
          const now = { x: her.position.x, y: her.position.y, z: her.position.z, airborne: her.insides.airborne };
          if (!last.airborne && !now.airborne) {
            // Down her own column: from over her feet along her own up. Asked
            // from LOOK_FROM straight up the world's y, the ray came down the
            // planet's up 2 sin(lean) m off her middle — 0.35 m at the bridge —
            // and read the deck beside her as the ground under her.
            const u = upFor(now.x, now.y, now.z, _up);
            const top = COLUMN_FROM_WORLD_Y
              ? physics.groundBelow(now.x, now.y + LOOK_FROM, now.z, LOOK_FROM + 3, { people: false })
              : physics.groundBelow(now.x + u.x * LOOK_FROM, now.y + u.y * LOOK_FROM, now.z + u.z * LOOK_FROM, LOOK_FROM + 3, { people: false });
            // Bare ground is offered unconditionally — a hillside is never "out of reach".
            const built = top !== null && physics.infoOf(top.collider)?.what !== 'ground';
            if (top !== null && built) {
              const radialDemand = (COLUMN_FROM_WORLD_Y ? radiusOf(now.x, top.y, now.z) : radiusOf(top.x, top.y, top.z)) - radiusOf(last.x, last.y, last.z);
              const worldDemand = top.y - last.y; // flat-ok: the world-y rise is the measured quantity — this check's question is that against the radial one
              if (radialDemand > 1e-6) {
                const honest = radialDemand <= BUILDING_STEP_UP;
                // How far the surface under her middle is over her feet, along up:
                // over ON_IT and she did not get up onto it; under -ON_IT and she
                // is up past it, her rounded bottom on the nose of the step
                // beyond (a stair's treads are narrower than she is).
                const under = (COLUMN_FROM_WORLD_Y ? radiusOf(now.x, top.y, now.z) : radiusOf(top.x, top.y, top.z)) - radiusOf(now.x, now.y, now.z);
                const on = COLUMN_FROM_WORLD_Y ? Math.abs(under) < ON_IT : under < ON_IT;
                if (honest && under < -ON_IT) {
                  tally.onNoses += 1;
                  tally.highestOverTread = Math.max(tally.highestOverTread, -under);
                }
                if (honest) {
                  tally.continuous += 1;
                  tally.worstWorld = Math.max(tally.worstWorld, worldDemand);
                  tally.worstRadial = Math.max(tally.worstRadial, radialDemand);
                } else if (radialDemand < tally.smallestCliff) {
                  tally.smallestCliff = radialDemand;
                  tally.smallestCliffAt = `(${now.x.toFixed(2)}, ${now.z.toFixed(2)}) onto y=${top.y.toFixed(3)} from y=${last.y.toFixed(3)}`;
                }
                if (honest && !on) tally.wrongRefusals += 1;
                if (!honest && on) tally.wrongAdmissions += 1;
                if (honest !== on) {
                  tally.firstWrong ??=
                    `at (${now.x.toFixed(2)}, ${now.z.toFixed(2)}), ${(1 / delta).toFixed(0)} fps: surface y=${top.y.toFixed(3)} ` +
                    `(${physics.infoOf(top.collider)?.what ?? '?'}), her old feet y=${last.y.toFixed(3)}, new feet y=${now.y.toFixed(3)} — ` +
                    `world demand ${worldDemand.toFixed(3)}, radial demand ${radialDemand.toFixed(3)}, ${honest ? 'honest but she is not on it' : 'over-tall but she is on it'}`;
                }
              }
            }
          }
          // **Stopped at a rise she may take** — what a child sees as being
          // refused a step: walking, and not moving, with a step she can take
          // right in front of her. Asked ahead of her, not down her column: a
          // body stopped short of a step never has it under its middle (her
          // radius is 0.62 m), so asked only down her column a refusal could
          // not be seen at all (`MUTATE=no-step` measured 0 of them).
          // Held, not a stumble: one frame slowed on a stair's nose is a
          // hitch (counted and said); held at it for STALL_HELD is refused.
          let stalledNow = false;
          if (!COLUMN_FROM_WORLD_Y && !last.airborne && !now.airborne && f > 0) {
            const progress = ((now.x - last.x) * dx + (now.z - last.z) * dz) / (SPRINT * delta);
            if (progress < STALLED) {
              tally.stopped += 1;
              const ahead = riseAhead(now, upFor(now.x, now.y, now.z, _up), dx, dz);
              if (ahead && ahead.rise <= BUILDING_STEP_UP) {
                stalledNow = true;
                tally.stallFrames += 1;
                if (stalledFor < STALL_HELD && stalledFor + delta >= STALL_HELD) {
                  tally.stalls += 1;
                  tally.firstStall ??= `at (${now.x.toFixed(2)}, ${now.y.toFixed(3)}, ${now.z.toFixed(2)}), ${(1 / delta).toFixed(0)} fps: held ${STALL_HELD} s (${(progress * 100).toFixed(0)}% of her stride) with ${ahead.what} ${ahead.rise.toFixed(3)} m up in front of her`;
                }
                stalledFor += delta;
              }
            }
          }
          if (!stalledNow) stalledFor = 0;
          last = now;
        }
      }
    }
  }
  const lean = (Math.asin(Math.min(1, Math.hypot(site.x, site.z) / R)) * 180) / Math.PI;
  report.push({ site, lean, tally });
}

console.log('\nWalk reach, world-y against radial, on the real park (#643), her body\n');
console.log('  site                                   r(m)  lean   runs   frames  climbs  worst world  worst radial  refused  admitted');
let refusals = 0;
let admissions = 0;
let worstWorld = -Infinity;
let worstRadial = -Infinity;
for (const { site, lean, tally } of report) {
  refusals += tally.wrongRefusals + tally.stalls;
  admissions += tally.wrongAdmissions;
  worstWorld = Math.max(worstWorld, tally.worstWorld);
  worstRadial = Math.max(worstRadial, tally.worstRadial);
  console.log(
    `  ${site.label.padEnd(38)} ${Math.hypot(site.x, site.z).toFixed(1).padStart(5)} ` +
      `${lean.toFixed(1).padStart(5)} ${String(tally.runs).padStart(6)} ${String(tally.frames).padStart(8)} ` +
      `${String(tally.continuous).padStart(7)} ` +
      `${tally.worstWorld.toFixed(3).padStart(12)} ${tally.worstRadial.toFixed(3).padStart(13)} ` +
      `${String(tally.wrongRefusals + tally.stalls).padStart(8)} ${String(tally.wrongAdmissions).padStart(9)}`,
  );
  if (tally.firstWrong) console.log(`      first disagreement: ${tally.firstWrong}`);
  if (tally.insideStarts > 0) console.log(`      ${tally.insideStarts} march(es) not walked: each started inside a building, where no put-down fits her — first at ${tally.firstInside}`);
  console.log(`      stopped in ${tally.stopped} grounded frame(s); ${tally.stallFrames} with a rise she may take in front of her, held there ${STALL_HELD} s ${tally.stalls} time(s)${tally.firstStall ? ` — first ${tally.firstStall}` : ''}`);
}
console.log(
  `\n  worst world demand ${worstWorld.toFixed(3)} (margin ${(BUILDING_STEP_UP - worstWorld).toFixed(3)} m), ` +
    `worst radial demand ${worstRadial.toFixed(3)} (margin ${(BUILDING_STEP_UP - worstRadial).toFixed(3)} m)`,
);
console.log(
  `  nav lattice: ${navPairs} neighbour node pairs; ${navDisagree} where NavGrid's step verdict ` +
    `disagrees with the physics (${navUpRefused} routed over a rise the feet refuse); control: a ` +
    `world-y rule would disagree on ${worldDisagree}`,
);
if (firstNav) console.log(`      first: ${firstNav}`);
process.stderr.write(
  `measure-walk-reach: nav lattice: ${navPartialPairs} pair(s) have an end standing off its cell's centre; ` +
    `${navPartialWalkRefused} of them the step rule admits but her body does not fit along, so the lattice must refuse them\n`,
);
console.log(`  honest climbs (radial rise <= BUILDING_STEP_UP) refused — she ended the frame under it, or stopped with it in front of her: ${refusals}`);
{
  const noses = report.reduce((n, r) => n + r.tally.onNoses, 0);
  const highest = report.reduce((m, r) => Math.max(m, r.tally.highestOverTread), 0);
  console.log(`  marches not walked because they started inside a building: ${report.reduce((n, r) => n + r.tally.insideStarts, 0)} of ${report.reduce((n, r) => n + r.tally.insideStarts + r.tally.runs, 0)}`);
  console.log(`  …and ${noses} she ended up past, her feet over the surface under her middle (on the nose of the next step) by at most ${highest.toFixed(3)} m — up, not refused`);
}
console.log(`  radially over-tall steps she ended a grounded frame on: ${admissions}\n`);


// --- the same physics, on a ramp far from the park's centre -----------------
// No ramp on this park stands further out than ~53 m, so the real-park table
// above cannot say what happens where the lean is large. This builds one: a
// deck whose **local** grade is exactly `g` (its distance from the planet's
// centre rises `g` metres per metre of ground, `lib/radialRamp.mts`),
// `DECK_LIFT` over the ground, laid along the -x axis and climbing towards the
// park, as a closed slab of triangles (a bridge deck's own shape), and
// sprinted up and down by the same real `Player`.

const DECK_LIFT = 6;
const DECK_LENGTH = 20;
const DECK_HALF_WIDTH = 3;
/** How far under the deck's surface her feet may be, over it, before she has lost it. The real failure is six metres. */
const LOST_MARGIN = 0.05;
const SYNTH_GRADES = [0.1, 0.2, 0.3, 0.357, 0.4, 0.5, 0.512, 0.6, 0.67, 0.8, 1.0, 1.2, 1.4, 1.6];
const SYNTH_RADII = [0, 30, 60, 94, 117, 140];

function syntheticLosses(far: number, grade: number, inward: boolean): { lost: number; runs: number; first: string | null } {
  const deck = new RadialRamp({
    x0: -Math.max(far, DECK_LENGTH),
    rise: grade,
    length: DECK_LENGTH,
    clearance: DECK_LIFT,
    halfWidth: DECK_HALF_WIDTH,
    thickness: 0.3,
    segment: 0.25,
  });
  const physics = new Physics();
  const foot = deck.surface(deck.a0, 0);
  const head = deck.surface(deck.a1, 0);
  // The ground under the deck, so a child who falls through it lands somewhere, metres down.
  layTerrainGround(physics, Math.min(foot.x, head.x) - 4, Math.max(foot.x, head.x) + 4, -DECK_HALF_WIDTH - 4, DECK_HALF_WIDTH + 4, 0.5);
  deck.build(physics);
  const rider = new RealPlayer(physics, foot.x, foot.z);
  const metre = 1 / deck.r0;
  let lost = 0;
  let runs = 0;
  let first: string | null = null;
  for (const delta of DELTAS) {
    for (const phase of PHASES) {
      runs += 1;
      const offset = (1 + phase * 0.925) * metre;
      const a = inward ? deck.a0 + offset : deck.a1 - offset;
      const start = deck.surface(a, 0, -0.02);
      rider.teleportTo(start.x, start.y, start.z, inward ? Math.PI / 2 : -Math.PI / 2);
      for (let f = 0; f < 3; f += 1) rider.step(1 / 60, 0, 0, false);
      const frames = Math.ceil((DECK_LENGTH * 1.2) / (5.5 * delta));
      for (let f = 0; f < frames; f += 1) {
        rider.step(delta, inward ? 1 : -1, 0, true);
        const m = deck.measure(rider.position);
        if (m.over && !m.inHole && -m.height > LOST_MARGIN) {
          lost += 1;
          first ??=
            `r=${far} local grade ${grade} ${inward ? 'up (towards the park)' : 'down'} at ${(1 / delta).toFixed(0)} fps: ` +
            `her feet are ${(-m.height).toFixed(3)} m under the deck's surface, ${((m.a - deck.a0) * deck.r0).toFixed(2)} m along it`;
          break;
        }
      }
    }
  }
  physics.dispose();
  return { lost, runs, first };
}

console.log('  A deck of known LOCAL grade, sprinted up towards the park, far from its centre:\n');
console.log('    r(m)  lean   steepest local grade with no fall-through (up / down)');
const firstFalls: string[] = [];
const synthCeilings = new Map<number, number>();
for (const far of SYNTH_RADII) {
  const ceilingFor = (inward: boolean): number => {
    let best = 0;
    for (const g of SYNTH_GRADES) {
      const out = syntheticLosses(Math.max(far, DECK_LENGTH), g, inward);
      if (out.lost > 0) {
        if (out.first) firstFalls.push(out.first);
        break;
      }
      best = g;
    }
    return best;
  };
  const up = ceilingFor(true);
  const down = ceilingFor(false);
  synthCeilings.set(far, up);
  const lean = (Math.asin(Math.max(far, DECK_LENGTH) / R) * 180) / Math.PI;
  console.log(`    ${String(Math.max(far, DECK_LENGTH)).padStart(4)} ${lean.toFixed(1).padStart(5)}   ${up.toFixed(3)} / ${down.toFixed(3)}`);
}
if (firstFalls.length) console.log(`\n    first fall-through at each radius:\n      ${firstFalls.join('\n      ')}`);
console.log();

// --- verdicts -----------------------------------------------------------------
const failures: string[] = [];
for (const { site, tally } of report) {
  // A site the marches never climbed onto measured nothing; say so loudly
  // rather than counting its zeros as agreement.
  if (tally.continuous === 0) {
    failures.push(
      `VOID: no climb onto ${site.label} was measured at all` +
        (tally.smallestCliffAt
          ? ` — every march met it as a cliff; the lowest was a radial rise of ${tally.smallestCliff.toFixed(3)} m ` +
            `(BUILDING_STEP_UP ${BUILDING_STEP_UP}) at ${tally.smallestCliffAt}`
          : ' — no march met a built surface above her at all'),
    );
  }
}
if (navPairs === 0) failures.push('VOID: the nav lattice had no neighbour pairs to compare');
if (worldDisagree === 0) failures.push('VOID: control — a world-y step rule agrees with the radial one on every pair, so this park cannot tell them apart');
if (navDisagree > 0) failures.push(`${navDisagree} nav lattice pair(s) disagree with the physics about a step (${navUpRefused} route her up a rise her feet refuse)`);
if (refusals > 0) failures.push(`${refusals} honest climb(s) (radial rise within BUILDING_STEP_UP) refused: she ended under the surface, or stopped with it in front of her`);
if (admissions > 0) failures.push(`${admissions} radially over-tall step(s) ended with her standing on the surface`);
for (const [far, up] of synthCeilings) {
  if (up < SPRINT_PEAK_GRADE_BUDGET) {
    failures.push(
      `at r=${Math.max(far, DECK_LENGTH)} m a sprinting child falls through a ramp of local grade ` +
        `${up === 0 ? SYNTH_GRADES[0] : SYNTH_GRADES[SYNTH_GRADES.indexOf(up) + 1]} — inside the planner's own ` +
        `SPRINT_PEAK_GRADE_BUDGET (${SPRINT_PEAK_GRADE_BUDGET.toFixed(3)})`,
    );
  }
}
for (const f of failures) console.error(`FAIL: ${f}`);
if (failures.length === 0) console.log('  walk reach OK\n');
process.exit(failures.length > 0 ? 1 : 0);
