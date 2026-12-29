/**
 * **Two people who meet on a path go by each other** — Jim, 25 December 2026
 * (#1090): *"Outer edges become lower loss when other park visitors are
 * nearby"*.
 *
 * ```
 * pnpm run check:path-passing                    # the park LGP_SEED names, or the default one
 * pnpm run check:path-passing --mutate           # nobody is told who is about: must fail
 * ```
 *
 * Everybody's walk keeps to the middle of the path (`check:path-preference`),
 * so two coming towards each other are on one line. Two of the park's own
 * children are set {@link STRETCH} metres apart on a stretch of path and walk
 * to where the other began, on the real `Journey`, `NavGrid` and
 * `NpcSystem.update`; on several stretches, spread over the park.
 *
 * What is asked, off the walk they walked:
 *
 * 1. **They pass each on her own right** — opposite sides, never the same.
 * 2. **Nobody stops**, but for {@link STOP_MOST} seconds a meeting on average.
 * 3. **Both arrive.**
 * 4. **Grass costs more than any paving**, somebody near or nobody, and
 *    nothing costs less than a metre (the search's estimate counts on it).
 *
 * `--mutate` takes away `NpcSystem.tellVisitors`, so nobody is ever about:
 * clauses 1 and 2 go red. The coverage clause fails a park with fewer than
 * {@link MEETINGS_LEAST} stretches rather than passing on nothing.
 */
