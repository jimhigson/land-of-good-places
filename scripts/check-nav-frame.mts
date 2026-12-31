/**
 * **`check:nav-frame` — no frame spends more than its route budget finding its
 * way, and every route found is the one a whole search finds** (step 1b of the
 * 120 fps plan, second half: `docs/perf/FRAME-DROPS-2026-11.md`, items 1 and 13).
 *
 * ```
 * pnpm run check:nav-frame
 * NAV_FRAME_MUTATE=sync pnpm run check:nav-frame       # her navigator, companions and crowd plan whole, as before: must go red
 * NAV_FRAME_MUTATE=deadline pnpm run check:nav-frame   # the scheduler ignores its deadline: shows in the printed CPU figures, which nothing asserts
 * NAV_FRAME_MUTATE=window pnpm run check:nav-frame     # every put-down floods a window lattice, as before #891: must go red
 * NAV_FRAME_MUTATE=door pnpm run check:nav-frame       # the castle's doorway is blocked: must go red
 * ```
 *
 * **Where CI runs it:** behind `check:nav-spaces` (`check:shard-6`), as
 * `check:nav-warm` is — the `check:nav-spaces` script entry ends
 * `&& pnpm run check:nav-warm && pnpm run check:nav-frame`. In no shard by
 * name; adding it to one as well would run it twice.
 *
 * ## What was wrong
 *
 * Every route was found in one go inside the frame that asked for it. On an M4
 * Pro (Chrome 151, seed 5, 13 Nov 2026): a far tap was 33–35 ms of A\* in one
 * frame (37–42 ms frames), a crowd child's plan up to 37 ms, and the first
 * child to plan on a castle floor built that floor's whole lattice inside its
 * plan — 55 ms, a 73 ms frame, about a minute after she walked in.
 *
 * ## The session
 *
 * The real park (`park-harness.mts`) booted as a returning child's is — no
 * cat bus (`saveFlags.markArrived`, as `/spawn` boots it; see "Nothing holds
 * her" below) — the real `Player`, `TapNavigator`,
 * `Parade` (two pets) and crowd (`world.update`), all sharing one
 * `RouteScheduler` at the game's budget and wired exactly as `Game` wires them,
 * stepped a 120 Hz frame at a time in `Game.tick`'s order: a tap, if any,
 * *between* frames (where a DOM event lands), then `beginFrame` + `run`
 * (`Game.warmNavigation`), the world (the crowd plans), her strides and her
 * parade, then `endFrame`. Through it:
 *
 * 1. her lattice laid from cold (in the game, the cat-bus ride's work);
 * 2. taps in the park: near, middling, far, and onto a solid (the flood case),
 *    each aimed from where the last one's route ends (`parkTap`);
 * 3. the whole crowd choosing somewhere new in the same frame;
 * 4. a routed walk in through the castle's front door, a crowd child's first
 *    plan on the mall (the floor's lattice laid inside it, on main), and taps
 *    across the mall;
 * 5. a tap on the mall's way out, through `TapNavigator.handleTap` and
 *    `doorwayTapTarget` as `Game` installs it — she must walk out;
 * 6. taps in the park the moment she is back (her park lattice re-laid);
 * 7. frames until nothing is left to answer.
 *
 * ## The instrument
 *
 * Every `NavGrid` method that finds a way — `findRoute`, `advanceRequest`,
 * `warm`, `warmReach`, `canReach` (a tap's pick asks it of each surface its
 * ray meets), `canStandAt`, `reachableFrom`, `floodFrom`, `nearestStandable` —
 * wrapped on the prototype, outermost call only, timed on **this thread's own
 * CPU clock** (`process.threadCpuUsage`, which a busy machine descheduling the
 * process cannot inflate) and on the wall clock (reported), and summed per
 * frame. A tap's work between frames counts towards the frame after it, the
 * display interval it lands in. It sees any route-finding at all, through the
 * scheduler or around it.
 *
 * **Garbage collection is taken off**: a collection the world's allocations
 * trigger lands inside whichever call it interrupts, and is not that call's
 * cost. `v8.GCProfiler`, started round each call, says what the call paid for
 * collections; that is subtracted, and reported on every run.
 *
 * **The put-down lays no lattice** (#891): it asks the physics where her body
 * fits (`world/dismount.ts`), so a window lattice (`NavGrid.around`, which the
 * put-down once flooded whole when she was set down) would be a route-finding
 * cost nothing here budgets. Any is timed apart, and asserted to be none.
 *
 * ## What is measured, and printed on every run — not asserted
 *
 * - **How much CPU each frame of play spent finding its way**, against
 *   {@link FRAME_LIMIT_MS} — three of the game's {@link NAV_WARM_BUDGET_MS}: the
 *   budget itself, one search chunk or lattice piece past its deadline, and a
 *   route's reconstruction; a whole far search (33+ ms here) or a lattice built
 *   in one task (55+ ms) is an order past it. "Of play" leaves out step 1 —
 *   her first lattice, laid from cold behind the cat bus by code the JIT is
 *   running for the first time — which is reported with its own worst frame.
 *
 *   This was a gate until 11 Dec 2026. A CPU-milliseconds limit on a shared
 *   CI runner cannot be deterministic: run 48842264206 measured a worst frame
 *   of 6.00 ms against the 6 ms limit (castle, 1 frame of 5444) on a commit
 *   whose previous run (48834090670) was green, with no change to route
 *   finding between them. The 120 fps target is held on real devices
 *   (`gpu:frame-time`, `docs/perf/`), not on CI runners. So the number is
 *   printed, with how many frames went over the mark, and what this check
 *   gates on is what is the same on every machine: the clauses below.
 *   `NAV_FRAME_MUTATE=deadline` (the scheduler ignoring its deadline) breaks
 *   only the timing, so it now shows in the printout (worst frames of 90–210
 *   ms) and no longer turns this check red.
 *
 * ## What is asserted
 *
 * - **Every route answered is the route a whole search gives**: each answer is
 *   compared, float for float, with `findRoute` asked the same question of the
 *   same lattice the moment it lands (the comparison is not timed).
 * - **Nothing waits for ever**: every question asked was answered by the end.
 * - **No whole lattice was built in one task** (`NAV_GRID_BUILDS`), and at
 *   least one was laid in slices — or the session never asked for one.
 * - **She sets off within two frames of every tap**, routed or not.
 * - **The doorway tap takes her out** of the castle.
 *
 * ## Nothing holds her (#883)
 *
 * This check used to leave the cat bus running. `world.attachPlayer` seats her
 * in it, and the session took her out with `player.endRide`, which clears her
 * riding flag but never tells the bus. `ArrivalSequence` went on posing her in
 * her seat at the end of every `World.update` until its 9.3 s hand-over, so the
 * first taps of the session were walks from a seat that moved under her.
 *
 * Which part of the ride the first tap met was set by the wall clock. Her
 * lattice is laid in 2 ms slices of it, so the cold phase took 169 frames on an
 * idle Mac, 336 on a CI runner and 389–509 on a loaded Mac. A near tap on
 * frames 334–346, the last tenth of a second of the bus braking to its stop,
 * set off late. A tap on any other frame was on time. CI's tap landed on frame
 * 337 (run 47819625517, PR #870 at 69a4dc24, seed 5 restart 20):
 *
 * ```
 * ✗ she set off within 2 frames of every tap (18 taps); late: near, 3 m 3
 * ```
 *
 * A near 3 m tap on every frame from 2 to 1300 (one tap per run of six
 * frames, six runs offset by a frame), seed 5 restart 20, this Mac, Node 26.14
 * and 25.6 alike, 7 Dec 2026.
 * On the old setup, 13 of the 1299 were late: frames 334 to 346, all in
 * `rolling-in`, and frame 337 set off on frame 3 exactly as CI's did. The other
 * 1286 were on time. With no bus, 0 of the 1299 were late.
 *
 * The whole check, with its cold phase padded to CI's 336 frames so the first
 * tap lands on frame 337, same day and machine. The old setup failed with CI's
 * line and CI's trace, `near, 3 m (3 m) 3/1`. The new setup passed.
 *
 * So she boots with no bus, and the session refuses to start if anything holds
 * her.
 *
 * And the **control**, every run and printed with the measurement: the same
 * instrument round today's code — a navigator with no scheduler, planning
 * whole — given one far tap and one tap onto a solid, should see a frame over
 * {@link FRAME_LIMIT_MS}. If it does not, the printout says the instrument
 * could not see what it measures.
 *
 * ## Proved red: the set-off clause (seed 5 restart 20, 7 Dec 2026, this Mac)
 *
 * This was the session above with no bus, on the checked-in park
 * (`parks/5.json`), with Node 26.14 and a load average of about 27. She
 * started at (2, 6), her lattice was laid in 238 frames, and the first tap
 * came on frame 239.
 *
 * The mutation was temporary: `TapNavigator.update` was patched to stand her
 * still while `routePending`. Result: exit 1, 1 failure:
 *
 * ```
 * ✗ she set off within 2 frames of every tap (18 taps); late: to the castle door 6
 * taps — … onto the castle wall (73 m) 1/25; far, 82 m (82 m) 1/5; to the castle door (94 m) 6/6; mall, 4 m (4 m) 1/1; …
 * ```
 *
 * Only that tap catches it, and only because its route took more than two
 * frames to land. The other taps were made while she was still moving, so
 * her momentum counts as setting off (#885). That is why this mutation is not
 * a `NAV_FRAME_MUTATE` option: a faster runner could land that route in two
 * frames and leave it green.
 *
 * ## Proved red: the castle's door (seed 5, `parks/5.json`, 25 Dec 2026, this Mac)
 *
 * `NAV_FRAME_MUTATE=door`, a wall 4 m tall across the doorway:
 *
 * ```
 * ✗ she walked into the castle mall (castle.roof): stopped at (1220.00, -4.84, 612.06), 1401.34 m from the door at (-25.56, -30.07), navigating false, round her: castle floor
 * ✗ the doorway tap walked her out of the castle (the castle interior's exit door): still in castle.roof at (1220.00, -4.84, 612.06), navigating false, round her: castle floor
 * ✗ she set off within 2 frames of every tap (12 taps); late: just out, 40 m -1 (round her then: not asked), just out, onto the castle wall -1 (round her then: not asked)
 * ```
 *
 * (With the door blocked her route goes up the ginormous slide and in at its top.)
 *
 * ## Proved red — seed 5, restart 1, on commit 85eeb4e7 (13 Nov 2026, this Mac)
 *
 * The session above, unchanged; geometry is the checked-in park's
 * (`parks/5.json`). The Mac was at a load average of ~50 for these runs (a
 * full `check`, `test:procgen` and a browser QA beside it), which is why the
 * red numbers are larger than the 33–55 ms of an idle machine. Green on the
 * same commit, same load: worst frame of play 3.23 ms CPU (crowd), p99 2.29 ms,
 * 76 answers compared, 0 lattices built in one task; GC taken off route-finding
 * calls 519.8 ms in all (worst 100.59 ms in one call — what the GC exclusion is
 * for). An earlier green, idle-ish (load ~7, 6e3f1fba): worst 3.13 ms.
 *
 * `NAV_FRAME_MUTATE=sync` — her navigator, her parade and the crowd built
 * with no scheduler, i.e. today's code (exit 1, 3 failures):
 *
 * ```
 * ✗ no frame of play spent more than 6 ms of CPU finding its way: worst 239.18 ms (castle), p99 1.50 ms, 43 over the limit, 54 over the 2 ms budget, of 5584 frames
 *   a worst frame: 953.05 ms CPU (cold): warm@379² 2.18, findRoute@379² 895.52, findRoute@379² 55.35
 *   a worst frame: 239.18 ms CPU (castle): findRoute@192² 239.17
 *   a worst frame: 138.14 ms CPU (crowd): findRoute@379² 71.52, findRoute@379² 66.62
 *   a worst frame: 82.33 ms CPU (park taps): findRoute@379² 82.32
 * ✗ every answer is the whole search's route, float for float (0 compared, 0 whose lattice had moved on before they could be)
 * ✗ after her first lattice: 0 lattice(s) laid in slices, 1 laid whole in one task (192² in castle), 1 half-laid one finished in one go — must be 0 and 0, with at least 1 sliced
 * ```
 *
 * (The 895 ms is a companion's first plan finishing her half-laid park lattice
 * in one go; the 239 ms is the mall's lattice laid whole inside a child's
 * plan — the 55 ms Chrome measured on an idle Mac.)
 *
 * `NAV_FRAME_MUTATE=deadline` — the scheduler's deadline ignored, so each
 * request it touches is answered whole (exit 1, 1 failure):
 *
 * ```
 * ✗ no frame of play spent more than 6 ms of CPU finding its way: worst 213.56 ms (castle), p99 3.69 ms, 48 over the limit, 132 over the 2 ms budget, of 5652 frames
 *   a worst frame: 213.56 ms CPU (castle): warm@192² 1.82, advanceRequest@192² 211.74
 *   a worst frame: 89.15 ms CPU (park taps): advanceRequest@379² 88.86
 * ```
 *
 * Its answers stayed equal to the whole search's (84 compared): the mutation
 * breaks the slicing, not the search, and the equality clause rightly passes.
 * The control line passed in all three runs.
 */
