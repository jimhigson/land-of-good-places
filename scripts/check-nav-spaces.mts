/**
 * **`check:nav-spaces` — a room furnished in another space never rebuilds the
 * park's route lattice** (step 1 follow-up of the 120 fps plan,
 * `docs/perf/FRAME-DROPS-2026-11.md`).
 *
 * ```
 * pnpm run check:nav-spaces
 * NAV_SPACES_MUTATE=whole pnpm run check:nav-spaces   # patching off (every change rebuilds whole): must go red
 * ```
 *
 * Every interior is a lazy room now: its colliders are registered the moment
 * she first walks in, hundreds of them in one burst, 279 m or more from the
 * park. QA on #759 measured what that did: a **459–517 ms** frame about 3.4 s
 * after she first entered the castle, when a park child's next route plan found
 * the park lattice behind the collision world's revision and rebuilt the whole
 * park (`NavGrid.ensureLattice`). The floors are disjoint spaces; a solid in one
 * changes nothing in another.
 *
 * So: build the park children's lattice exactly as `JourneyPlanner` builds it,
 * register a real room's worth of solids where that room stands (copied from
 * the reptile house's own colliders in the physics world — same count, same
 * shapes, same place), ask
 * the lattice a question as a route plan would, and assert **0 whole rebuilds**
 * and a lattice identical to a whole rebuild. Then the control: the same
 * colliders moved into the park must be seen — the lattice must change — or
 * this check could not see anything at all.
 */
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { NAV_GRID_BUILDS, NavGrid } from '../src/world/NavGrid.ts';
import { GARDEN_PLAY_BOUNDARY } from '../src/world/boundary.ts';
import { PLAYER_PUT_DOWN } from '../src/entities/Player.ts';
import { terrainHeight } from '../src/world/terrain.ts';
import type { Collider, ColliderDesc } from '../src/physics/Physics.ts';

const MUTATE = process.env['NAV_SPACES_MUTATE'] ?? '';
if (MUTATE !== '' && MUTATE !== 'whole') throw new Error(`NAV_SPACES_MUTATE=${MUTATE}: the only mutation is 'whole'`);

let failures = 0;
const say = (ok: boolean, line: string): void => {
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${line}`);
};

const { world } = quietly(() => buildHeadlessPark());
const physics = world.physics;
await world.reptileHouse.furnish();
physics.flush();

// The room: every still collider the reptile house's hall registered, as a
// description that makes the same solid again.
const room: ColliderDesc[] = [];
let roomX = 0;
let roomZ = 0;
// Only the hall's: the same owner tag also covers the house's outside, which
// stands in the park and is rightly seen by the park's lattice.
physics.world.forEachCollider((collider) => {
  if (physics.infoOf(collider)?.owner !== 'reptile house' || collider.parent()?.isFixed() === false) return;
  const t = collider.translation();
  if (GARDEN_PLAY_BOUNDARY.distanceToEdge(t.x, t.z) > -50) return;
  room.push(new physics.R.ColliderDesc(collider.shape).setTranslation(t.x, t.y, t.z).setRotation(collider.rotation()));
  roomX += t.x;
  roomZ += t.z;
});
roomX /= Math.max(1, room.length);
roomZ /= Math.max(1, room.length);
const edge = GARDEN_PLAY_BOUNDARY.distanceToEdge(roomX, roomZ);
console.log(
  `check:nav-spaces: the room is the reptile hall's ${room.length} solids, centred (${roomX.toFixed(0)}, ${roomZ.toFixed(0)}), ` +
    `${(-edge).toFixed(0)} m outside the park's edge`,
);
say(room.length > 0, `the room has solids to register (${room.length}) — otherwise this check asserts nothing`);

const parkGrid = (): NavGrid => new NavGrid(physics, PLAYER_PUT_DOWN, GARDEN_PLAY_BOUNDARY, world.routeConnectors);
const ask = (grid: NavGrid): void => {
  grid.canStandAt(0, 0, 0);
};

if (MUTATE === 'whole') {
  NAV_GRID_BUILDS.patching = false;
  console.log('  note: PATCHING TURNED OFF on purpose — every collider change rebuilds whole, as before; this run must go red');
}
NAV_GRID_BUILDS.verify = true;

// ── The room, furnished in its own space. ──
const park = parkGrid();
ask(park);
const before = { full: NAV_GRID_BUILDS.full, patched: NAV_GRID_BUILDS.patched, fullMs: NAV_GRID_BUILDS.fullMs, patchMs: NAV_GRID_BUILDS.patchMs };
NAV_GRID_BUILDS.mismatches.length = 0;
const revisionBefore = physics.revision;
const added: Collider[] = room.map((desc) => physics.addStatic(desc, 'check:nav-spaces room'));
const moved = physics.revision - revisionBefore;
ask(park);
// The lattice's own time, whole build or patch — never the verifier's whole rebuild beside it.
const tookMs = NAV_GRID_BUILDS.fullMs - before.fullMs + (NAV_GRID_BUILDS.patchMs - before.patchMs);
const whole = NAV_GRID_BUILDS.full - before.full;
say(
  whole === 0,
  `furnishing the room (${moved} revisions, ${added.length} colliders) then planning in the park rebuilt the park's lattice whole ${whole} time(s) — must be 0`,
);
say(
  NAV_GRID_BUILDS.mismatches.length === 0,
  `the park's lattice after it equals a whole rebuild` + (NAV_GRID_BUILDS.mismatches.length ? `: ${NAV_GRID_BUILDS.mismatches.slice(0, 3).join(' | ')}` : ''),
);
process.stderr.write(
  `check:nav-spaces timing (this machine, Node, not asserted): the park's next plan after the room took ${tookMs.toFixed(1)} ms to bring its lattice up to date ` +
    `(${whole > 0 ? 'a whole rebuild' : 'no whole rebuild'}; the verifier's own rebuild excluded), against an 8.3 ms frame\n`,
);
for (const collider of added) physics.remove(collider);

// ── The control: the same colliders in the park must be seen. ──
NAV_GRID_BUILDS.patching = true;
const control = parkGrid();
ask(control);
const controlBefore = { full: NAV_GRID_BUILDS.full, cells: NAV_GRID_BUILDS.patchedCells };
const inPark = room.slice(0, 40).map((desc, i) => {
  const x = (i % 8) * 6 - 21;
  const z = Math.floor(i / 8) * 6 - 12;
  return physics.addStatic(desc.setTranslation(x, terrainHeight(x, z) + 0.5, z), 'check:nav-spaces control');
});
ask(control);
const seen = NAV_GRID_BUILDS.full - controlBefore.full + (NAV_GRID_BUILDS.patchedCells - controlBefore.cells);
say(seen > 0, `CONTROL: ${inPark.length} of the same colliders dropped in the park's middle are seen by its lattice (${seen} whole build(s) plus patched cells) — the instrument can see a change`);
for (const collider of inPark) physics.remove(collider);
NAV_GRID_BUILDS.verify = false;

if (failures > 0) {
  console.error(`check:nav-spaces: ${failures} failure(s)`);
  process.exit(1);
}
console.log('check:nav-spaces passed');