import './headless-canvas.mjs';
import { Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { InputSystem } from '../src/core/input/InputSystem.ts';
import type { FrameContext } from '../src/core/types.ts';
import { NpcSystem } from '../src/entities/npc/NpcSystem.ts';
import { WanderDriver } from '../src/entities/npc/wanderDriver.ts';
import type { NpcCharacter } from '../src/entities/npc/NpcCharacter.ts';
import type { Attraction } from '../src/entities/npc/attractions.ts';
import type { JourneyPlanner, Journey } from '../src/entities/npc/journey.ts';
import { MAX_ROUTE_WAYPOINTS } from '../src/world/NavGrid.ts';
import { OFF_PATH_COST_MULTIPLIER, PASSING_COST, PATH_EDGE_COST_MULTIPLIER } from '../src/world/paving.ts';
import { SPACE_GARDEN } from '../src/world/spaces.ts';
import { terrainHeight } from '../src/world/terrain.ts';

const DT = 1 / 60;
/** How far apart two begin, metres. */
const STRETCH = 36;
const MEETINGS = 10;
const MEETINGS_LEAST = 5;
/** Slower than this, metres a second, is stopped (a walk is 2.55). */
const STOPPED = 0.6;
/** Seconds stopped a meeting, on average, both children counted. */
const STOP_MOST = 0.15;
/** The share of meetings that may be passed on the other hand: a path beside a wall, a corner cut. */
const LEFT_MOST = 0.2;

const mutate = process.argv.includes('--mutate');
if (mutate) (NpcSystem.prototype as unknown as { tellVisitors(): void }).tellVisitors = (): void => undefined;

const failures: string[] = [];
const park = quietly(() => buildHeadlessPark());
const { world } = park;
const npcs = world.npcs as unknown as { characters: NpcCharacter[]; planner: JourneyPlanner; update(context: FrameContext): void };
const grid = npcs.planner.grid(SPACE_GARDEN);
if (!grid) throw new Error('check:path-passing: the garden has no lattice');

interface Spot {
  x: number;
  z: number;
}
const pair = npcs.characters.filter((c) => c.driver instanceof WanderDriver && !c.scripted && !c.climbing).slice(0, 2);
const [one, other] = pair;
if (!one || !other) throw new Error('check:path-passing: the park has not two children free to walk');

// Nobody else about: the crowd is these two, and every other body is out of the world.
for (const child of npcs.characters) if (!pair.includes(child)) still(child);
world.physics.flush();
const mine = pair.map((c) => `child: ${c.name}`);
world.physics.world.forEachCollider((collider) => {
  const what = world.physics.infoOf(collider)?.what ?? '';
  if (what.startsWith('pet of ') || (what.startsWith('child: ') && !mine.includes(what))) collider.setEnabled(false);
});
npcs.characters.length = 0;
npcs.characters.push(one, other);

function still(child: NpcCharacter): void {
  child.driver.update = (_context, intent) => {
    intent.moveX = 0;
    intent.moveZ = 0;
  };
}

/** Over the deck of any railway bridge, over the ground under it, metres. */
const OVER_ANY_BRIDGE = 6;
/**
 * **The floor of the path at `p`**: a railway bridge's deck where the path goes
 * over one, else the ground. Put down on the ground there she is under the ramp
 * or in the foot of it, where no child walks and none has room to
 * (park 5, 29 December 2026: 17.6 and 20.1 s stopped there, none on the deck; #1264).
 */
function pathFloor(p: Spot): number {
  const ground = terrainHeight(p.x, p.z);
  return world.physics.groundBelow(p.x, ground + OVER_ANY_BRIDGE, p.z, OVER_ANY_BRIDGE * 2)?.y ?? ground;
}

/** Walks `child` to `to` on her own `Journey`; the returned function says whether she is there. */
function send(child: NpcCharacter, to: Spot): () => boolean {
  const { journey } = child.driver as unknown as { journey: Journey };
  journey.abandon();
  const goal: Partial<Attraction> = { id: 'passing', name: 'passing', space: SPACE_GARDEN, x: to.x, y: pathFloor(to), z: to.z };
  const inside = journey as unknown as { goal: Partial<Attraction>; replansLeft: number; elapsed: number };
  inside.goal = goal;
  inside.replansLeft = 5;
  inside.elapsed = 0;
  const move = { x: 0, z: 0 };
  let there = false;
  child.driver.update = (context, intent) => {
    intent.moveX = 0;
    intent.moveZ = 0;
    if (there) return;
    const at = context.position;
    there = journey.steer(SPACE_GARDEN, at.x, at.z, at.y, DT, npcs.planner, move);
    if (there) return;
    intent.moveX = move.x;
    intent.moveZ = move.z;
  };
  return () => there;
}

// ------------------------------------------------- stretches of path to meet on
const out = new Float32Array(MAX_ROUTE_WAYPOINTS * 2);
const places = npcs.planner.destinationsIn(SPACE_GARDEN).filter((a) => a.space === SPACE_GARDEN);
const onPath = (p: Spot): boolean => {
  const ground = terrainHeight(p.x, p.z);
  return grid.isPaved(p.x, p.z) && Math.abs(grid.floorNear(p.x, p.z, ground) - ground) < 0.15;
};
const stretches: Spot[][] = [];
for (let i = 0; i < places.length; i += 1) {
  for (let k = i + 1; k < places.length; k += 1) {
    const a = places[i]!;
    const b = places[k]!;
    const count = grid.findRoute(a.x, a.z, a.y, b.x, b.z, b.y, out);
    if (count === 0 || !grid.lastRouteReachedGoal) continue;
    const metres: Spot[] = [];
    let from: Spot = a;
    let need = 0;
    for (let w = 0; w < count; w += 1) {
      const to = { x: out[w * 2]!, z: out[w * 2 + 1]! };
      const leg = Math.hypot(to.x - from.x, to.z - from.z);
      let along = need;
      for (; along < leg; along += 1) metres.push({ x: from.x + ((to.x - from.x) * along) / leg, z: from.z + ((to.z - from.z) * along) / leg });
      need = along - leg;
      from = to;
    }
    for (let s = 8; s + STRETCH + 8 < metres.length; s += STRETCH / 2) {
      const stretch = metres.slice(s, s + STRETCH + 1);
      const middle = stretch[STRETCH / 2]!;
      if (stretches.length < MEETINGS && stretch.every(onPath) && !stretches.some((q) => Math.hypot(q[STRETCH / 2]!.x - middle.x, q[STRETCH / 2]!.z - middle.z) < 15)) stretches.push(stretch);
    }
  }
}
if (stretches.length < MEETINGS_LEAST) failures.push(`only ${stretches.length} stretches of path to meet on, of ${MEETINGS_LEAST} at least — nothing below is proved`);

// ---------------------------------------------------------------- they meet
const input = new InputSystem();
const cameraForward = new Vector3(0, 0, 1);
const player = new Vector3();
let frame = 0;
function tick(): void {
  frame += 1;
  // The middle of the two, high over them: near enough that both are stepped every frame, and nobody to step aside for.
  player.set((one!.position.x + other!.position.x) / 2, 40, (one!.position.z + other!.position.z) / 2);
  quietly(() => npcs.update({ dt: DT, timeScale: 1, elapsed: frame * DT, input, playerPosition: player, cameraForward, frame } as FrameContext));
  world.physics.step(DT);
}
let stopped = 0;
let onTheLeft = 0;
const lines: string[] = [];
for (const stretch of stretches) {
  const a = stretch[0]!;
  const b = stretch[STRETCH]!;
  one.setDown(a.x, pathFloor(a), a.z);
  other.setDown(b.x, pathFloor(b), b.z);
  still(one);
  still(other);
  tick();
  tick();
  const there = [send(one, b), send(other, a)];
  let nearest = Infinity;
  let side = 0;
  let stop = 0;
  for (let f = 0; f < 40 / DT && !there.every((done) => done()); f += 1) {
    const before = pair.map((c) => c.position.clone());
    tick();
    pair.forEach((c, i) => {
      if (f > 30 && !there[i]!() && Math.hypot(c.position.x - before[i]!.x, c.position.z - before[i]!.z) / DT < STOPPED) stop += DT;
    });
    const dx = other.position.x - one.position.x;
    const dz = other.position.z - one.position.z;
    const gap = Math.hypot(dx, dz);
    if (gap < nearest) {
      nearest = gap;
      const vx = one.position.x - before[0]!.x;
      const vz = one.position.z - before[0]!.z;
      // Her right, walking (x, z), is (-z, x): the other goes by on her left when both keep right.
      side = -vz * dx + vx * dz;
    }
  }
  const arrived = there.every((done) => done());
  const middle = stretch[STRETCH / 2]!;
  const where = `(${middle.x.toFixed(1)}, ${middle.z.toFixed(1)})`;
  if (!arrived) failures.push(`meeting at ${where}: they did not both get by and arrive within 40 s`);
  if (side > 0) onTheLeft += 1;
  stopped += stop;
  lines.push(`  ${where}: ${nearest.toFixed(2)} m between them, ${side > 0 ? 'on the left' : 'each on her right'}, stopped ${stop.toFixed(2)} s`);
}
console.log(lines.join('\n'));
const each = stopped / Math.max(1, stretches.length);
if (each > STOP_MOST) failures.push(`meeting on a path stops them ${each.toFixed(2)} s a meeting, both counted (at most ${STOP_MOST} s)`);
if (onTheLeft > stretches.length * LEFT_MOST) failures.push(`${onTheLeft} of ${stretches.length} meetings were passed on the left (at most ${LEFT_MOST * 100}%): they are not each keeping right`);

const paving = [1, PATH_EDGE_COST_MULTIPLIER, ...Object.values(PASSING_COST)];
if (Math.max(...paving) >= OFF_PATH_COST_MULTIPLIER) failures.push(`paving costs up to ${Math.max(...paving)}, grass ${OFF_PATH_COST_MULTIPLIER}: grass must always cost more`);
if (Math.min(...paving) < 1) failures.push(`paving costs as little as ${Math.min(...paving)}: under 1 the search is no longer sure of the best way`);

if (failures.length > 0) {
  console.error(`check:path-passing FAILED${mutate ? ' (--mutate: nobody is told who is about)' : ''}\n${failures.map((f) => `  - ${f}`).join('\n')}`);
  process.exit(1);
}
console.log(`check:path-passing — ${stretches.length} meetings, ${each.toFixed(2)} s stopped a meeting, ${onTheLeft} passed on the left.`);
process.exit(0);