import './headless-canvas.mjs';
import v8 from 'node:v8';
import { Quaternion, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { NAV_GRID_BUILDS, NAV_WARM_BUDGET_MS, NavGrid, TOP_REFERENCE } from '../src/world/NavGrid.ts';
import { RouteScheduler, type RouteRequest } from '../src/world/routeScheduler.ts';
import { playerNavGrid } from '../src/world/playerLattice.ts';
import { PLAYER_PUT_DOWN, Player } from '../src/entities/Player.ts';
import { terrainHeight } from '../src/world/terrain.ts';
import { TapNavigator } from '../src/entities/TapNavigator.ts';
import { FrameStrides } from '../src/entities/frameStrides.ts';
import { TimeWarp } from '../src/entities/timeWarp.ts';
import { substepsFor } from '../src/physics/Physics.ts';
import { Parade } from '../src/entities/parade/Parade.ts';
import { doorwayTapTarget } from '../src/entities/doorwayTap.ts';
import { castleEntranceBand, castleExitBand } from '../src/world/building/Building.ts';
import { BUILDING_CENTRE_X, BUILDING_CENTRE_Z } from '../src/world/building/layout.ts';
import { BUILDING_HALF_X, BUILDING_HALF_Z, PLAYER_RADIUS } from '../src/core/constants.ts';
import { upFor } from '../src/world/up.ts';
import { ARRIVAL_KID_COUNT } from '../src/world/entrance/ArrivalSequence.ts';
import { CASTLE_MALL } from '../src/world/building/floors.ts';
import { castleFloorBounds } from '../src/world/building/floorBounds.ts';
import { SPACE_GARDEN, spaceAt } from '../src/world/spaces.ts';
import { gameStore } from '../src/state/index.ts';
import { saveFlags } from '../src/state/flags.ts';
import { SAVE_VERSION } from '../src/state/save.ts';
import { shopItem } from '../src/world/building/shops/catalogue.ts';
import { PARK_SEED_ASKED, PARK_RESTART } from '../src/world/parkManifest.ts';
import type { FrameContext } from '../src/core/types.ts';
import type { TapPoint } from '../src/core/input/PointerControls.ts';
import { GARDEN_PLAY_BOUNDARY, type ParkBoundary } from '../src/world/boundary.ts';
import { bandContains, distanceToBand, type PortalBand } from '../src/world/tapSpacing.ts';

const MUTATE = process.env['NAV_FRAME_MUTATE'] ?? '';
if (MUTATE !== '' && MUTATE !== 'sync' && MUTATE !== 'deadline' && MUTATE !== 'window' && MUTATE !== 'door') {
  throw new Error(`NAV_FRAME_MUTATE=${MUTATE}: the mutations are 'sync', 'deadline', 'window' and 'door'`);
}

/** The mark the printout counts frames of play over: three route budgets (see the header). Not a gate. */
const FRAME_LIMIT_MS = 3 * NAV_WARM_BUDGET_MS;
/** A 120 Hz frame — the game's target. */
const DT = 1 / 120;
/** She must be moving by this many frames after a tap. */
const SET_OFF_FRAMES = 2;

let failures = 0;
const say = (ok: boolean, line: string): void => {
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${line}`);
};
const note = (line: string): void => {
  process.stderr.write(`check:nav-frame: ${line}\n`);
};

// A returning child's boot: no cat bus at the kerb. See "Nothing holds her" above.
saveFlags.markArrived();
const park = quietly(() => buildHeadlessPark());
const world = park.world;
const camera = park.camera;
note(`seed ${PARK_SEED_ASKED} restart ${PARK_RESTART}${MUTATE ? `, MUTATED on purpose (${MUTATE}) — this run must go red` : ''}`);

// ------------------------------------------------------------- the instrument

let paused = 0;
let depth = 0;
let frameCpuUs = 0;
let frameWallMs = 0;
/** This frame's route-finding, by method and lattice size — for the worst frames' report. */
let frameParts: string[] = [];
/**
 * Window lattices (`NavGrid.around`) — what the put-down once flooded whole
 * every time the game set her down. Since #891 it asks the physics instead
 * (`world/dismount.ts`), so there should be none: timed apart from the
 * frames, and asserted to be none at the end.
 */
let windowCpuUs = 0;
let worstWindowMs = 0;
/** Collections that landed inside route-finding calls, taken off their time — see the wrapper. */
let gcInNavUs = 0;
let worstGcInNavMs = 0;
let windowCalls = 0;
const isWindow = (grid: unknown): boolean => (grid as { windowAround: unknown }).windowAround != null;
const methods = ['findRoute', 'advanceRequest', 'warm', 'warmReach', 'canReach', 'canStandAt', 'reachableFrom', 'floodFrom', 'nearestStandable'] as const;
const navProto = NavGrid.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
const original: Record<string, (...args: unknown[]) => unknown> = {};
for (const name of methods) {
  const method = navProto[name];
  if (typeof method !== 'function') throw new Error(`check:nav-frame: NavGrid.${name} is gone — the instrument would time nothing`);
  original[name] = method;
  navProto[name] = function (this: unknown, ...args: unknown[]): unknown {
    if (depth > 0 || paused > 0) return method.apply(this, args);
    depth += 1;
    // Garbage collection is not route-finding: a collection triggered by the
    // world's allocations can land inside any call, and would be charged to
    // whichever one it interrupted. V8's own profiler says what each call
    // paid for collections, and that is taken off it (and reported).
    const gc = new v8.GCProfiler();
    gc.start();
    const cpu = process.threadCpuUsage();
    const wall = performance.now();
    try {
      return method.apply(this, args);
    } finally {
      depth -= 1;
      const used = process.threadCpuUsage(cpu);
      let gcUs = 0;
      for (const collection of gc.stop().statistics) gcUs += collection.cost;
      gcInNavUs += gcUs;
      worstGcInNavMs = Math.max(worstGcInNavMs, gcUs / 1000);
      const us = Math.max(0, used.user + used.system - gcUs);
      if (isWindow(this)) {
        windowCpuUs += us;
        windowCalls += 1;
        worstWindowMs = Math.max(worstWindowMs, us / 1000);
      } else {
        frameCpuUs += us;
        frameWallMs += performance.now() - wall;
        if (us >= 500) frameParts.push(`${name}@${(this as { cells?: number }).cells ?? '?'}² ${(us / 1000).toFixed(2)}`);
      }
    }
  };
}

// A whole lattice laid in one task — `rebuild`, which only a question that
// cannot wait reaches (`ensureLattice`) — counted per grid kind: a window's is
// the put-down rule's own, any other is a lattice a route waited on whole.
let oneTaskBuilds = 0;
const oneTaskWhat: string[] = [];
const wholeRebuild = navProto['rebuild'] as (...args: unknown[]) => unknown;
navProto['rebuild'] = function (this: unknown, ...args: unknown[]): unknown {
  const result = wholeRebuild.apply(this, args);
  if (!isWindow(this) && paused === 0) {
    oneTaskBuilds += 1;
    if (oneTaskWhat.length < 5) oneTaskWhat.push(`${(this as { cells?: number }).cells ?? '?'}² in ${phase}`);
  }
  return result;
};

// Every answer, checked against a whole search of the same question on the
// same lattice — kept as it landed, and asked again of the grid after the
// frame, untimed and outside the scheduler (so neither the instrument nor the
// scheduler's own budget pays for the check). An answer whose lattice has
// moved on by then (a patch, a rebuild) cannot be compared and is counted
// apart, never as a match.
interface Answer {
  readonly grid: NavGrid;
  readonly generation: number;
  readonly start: readonly [number, number, number];
  readonly goal: readonly [number, number, number];
  readonly count: number;
  readonly reachedGoal: boolean;
  readonly endY: number;
  readonly out: Float32Array;
  readonly free: boolean;
  /** Asked to leave room for the visitors about (#1108), and the cells it marked for them as it began. */
  readonly passing: boolean;
  readonly busy: readonly (readonly [cell: number, as: number])[];
  readonly jumps: Uint8Array;
}
interface Marks {
  busy: Uint8Array;
  readonly busyCells: number[];
}
const answers: Answer[] = [];
let compared = 0;
let uncomparable = 0;
const mismatches: string[] = [];
const scratch = new Float32Array(256 * 2);
type GridInsides = { generation: number; latticeReady(): boolean; readonly queuedSearch: Marks | null };
const timedAdvance = navProto['advanceRequest'] as (...args: unknown[]) => unknown;
navProto['advanceRequest'] = function (this: NavGrid, ...args: unknown[]): unknown {
  const request = args[0] as RouteRequest;
  const deadline = MUTATE === 'deadline' ? Infinity : (args[1] as number);
  const answered = timedAdvance.call(this, request, deadline) as boolean;
  if (answered) {
    const marks = (this as unknown as GridInsides).queuedSearch;
    answers.push({
      grid: this,
      generation: (this as unknown as GridInsides).generation,
      start: [request.startX, request.startZ, request.startY],
      goal: [request.goalX, request.goalZ, request.goalY],
      count: request.count,
      reachedGoal: request.reachedGoal,
      endY: request.endY,
      out: request.out.slice(0, request.count * 2),
      free: request.free,
      passing: request.passing,
      busy: request.passing && marks ? marks.busyCells.map((cell) => [cell, marks.busy[cell] ?? 0] as const) : [],
      jumps: request.jumps.slice(0, request.count),
    });
  }
  return answered;
};

/**
 * Asks every answer of the last frame again, whole, and compares.
 *
 * **Of the same visitors**: a walk leaves room for whoever was about as its
 * search *began* (`NavGrid.markVisitors`, #1108), and a sliced one began frames
 * ago — they have walked on. So the whole search is given the very marks the
 * sliced one had, in place of looking round again. Asked with no visitors at
 * all, as this once did, it finds another way past them (17 waypoints against
 * 15, main's CI, 26 Dec 2026).
 */
let passingCompared = 0;
const ownMarkVisitors = navProto['markVisitors'] as (...args: unknown[]) => unknown;
const verifyAnswers = (): void => {
  paused += 1;
  let marked: Answer['busy'] = [];
  navProto['markVisitors'] = function (this: { cells: number }, search: Marks): void {
    for (const cell of search.busyCells) search.busy[cell] = 0;
    search.busyCells.length = 0;
    if (marked.length > 0 && search.busy.length !== this.cells * this.cells) search.busy = new Uint8Array(this.cells * this.cells);
    for (const [cell, as] of marked) {
      search.busy[cell] = as;
      search.busyCells.push(cell);
    }
  };
  try {
    for (const answer of answers) {
      const insides = answer.grid as unknown as GridInsides;
      if (insides.generation !== answer.generation || !insides.latticeReady()) {
        uncomparable += 1;
        continue;
      }
      marked = answer.busy;
      const [sx, sz, sy] = answer.start;
      const [gx, gz, gy] = answer.goal;
      // Asked as it was asked: her own routes may hop (`free`), and say where.
      const count = answer.grid.findRoute(sx, sz, sy, gx, gz, gy, scratch, answer.free, answer.passing);
      compared += 1;
      if (answer.busy.length > 0) passingCompared += 1;
      let same = count === answer.count && answer.grid.lastRouteReachedGoal === answer.reachedGoal && Object.is(answer.grid.lastRouteEndY, answer.endY);
      for (let i = 0; same && i < count * 2; i += 1) same = Object.is(scratch[i], answer.out[i]);
      for (let i = 0; same && i < count; i += 1) same = answer.grid.lastRouteJumps[i] === answer.jumps[i];
      if (!same && mismatches.length < 5) {
        mismatches.push(
          `(${sx.toFixed(2)}, ${sz.toFixed(2)}) → (${gx.toFixed(2)}, ${gz.toFixed(2)}): sliced ${answer.count} waypoints / reached ${answer.reachedGoal} / ends ${answer.endY}, ` +
            `whole ${count} / ${answer.grid.lastRouteReachedGoal} / ${answer.grid.lastRouteEndY}`,
        );
      }
    }
  } finally {
    navProto['markVisitors'] = ownMarkVisitors;
    paused -= 1;
    answers.length = 0;
  }
};

// ------------------------------------------------------- the game, as Game wires it

const player = quietly(() => new Player(world.physics, camera, new Vector3(0, 0, 0)));
park.scene.add(player.group);
quietly(() => world.attachPlayer(player));
// Nothing may hold her when the session starts. A holder taken away by
// `endRide` behind its back goes on posing her, and the taps are then measured
// from wherever it puts her, at a moment the wall clock picks (#883).
if (world.entrance.arrival !== null || player.riding) {
  throw new Error(
    `check:nav-frame: something holds her before the first frame (cat-bus arrival ${world.entrance.arrival !== null ? 'built' : 'none'}, ` +
      `riding ${player.rideHolder?.holding ?? 'nothing'}): every tap below would be walked from wherever it puts her`,
  );
}
// `window`: every put-down floods a window of her lattice round the spot
// first, as the rule did before #891 (`NavGrid.around`, 8 cells each way) —
// the window clause below must see it.
if (MUTATE === 'window') {
  const own = player as unknown as { putDown: (spot: { x: number; y: number; z: number }) => unknown };
  const real = own.putDown.bind(player);
  own.putDown = (spot) => {
    const window = NavGrid.around(world.physics, PLAYER_PUT_DOWN, world.spaceBounds, world.routeConnectors, spot.x, spot.z, 8);
    window.canStandAt(spot.x, spot.z, spot.y);
    return real(spot);
  };
}
quietly(() => player.teleport(2, 6));

const herGrid = playerNavGrid(world);
const routes = new RouteScheduler(NAV_WARM_BUDGET_MS);
const sliced = MUTATE !== 'sync';
routes.keepWarm(herGrid);
if (sliced) world.npcs.useRouteScheduler(routes);

/**
 * The input surface the navigator and her body use, with no devices behind
 * it — as `check:tap-dash` builds it, `hopForNavigation()` (the navigator
 * hopping her onto its map) included: an edge from the next frame's start.
 */
const input = {
  moveX: 0,
  moveY: 0,
  manualMoveActive: false,
  sprint: false,
  jumpAsked: false,
  jumpNow: false,
  hopForNavigation(): void {
    this.jumpAsked = true;
  },
  /** A frame's start: `InputSystem.update`. */
  beginFrame(): void {
    this.jumpNow = this.jumpAsked;
    this.jumpAsked = false;
  },
  setNavigationMove(x: number, y: number): void {
    const length = Math.hypot(x, y);
    this.moveX = length > 1 ? x / length : x;
    this.moveY = length > 1 ? y / length : y;
  },
  setNavigationSprint(active: boolean): void {
    this.sprint = active;
  },
  isDown(action: string): boolean {
    return action === 'sprint' && this.sprint;
  },
  justPressed(action: string): boolean {
    return action === 'jump' && this.jumpNow;
  },
  takeInteractPress(): boolean {
    return false;
  },
};
const navigator = quietly(() => new TapNavigator(player, camera, input as never, herGrid, () => Infinity, sliced ? routes : null));
navigator.throughDoorway = (x, y, z) => doorwayTapTarget(world.doorwayExits, x, y, z);
const strides = new FrameStrides();
/** A long journey fast-forwards the world, as `Game.tick` has it (`entities/timeWarp.ts`). */
const warp = new TimeWarp();
warp.settleAt(DT);

// Two pets, bought as a child buys them, in her parade on her grid.
gameStore.hydrate({ v: SAVE_VERSION, at: 0, purchases: 0, game: {}, flags: {} });
gameStore.earn(1000);
for (const id of ['pet.bunny', 'pet.kitten']) {
  const spec = shopItem(id);
  if (!spec || gameStore.buy(spec).outcome !== 'kept') throw new Error(`check:nav-frame: could not buy ${id}`);
}
gameStore.setCarried(null);
const parade = quietly(() => new Parade(player as never, world, camera));
park.scene.add(parade.group);
parade.setNavGrid(herGrid, sliced ? routes : null);

const context: { -readonly [K in keyof FrameContext]-?: FrameContext[K] } = {
  dt: DT,
  timeScale: 1,
  elapsed: 0,
  input: input as never,
  playerPosition: player.position,
  cameraForward: camera.forward,
  frame: 0,
};
camera.resize(390, 844);
camera.snapTo(player.position);
camera.update(context, player.position, player.velocity);

// ----------------------------------------------------------------- the frames

interface FrameRecord {
  readonly cpuMs: number;
  readonly wallMs: number;
  readonly phase: string;
  readonly parts: readonly string[];
}
const frames: FrameRecord[] = [];
let phase = 'cold';

let lastSpace = spaceAt(player.position.x, player.position.z);

/**
 * One frame, in `Game.tick`'s order. `between` is what a DOM event does before
 * it: its route-finding lands in this frame's interval and is counted here.
 * `during` runs where a crowd child's update does, after the frame's budget is
 * opened.
 */
const frame = (between?: () => void, during?: () => void): void => {
  frameCpuUs = 0;
  frameWallMs = 0;
  frameParts = [];
  if (between) quietly(between);
  input.beginFrame();
  routes.beginFrame();
  routes.run();
  // The frame's game time, as `Game.tick` makes it: the navigator's ask, read
  // before anything steers, eased by the warp.
  context.dt = warp.advance(DT, navigator.timeScale);
  context.timeScale = warp.scale;
  context.elapsed += context.dt;
  context.frame += 1;
  if (during) quietly(during);
  quietly(() => world.update(context));
  quietly(() => strides.step(context, navigator, player, parade));
  quietly(() => parade.update(context));
  // And the physics catches up, as `Game.tick` ends every frame: every mover
  // has moved, so the world steps once and her body settles where it is.
  world.physics.step(context.dt, warp.scale > 1 ? substepsFor(context.dt) : 1);
  // Through a door: what `Game`'s `InteriorControls` do on the change of
  // space, which the harness's inert ones do not — drop the walk (`cancelWalk`)
  // and put the camera on her (`snapCamera`).
  const space = spaceAt(player.position.x, player.position.z);
  if (space !== lastSpace) {
    lastSpace = space;
    navigator.cancel();
    camera.snapTo(player.position);
  }
  camera.update(context, player.position, player.velocity, player.framePath);
  routes.endFrame();
  frames.push({ cpuMs: frameCpuUs / 1000, wallMs: frameWallMs, phase, parts: frameParts });
  verifyAnswers();
};

/** Her speed, m/s, over which she has set off: 0.05 m/s is 0.8 mm a frame at 60 fps — an ordinary start's first frame is 0.046 and a body standing still reads 0. */
const SET_OFF_SPEED = 0.02;
interface TapTrace {
  readonly what: string;
  readonly metres: number;
  setOff: number;
  /** When she set off late: what was round her body the frame after the tap (the physics' own names). */
  held?: string;
  routed: number;
}
const taps: TapTrace[] = [];

/**
 * A tap at a world point, between frames, and the frames after it until she
 * stops or `seconds` pass — recording when she set off and when her route
 * landed.
 */
const tapAndWalk = (what: string, x: number, z: number, seconds = 2.5, how: (x: number, y: number, z: number) => void = (tx, ty, tz) => navigator.navigateTo(tx, ty, tz), keepOut = false): TapTrace => {
  const fromX = player.position.x;
  const fromZ = player.position.z;
  const trace: TapTrace = { what, metres: Math.hypot(x - fromX, z - fromZ), setOff: -1, routed: -1 };
  taps.push(trace);
  frame(() => how(x, park.sample(x, z, TOP_REFERENCE), z));
  lastRoute.end = null;
  lastRoute.stand = null;
  lastRoute.from = { x: fromX, z: fromZ };
  // On past `seconds` while her route is still being found: the castle wall's takes 200 frames on an idle Mac and
  // over 300 beside other work, and the next tap is aimed from where it ends.
  for (let i = 1; i <= Math.ceil(seconds / DT) || (navigator.routePending && i <= ROUTE_PATIENCE); i += 1) {
    noteRouteEnd();
    // **She has set off the first frame she is moving at all** — her speed over {@link SET_OFF_SPEED}, not a
    // millimetre of ground: from rest her walk accelerates at about 2 m/s², so the first frames cover 0.4, 0.8 and
    // 1.4 mm (9 Dec 2026, seed 5: the very first tap of the session, near 3 m, "late: 3"), and a millimetre is
    // reached on frame 3 by an ordinary start with nothing in her way and her route not even pending. Stood still
    // her speed is 0 (the red run: a navigator that stands her still while her route is pending).
    // Asked BEFORE the set-off is read, so a tap held on the frame after the limit says what held it.
    const moving = player.velocity.length() > SET_OFF_SPEED;
    if (trace.setOff < 0 && i === SET_OFF_FRAMES + 1 && !moving) trace.held = roundHer();
    if (trace.setOff < 0 && moving) trace.setOff = i;
    if (trace.routed < 0 && !navigator.routePending) trace.routed = i;
    if (!navigator.isNavigating && i > 1) break;
    if (keepOut && doorBands.some((band) => distanceToBand(band, player.position.x, player.position.z) < PLAYER_PUT_DOWN.radius)) {
      // Back to where she tapped: the route on its way is from there.
      player.teleport(fromX, fromZ);
      keptOut.add(what);
    }
    frame();
  }
  return trace;
};

/** Every solid within 5 cm of her body where she stands, by name, her own collider aside. */
const roundHer = (): string => {
  const physics = world.physics;
  const body = (player as unknown as { body: { collider: { handle: number } } }).body;
  const p = player.position;
  const up = upFor(p.x, p.y, p.z, new Vector3());
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up); // flat-ok: her capsule is built along +Y, turned onto the local up
  const half = PLAYER_PUT_DOWN.height / 2;
  const names = new Set<string>();
  physics.world.intersectionsWithShape(
    { x: p.x + up.x * half, y: p.y + up.y * half, z: p.z + up.z * half },
    { x: turn.x, y: turn.y, z: turn.z, w: turn.w },
    new physics.R.Capsule(Math.max(0, half - PLAYER_PUT_DOWN.radius), PLAYER_PUT_DOWN.radius + 0.05),
    (collider) => {
      if (collider.handle !== body.collider.handle) names.add(physics.infoOf(collider)?.what ?? 'a solid');
      return true;
    },
  );
  return [...names].join(', ') || 'nothing';
};

/** A tap `(dx, dz)` from where she stands. */
const relativeTap = (what: string, dx: number, dz: number, keepOut = false): TapTrace =>
  tapAndWalk(what, player.position.x + dx, player.position.z + dz, undefined, undefined, keepOut);

/**
 * **Where the last tap's route ends**, as the search planned it — the last
 * waypoint, read every frame the navigator holds a route (an arrival clears
 * it). `null` until a route has landed.
 *
 * `stand` is where she is put down for the next tap: that end, unless the
 * route goes **in through a building's door** on its way there. A player who
 * walks it is taken indoors at the door, so nobody ever stands on the far side
 * of one: `stand` is then the route's last point {@link SHORT_OF_DOOR} short of
 * the door's band. Since #979 (20 Dec 2026) a tap inside the castle's wall is
 * routed through its front door into the hollow shell behind it, and until
 * 25 Dec she was put down in there, 0.4 m behind the door — a place the door
 * never lets her reach, from which the tap on the door ended 0.75 m short.
 */
const lastRoute: { from: { x: number; z: number }; end: { x: number; z: number } | null; stand: { x: number; z: number } | null } = { from: { x: 0, z: 0 }, end: null, stand: null };
/** How far short of a door's band she is put down, metres along the route: her body clear of it. */
const SHORT_OF_DOOR = 2 * PLAYER_PUT_DOWN.radius;
const ROUTE_STEP = 0.1;
/** The most frames a tap waits for its route. */
const ROUTE_PATIENCE = 3000;
function noteRouteEnd(): void {
  const own = navigator as unknown as { route: Float32Array; routeLength: number };
  if (own.routeLength <= 0) return;
  lastRoute.end = { x: own.route[(own.routeLength - 1) * 2] ?? NaN, z: own.route[(own.routeLength - 1) * 2 + 1] ?? NaN };
  // The route walked in small steps from where she tapped, as far as the first door on it.
  const walked = [lastRoute.from];
  for (let i = 0; i < own.routeLength; i += 1) {
    const a = walked[walked.length - 1]!;
    const b = { x: own.route[i * 2] ?? NaN, z: own.route[i * 2 + 1] ?? NaN };
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / ROUTE_STEP));
    for (let k = 1; k <= steps; k += 1) walked.push({ x: a.x + ((b.x - a.x) * k) / steps, z: a.z + ((b.z - a.z) * k) / steps });
  }
  const atDoor = walked.findIndex((p) => doorBands.some((band) => bandContains(band, p.x, p.z)));
  lastRoute.stand = atDoor < 0 ? lastRoute.end : walked[Math.max(0, atDoor - Math.ceil(SHORT_OF_DOOR / ROUTE_STEP))]!;
}

/** Puts her down where the last tap's route ends (or short of the door it goes in by), if it has one and she is not there. */
function standAtLastRouteEnd(): { x: number; z: number } {
  const end = lastRoute.stand ?? { x: player.position.x, z: player.position.z };
  if (Math.hypot(end.x - player.position.x, end.z - player.position.z) > 1e-3) player.teleport(end.x, end.z);
  return end;
}

/**
 * **A park tap, aimed from where the last one's route ends** — she is put
 * down there first, then taps `(dx, dz)` from it, and walks it for 2.5 s.
 *
 * Until 14 Dec 2026 each was aimed from wherever the last 2.5 s walk had
 * left her, and that was the wall clock's to say: how soon a route landed
 * (the scheduler's 2 ms budget), and whether her two pets, closing in while
 * she stood, wedged her on the first metre — on seed 5 her 18 m tap went
 * round a lamp post, stood pinned between them for over a second and was
 * given up on some runs and not others. Every later tap was then aimed
 * somewhere else. On #906's re-solved park 5 one of those somewheres sent
 * the "far, 67 m" tap along the hotel tower's front, through its door band
 * (#910), and the castle taps after it were made from inside the hotel,
 * 900 m away (CI on #909; two runs in three on this Mac). A route is the
 * whole search's, float for float (asserted below), so its end is the same
 * on every machine, and every tap is now aimed from the same spot whatever
 * the clock or the pets did. Where each walk left her is said, and every one
 * must be in the park.
 */
const parkTapEnds: string[] = [];
/**
 * **A park tap aimed at a building is aimed somewhere else.** The taps are
 * fixed offsets, and on a park whose layout puts a building where one lands
 * the route ends at its door: on seed 0's restart 14 the "far, 80 m" tap
 * lands about a metre inside the arcade's wall, its route ends in the arcade's
 * coin-door band, and the next tap — stood on that end — is taken in on its
 * first frame (18 Dec 2026). Walking in is right for a tap on a building;
 * it is just not the question a park tap asks. So a tap whose route ends in a
 * garden door band is made again from the same spot, its aim turned 45°, and
 * the check says so.
 */
const gardenDoorBands: readonly PortalBand[] = [
  world.hotel.towerDoorBand(),
  ...world.building.doorBands(),
  ...world.reptileHouse.doorBands(),
  ...world.library.doorBands(),
  ...world.arcade.doorBands(),
  ...world.planetarium.doorBands(),
  ...world.penguinHouse.doorBands(),
].filter((band) => spaceAt(band.centreX, band.centreZ) === SPACE_GARDEN);
/** Those, and the castle's own way out: the mall's taps are walked past it. */
const doorBands: readonly PortalBand[] = [...gardenDoorBands, castleExitBand()];
const reaimed: string[] = [];
/**
 * **The park taps that walked her up to a door, and were put back.** Until a
 * route lands she walks straight at the tap, and how long that lasts is the
 * wall clock's to say: the castle wall's takes ~200 frames, and on some runs
 * those carried her in at the arcade's door on seed 5 (25 Dec 2026, two runs of
 * eight). A park tap asks about the park, so she never goes in on one.
 */
const keptOut = new Set<string>();
const parkTapAt = (what: string, aim: (from: { x: number; z: number }) => { x: number; z: number }): TapTrace => {
  const from = standAtLastRouteEnd();
  const aimed = aim(from);
  let trace: TapTrace;
  for (let turn = 0; ; turn += 1) {
    const angle = (turn * Math.PI) / 4;
    const dx = aimed.x - from.x;
    const dz = aimed.z - from.z;
    const to = { x: from.x + dx * Math.cos(angle) - dz * Math.sin(angle), z: from.z + dx * Math.sin(angle) + dz * Math.cos(angle) };
    trace = tapAndWalk(what, to.x, to.z, undefined, undefined, true);
    const end = lastRoute.end;
    const door = end ? gardenDoorBands.find((band) => bandContains(band, end.x, end.z)) : undefined;
    if (!door || turn >= 7 || spaceAt(player.position.x, player.position.z) !== SPACE_GARDEN) break;
    reaimed.push(`${what} (aimed at ${door.what}, turned ${(((turn + 1) * 180) / 4).toFixed(0)}°)`);
    player.teleport(from.x, from.z);
  }
  const p = player.position;
  parkTapEnds.push(`${what} → (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) ${spaceAt(p.x, p.z)}`);
  return trace;
};
const parkTap = (what: string, dx: number, dz: number): TapTrace => parkTapAt(what, (from) => ({ x: from.x + dx, z: from.z + dz }));

// 1. Her lattice from cold (in the game, laid behind the cat-bus ride).
for (let i = 0; i < 4000 && !routes.isWarm(herGrid); i += 1) frame();
say(routes.isWarm(herGrid), `her park lattice was laid by the scheduler (${frames.length} frames)`);
const buildsBefore = {
  full: NAV_GRID_BUILDS.full,
  sliced: NAV_GRID_BUILDS.sliced,
  forced: NAV_GRID_BUILDS.forced,
  patched: NAV_GRID_BUILDS.patched,
  patchedCells: NAV_GRID_BUILDS.patchedCells,
};
NAV_GRID_BUILDS.worstPatchMs = 0;

// 2. Taps in the park.
phase = 'park taps';
parkTap('near, 3 m', 3, 0);
parkTap('near, 5 m', 0, -5);
parkTap('middling, 18 m', 15, 10);
parkTap('middling, 21 m', -20, 5);
parkTap('far, 67 m', 60, -30);
parkTap('far, 80 m', -70, 40);
// Onto a solid: just inside the castle's back wall — a goal no route can
// stand on, so the search floods everything it can reach, the most expensive
// question there is. The back wall, not the front: the closest she can get to
// a point by the front door is the door, and that walks her in.
const door = castleEntranceBand();
const wallX = BUILDING_CENTRE_X;
const wallZ = BUILDING_CENTRE_Z - BUILDING_HALF_Z + 1.5;
parkTapAt('onto the castle wall', () => ({ x: wallX, z: wallZ }));
parkTap('far, 82 m', 50, 65);
note(`park taps, each aimed from the last one's route end: ${parkTapEnds.join('; ')}`);
process.stderr.write(
  `check:nav-frame: park taps re-aimed off a building's door: ${reaimed.length === 0 ? 'none' : reaimed.join('; ')} (of ${gardenDoorBands.length} garden door bands)\n`,
);
say(
  parkTapEnds.every((end) => end.endsWith(` ${SPACE_GARDEN}`)),
  'every park tap left her in the park — one that walks her through a door is aimed somewhere else',
);

// 3. The whole crowd chooses somewhere new in the same frame.
phase = 'crowd';
const characters = (world.npcs as unknown as { characters: { driver: { finishedIndoors?: () => void } }[] }).characters;
let told = 0;
for (const character of characters) {
  if (typeof character.driver.finishedIndoors === 'function') {
    character.driver.finishedIndoors();
    told += 1;
  }
}
say(told >= 10, `the crowd storm reached ${told} children — otherwise it plans nothing`);
for (let i = 0; i < 600; i += 1) frame();

// 4. In through the castle's front door, a child's first plan on the mall, taps inside.
phase = 'castle';
// From where the last park tap's route ends, for the reason `parkTap` gives.
const outside = standAtLastRouteEnd();
say(
  Math.abs(outside.x - BUILDING_CENTRE_X) > BUILDING_HALF_X || Math.abs(outside.z - BUILDING_CENTRE_Z) > BUILDING_HALF_Z,
  `she taps the castle door from outside the castle, (${outside.x.toFixed(2)}, ${outside.z.toFixed(2)})`,
);
// `door`: something solid stands in front of the whole doorway — she must not get in.
if (MUTATE === 'door') {
  const [x, z] = [door.centreX, door.centreZ + door.halfAlong + 1];
  world.physics.addStatic(world.physics.R.ColliderDesc.cuboid(door.halfAcross + 1, 4, 0.4).setTranslation(x, door.y, z), 'check:nav-frame blocked door');
}
tapAndWalk('to the castle door', door.centreX, door.centreZ, 25);
for (let i = 0; i < 1200 && spaceAt(player.position.x, player.position.z) === SPACE_GARDEN; i += 1) frame();
const inCastle = spaceAt(player.position.x, player.position.z) === CASTLE_MALL.space;
say(
  inCastle,
  `she walked into the castle mall (${spaceAt(player.position.x, player.position.z)})` +
    (inCastle
      ? ''
      : `: stopped at (${player.position.x.toFixed(2)}, ${player.position.y.toFixed(2)}, ${player.position.z.toFixed(2)}), ${Math.hypot(player.position.x - door.centreX, player.position.z - door.centreZ).toFixed(2)} m from the door at ` +
        `(${door.centreX.toFixed(2)}, ${door.centreZ.toFixed(2)}), navigating ${navigator.isNavigating}, round her: ${roundHer()}`),
);
const planner = (world.npcs as unknown as { planner: { beginFrame: () => void; plan: (...args: unknown[]) => number } }).planner;
const childRoute = new Float32Array(256);
let childPlanned = -1;
let childFrames = 0;
const [cax, caz, cbx, cbz] = [CASTLE_MALL.originX - 9, CASTLE_MALL.originZ - 6, CASTLE_MALL.originX + 10, CASTLE_MALL.originZ + 8];
for (let i = 0; i < 3000 && childPlanned < 0; i += 1) {
  frame(undefined, () => {
    // Asked as a child asks it, every frame until answered — with the
    // frame's plan slots handed out first, as `NpcSystem` hands them out.
    planner.beginFrame();
    childPlanned = planner.plan(CASTLE_MALL.space, cax, caz, park.sample(cax, caz, TOP_REFERENCE), cbx, cbz, park.sample(cbx, cbz, TOP_REFERENCE), childRoute);
  });
  childFrames += 1;
}
say(childPlanned > 0, `a crowd child's first plan on the mall was answered (${childPlanned} waypoints, ${childFrames} frame(s))`);
if (inCastle) {
  relativeTap('mall, 4 m', 4, 0);
  // Each from where the last one's route ends, for the reason `parkTap` gives:
  // where the walk left her had her two pets wedging her against the porch
  // wall on one run in eight (25 Dec 2026, seed 5: "mall, 19 m" set off late).
  // Kept in the mall, too: the 15 m walk passes the porch, and on one run in
  // twelve it carried her out at the exit.
  for (const [what, dx, dz] of [['mall, 12 m', -10, 6], ['mall, 15 m', 12, -9], ['mall, 19 m', -15, -12]] as const) {
    standAtLastRouteEnd();
    relativeTap(what, dx, dz, true);
  }
  standAtLastRouteEnd();
}

// 5. A tap on the mall's way out, through the real tap path.
phase = 'doorway';
const exit = world.doorwayExits.find((candidate) => candidate.band.what.includes('castle'));
let walkedOut = false;
// Counted from before she walks out: her lattice may come down on the first frame she is back, before the next tap.
const unshelvedBefore = NAV_GRID_BUILDS.unshelved;
if (inCastle && exit) {
  const o = exit.placed.frame.opening;
  const x = exit.placed.originX + (o.minX + o.maxX) / 2;
  const z = exit.placed.originZ + o.z;
  const y = exit.placed.originY + o.floorY;
  // Walk to within a few metres first, so the opening is on screen.
  tapAndWalk('towards the way out', x, z - Math.sign(o.z || 1) * 4, 6);
  standAtLastRouteEnd();
  camera.snapTo(player.position);
  camera.update(context, player.position, player.velocity);
  camera.camera.updateMatrixWorld();
  const onScreen = new Vector3(x, y, z).project(camera.camera);
  const point: TapPoint = { ndcX: onScreen.x, ndcY: onScreen.y, doubleTap: false };
  let found = false;
  tapAndWalk('the way out, by its own tap path', x, z, 8, () => {
    found = navigator.handleTap(point);
  });
  say(found, `the tap on the way out found somewhere to walk (ndc ${onScreen.x.toFixed(2)}, ${onScreen.y.toFixed(2)})`);
  for (let i = 0; i < 1500 && spaceAt(player.position.x, player.position.z) !== SPACE_GARDEN; i += 1) frame();
  walkedOut = spaceAt(player.position.x, player.position.z) === SPACE_GARDEN;
}
process.stderr.write(`check:nav-frame: taps kept out of a door they walked up to, park and mall: ${keptOut.size === 0 ? 'none' : [...keptOut].join('; ')}\n`);
say(
  walkedOut,
  `the doorway tap walked her out of the castle (${exit ? exit.band.what : 'no castle exit found'})` +
    (walkedOut
      ? ''
      : `: still in ${spaceAt(player.position.x, player.position.z)} at (${player.position.x.toFixed(2)}, ${player.position.y.toFixed(2)}, ${player.position.z.toFixed(2)}), ` +
        `navigating ${navigator.isNavigating}, round her: ${roundHer()}`),
);

// 6. Taps in the park the moment she is back: her park lattice comes off the
// shelf it was put on at the door, patched, rather than laid again.
phase = 'back in the park';
relativeTap('just out, 6 m', 0, 6);
const cameDown = NAV_GRID_BUILDS.unshelved - unshelvedBefore;
say(!walkedOut || cameDown === 1, `back in the park, her park lattice came off the shelf (${cameDown} time(s)) rather than being laid again`);
relativeTap('just out, 40 m', -30, 26);
tapAndWalk('just out, onto the castle wall', wallX, wallZ);

// 7. Until nothing is left to answer.
phase = 'drain';
let drained = 0;
for (; drained < 2400 && routes.pendingCount > 0; drained += 1) frame();
// Read here: a child may ask for a new route on the last of the frames below.
const leftWaiting = routes.pendingCount;
for (let i = 0; i < 120; i += 1) frame();

// ------------------------------------------------------------------- verdicts

// Her first lattice from cold is, in the game, laid behind the cat-bus ride,
// by code running for the first time in the process — the JIT's first pass,
// which no frame of play repeats. Reported, not held to the limit.
const played = frames.filter((f) => f.phase !== 'cold');
const coldWorst = Math.max(0, ...frames.filter((f) => f.phase === 'cold').map((f) => f.cpuMs));
const worst = played.reduce((a, b) => (b.cpuMs > a.cpuMs ? b : a), played[0] ?? { cpuMs: 0, wallMs: 0, phase: 'none', parts: [] });
const sortedCpu = played.map((f) => f.cpuMs).sort((a, b) => a - b);
const p99 = sortedCpu[Math.floor(sortedCpu.length * 0.99)] ?? 0;
const over = played.filter((f) => f.cpuMs > FRAME_LIMIT_MS);
const overBudget = played.filter((f) => f.cpuMs > NAV_WARM_BUDGET_MS).length;
const worstWall = Math.max(...played.map((f) => f.wallMs));
say(played.length > 1000, `the session played ${played.length} frames after her first lattice (more than 1000)`);
note(
  `MEASURED, NOT ASSERTED (a CPU-time limit on a shared runner cannot be deterministic; see the header): CPU spent finding its way per frame of play — ` +
    `worst ${worst.cpuMs.toFixed(2)} ms (${worst.phase}), p99 ${p99.toFixed(2)} ms, ${over.length} over the ${FRAME_LIMIT_MS} ms mark, ` +
    `${overBudget} over the ${NAV_WARM_BUDGET_MS} ms budget, of ${played.length} frames`,
);
note(
  `NOT asserted: her first lattice from cold (in the game, laid behind the cat-bus ride; here first-run JIT) — worst frame ${coldWorst.toFixed(2)} ms CPU over ${frames.length - played.length} frames; ` +
    `garbage collections inside route-finding calls, taken off them: ${(gcInNavUs / 1000).toFixed(1)} ms in all, worst ${worstGcInNavMs.toFixed(2)} ms in one call`,
);
note(`wall clock (reported, not asserted): worst frame ${worstWall.toFixed(2)} ms of route-finding; scheduler: ${JSON.stringify(routes.stats)}`);
const byPhase = new Map<string, number>();
for (const f of frames) byPhase.set(f.phase, Math.max(byPhase.get(f.phase) ?? 0, f.cpuMs));
note(`worst frame by phase (CPU ms): ${[...byPhase.entries()].map(([p, ms]) => `${p} ${ms.toFixed(2)}`).join(', ')}`);
for (const f of [...frames].sort((a, b) => b.cpuMs - a.cpuMs).slice(0, 6)) note(`  a worst frame: ${f.cpuMs.toFixed(2)} ms CPU (${f.phase}): ${f.parts.join(', ') || 'calls under 0.5 ms each'}`);

say(
  compared > 0 && mismatches.length === 0,
  `every answer is the whole search's route, float for float (${compared} compared, ${passingCompared} of them with visitors to leave room for, ${uncomparable} whose lattice had moved on before they could be)${mismatches.length ? `: ${mismatches.join(' | ')}` : ''}`,
);
if (!sliced) note('no route went through the scheduler (sync), so the comparison above compared nothing');
// What booting with no bus (#883) took away, said on every run.
const restarts = routes.stats.restarts;
note(
  `NOT covered: the cat-bus arrival. The session boots with no bus (#883), so her lattice is laid from cold with no bus running, and the bus's ` +
    `${ARRIVAL_KID_COUNT} children do not plan their way in during her taps (children plan in the park in step 3's crowd storm instead). ` +
    `Searches begun again (\`RouteScheduler.stats.restarts\`: pre-empted by another request, or their lattice changed under them): ${restarts}` +
    (restarts === 0 ? ' — none, so the comparison above compared no restarted search, and nothing else drives that path' : ''),
);

say(leftWaiting === 0, `nothing was left waiting (${leftWaiting} pending after ${drained} drain frames)`);

const sliceBuilt = NAV_GRID_BUILDS.sliced - buildsBefore.sliced;
note(
  `NOT asserted: patches (a collider came or went) are still done in one go inside a warm — ${NAV_GRID_BUILDS.patched - buildsBefore.patched} this session, ` +
    `${NAV_GRID_BUILDS.patchedCells - buildsBefore.patchedCells} cells redone in all, worst ${NAV_GRID_BUILDS.worstPatchMs.toFixed(2)} ms (wall). A burst of colliders in one ` +
    `place is one patch; 24 dropped at once in the park cost ~17 ms (Node, 13 Nov). Counted in the frame limit above whenever one lands in the session.`,
);
const forced = NAV_GRID_BUILDS.forced - buildsBefore.forced;
say(
  oneTaskBuilds === 0 && forced === 0 && sliceBuilt >= 1,
  `after her first lattice: ${sliceBuilt} lattice(s) laid in slices, ${oneTaskBuilds} laid whole in one task${oneTaskWhat.length ? ` (${oneTaskWhat.join(', ')})` : ''}, ` +
    `${forced} half-laid one finished in one go — must be 0 and 0, with at least 1 sliced`,
);
say(
  windowCalls === 0,
  `the put-down laid no lattice: ${windowCalls} window call(s) (\`NavGrid.around\`), ${(windowCpuUs / 1000).toFixed(1)} ms in all, ` +
    `worst ${worstWindowMs.toFixed(2)} ms — it asks the physics where her body fits (world/dismount.ts), so must be 0`,
);

const late = taps.filter((t) => t.setOff < 0 || t.setOff > SET_OFF_FRAMES);
say(late.length === 0, `she set off within ${SET_OFF_FRAMES} frames of every tap (${taps.length} taps)${late.length ? `; late: ${late.map((t) => `${t.what} ${t.setOff} (round her then: ${t.held ?? 'not asked'})`).join(', ')}` : ''}`);
note(`taps — frames until she moved / until her route landed: ${taps.map((t) => `${t.what} (${t.metres.toFixed(0)} m) ${t.setOff}/${t.routed}`).join('; ')}`);

// ------------------------------------------------------------------ the shelf

// Her grid puts the park's lattice on a shelf when she walks into a room and
// takes it down when she walks out (`NavGrid`'s `shelf`). Proved here, after
// the session so its colliders cannot touch the session's lattices, on a
// still world — nothing stepped, so nothing moves under the comparison: a
// lattice of the park, a room's lattice laid over it (the park's shelved),
// colliders dropped in the park while she is "in the room", and the park's
// taken down again and patched. It must come down rather than be laid again,
// see the dropped colliders, and equal a whole rebuild cell for cell. (On a
// running world no lattice equals a whole rebuild for long, shelved or not: a
// moving collider — the train — never bumps the revision, so the cells it
// crosses keep the levels they had when laid. Measured on a lattice that never
// left the park: cell 127,221 differs after 20 s of world.update. That is
// step 1's rule for moving colliders, not the shelf's.)
{
  // Her lattice's twin, following a space this clause moves it between — as
  // `World.spaceBounds` follows where she stands.
  const parkBounds = GARDEN_PLAY_BOUNDARY;
  let here: ParkBoundary = parkBounds;
  const twin = playerNavGrid({ physics: world.physics, spaceBounds: () => here, routeConnectors: world.routeConnectors });
  const physics = world.physics;
  paused += 1;
  while (!twin.warm(50));
  const before = { unshelved: NAV_GRID_BUILDS.unshelved, full: NAV_GRID_BUILDS.full, mismatches: NAV_GRID_BUILDS.mismatches.length };
  const blockedBefore = (twin as unknown as { blocked: Uint8Array }).blocked.slice();
  here = castleFloorBounds(CASTLE_MALL);
  while (!twin.warm(50));
  const dropped = Array.from({ length: 24 }, (_, i) => {
    const x = (i % 6) * 5 - 12;
    const z = Math.floor(i / 6) * 5 - 20;
    return physics.addStatic(physics.R.ColliderDesc.cylinder(1.5, 1).setTranslation(x, terrainHeight(x, z) + 1, z), 'check:nav-frame drop');
  });
  here = parkBounds;
  const wholeBefore = NAV_GRID_BUILDS.full;
  while (!twin.warm(50));
  const cameDownHere = NAV_GRID_BUILDS.unshelved - before.unshelved;
  const laidAgain = NAV_GRID_BUILDS.full - wholeBefore;
  const blockedAfter = (twin as unknown as { blocked: Uint8Array }).blocked;
  let seen = 0;
  for (let i = 0; i < blockedAfter.length; i += 1) if (blockedAfter[i] !== blockedBefore[i]) seen += 1;
  (twin as unknown as { verifyAgainstWhole(boundary: unknown): void }).verifyAgainstWhole(parkBounds);
  const differs = NAV_GRID_BUILDS.mismatches.slice(before.mismatches);
  for (const collider of dropped) physics.remove(collider);
  paused -= 1;
  say(
    cameDownHere === 1 && laidAgain === 0 && differs.length === 0,
    `the shelf: back from a room, her park lattice came off the shelf (${cameDownHere}), was laid again ${laidAgain} time(s), and equals a whole rebuild` +
      (differs.length ? `: ${differs.slice(0, 2).join(' | ')}` : ''),
  );
  say(seen > 0, `CONTROL: the ${dropped.length} colliders dropped in the park while she was "in the room" are in the lattice that came down (${seen} cells changed) — the comparison above can see a change`);
}

// ------------------------------------------------------------------ the control

// Today's code under the same instrument: a navigator with no scheduler plans
// every route whole, in the frame that asks. It must be seen.
phase = 'control';
navigator.cancel();
quietly(() => player.teleport(2, 6));
for (let i = 0; i < 4; i += 1) frame();
const control = quietly(() => new TapNavigator(player, camera, input as never, herGrid, () => Infinity, null));
const controlFrames: number[] = [];
const controlTap = (x: number, z: number): void => {
  navigator.cancel();
  frameCpuUs = 0;
  frameWallMs = 0;
  quietly(() => control.navigateTo(x, park.sample(x, z, TOP_REFERENCE), z));
  controlFrames.push(frameCpuUs / 1000);
  note(`control tap from (${player.position.x.toFixed(1)}, ${player.position.z.toFixed(1)}) to (${x.toFixed(1)}, ${z.toFixed(1)}): ${(frameCpuUs / 1000).toFixed(2)} ms, ${(control as unknown as { routeLength: number }).routeLength} waypoints, navigating ${control.isNavigating}`);
  control.cancel();
};
controlTap(wallX, wallZ);
controlTap(player.position.x + 60, player.position.z - 30);
const controlWorst = Math.max(...controlFrames);
note(
  `CONTROL for the measurement (printed, not asserted): the same instrument round today's whole-route navigator sees ${controlFrames.map((ms) => ms.toFixed(1)).join(' and ')} ms in one frame — ` +
    (controlWorst > FRAME_LIMIT_MS ? `over the ${FRAME_LIMIT_MS} ms mark, so the mark can be seen` : `NOT over the ${FRAME_LIMIT_MS} ms mark: the frame measurement above could not see a whole search`),
);

for (const name of methods) navProto[name] = original[name] as (...args: unknown[]) => unknown;

if (failures > 0) {
  console.error(`check:nav-frame: ${failures} failure(s)`);
  process.exit(1);
}
console.log('check:nav-frame passed');
