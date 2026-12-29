/**
 * **One attempt at one park: build it, and ask it every acceptance measure.**
 *
 * ```
 * LGP_SEED=11 LGP_PARK_RESTART=0 pnpm run park:attempt
 * ```
 *
 * The unit of work of the root acceptance loop (`scripts/lib/acceptedPark.mts`):
 * a fresh process per attempt, because the seed and the restart are read once,
 * at module load, by everything that generates anything — one process can
 * build exactly one park. It builds restart `LGP_PARK_RESTART` of park
 * `LGP_SEED` headlessly, then asks it:
 *
 * 1. every entry of `PARK_ACCEPTANCE` (`test/procgen/invariants.ts`) — the
 *    furnished floors and every procgen invariant, the same functions the
 *    suite asserts;
 * 2. the per-park clauses of four check scripts, through the functions those
 *    scripts are printers over (`ACCEPTANCE_CHECK_MEASURES` below) — each
 *    judges a decision a different restart could change;
 * 3. `check:park`'s measures (`scripts/lib/parkFindings.mts`), ratchet
 *    enforced — last, because `checkHoppableColliders` demotes colliders as
 *    the game's boot does, and the invariants are measured on the park as
 *    built, exactly as the suite measures them.
 *
 * **No game-behaviour check is asked** (Jim, 11 Dec 2026: the generation
 * "should only create good parks", with the final checks "only for truly
 * global rules"). `check:slide-rider`, `check:pet-slide`, `check:rail-race`,
 * `check:hotel`, `check:cat-bus`, `check:npc-dispersal` and
 * `check:stall-accommodate` play the game forward on a park: a failure there is
 * the game code's, never the layout's, so it is fixed at cause and never a
 * reason to start a park again. They still run, on the checked-in parks, in
 * the `check` chain.
 *
 * **Except where a clause is about the layout, and then it is an invariant.**
 * `check:rail-race`'s camera and face clauses depend on the ring's shape, which
 * follows the park's boundary: no rig change mends a ring whose hairpin turns
 * her face from the lens (seed 14 restart 2, 3 Oct 2026). Taking the whole
 * check out on 11 Dec took those with it, and three of #906's sixteen fresh
 * solves (parks 3, 5, 15) then shipped such rings. They are asked again, as the
 * invariants `raceCameraFramesTheRide` and `riderFaceStaysInView`, through the
 * functions the check prints (`lib/raceCameraFindings.mts`).
 *
 * Which checks are deliberately *not* asked, and why, is listed in
 * `docs/design/STRUCTURAL-BACKTRACKING.md` ("Outside acceptance").
 *
 * **`LGP_PARK_FILE=<file>`: the attempt is the park hydrated from that file**
 * — the park a child is shipped, not a fresh solve. The file is offered and its
 * restart set before anything loads (`ts-extension-resolver-register.mjs`), so
 * this process and every check script it runs build from the file. The
 * attempt then also asks that nothing was searched (`hydrate`, a measure like
 * any other): a "hydrated" park quietly re-solved would be a fresh solve
 * passing for the file. `build:parks` runs this on every file it ships.
 *
 * A build that throws is an attempt that failed, not a crash of the loop: a
 * solver giving up is one more reason to start again.
 *
 * Prints one line, `park-attempt: {json}`, on stdout — the verdict the loop
 * reads. Exit 0 whether or not the park passed; non-zero only if this script
 * itself broke.
 */
import './headless-canvas.mjs';
import { cpuMs } from './lib/cpuClock.mts';
import type { HeadlessPark } from './park-harness.mts';
import { buildBug } from './lib/attemptError.mts';
import {
  describeNotAsked,
  runStages,
  type MeasureOutcome,
  type NotAsked,
  type Stage,
  type StageMeasure,
  REPORTED_ONLY,
} from './lib/attemptStages.mts';

/**
 * What one in-process check measure says about a park: `faults` fail the
 * attempt (a reason to start again); `voids` mean the instrument could not
 * measure at all — a broken measure, which stops the loop like a throw does.
 */
interface CheckVerdict {
  readonly faults: readonly string[];
  readonly voids: readonly string[];
}

/**
 * **Check scripts whose per-park clauses are acceptance measures, asked
 * in-process** through the one function each script is a printer over, so the
 * attempt pays no second park build for them. Each judges something the park's
 * own decisions set — where the Rail Race stands its trestles against the
 * road, where the Sky Cruiser's loop crosses the castle, how tight that loop
 * turns — so a different restart can pass it. Measured on seed 5 restart 0:
 * well under a second together, against a ~25 s park build.
 */
/** Which park an in-process measure is looking at, for the ones keyed on the seed. */
interface AttemptPark {
  readonly seed: number;
  readonly restart: number;
}

const ACCEPTANCE_CHECK_MEASURES: readonly (readonly [
  string,
  (park: HeadlessPark, which: AttemptPark) => Promise<CheckVerdict>,
])[] = [
  [
    'check:every-seed-builds',
    async (_park, { seed, restart }) => {
      const { LAYOUT_TRACE } = await import('../src/world/parkLayout.ts');
      const { builtWellProblems, falseRefusalProblem, falseRefusalsOf, layoutTraceCounts } = await import(
        './lib/builtWell.mts'
      );
      // A park hydrated from its file (`LGP_PARK_FILE`) ran no layout search;
      // the solve that made it recorded the trace's summary in the file.
      const { offeredParkFile } = await import('../src/world/prebuilt/parkFileStore.ts');
      const counts = layoutTraceCounts(
        LAYOUT_TRACE.length > 0 ? LAYOUT_TRACE : (offeredParkFile()?.measures.layoutTrace ?? []),
      );
      // A false refusal is the rung's instrument being wrong: a void, never a restart.
      // Proving one costs a second build, so it is asked only when the rung fired —
      // and it is a solve, so never of a checked-in file under validation (`unsolved`).
      if (counts.rungFired > 0 && unsolved) askedOfASolveOnly.push('check:every-seed-builds (the layout rung\'s false-refusal proof)');
      const falseRefusal =
        counts.rungFired > 0 && !unsolved ? falseRefusalProblem(seed, await falseRefusalsOf(seed, restart)) : null;
      // **Not "built well".** How many times the layout reached decision zero
      // is how hard the search worked, not a property of the park: decision
      // zero is a rung of the backtracking ladder, used as designed. Judging
      // it rejected seed 11's restarts 0-3 for searching, not for any defect
      // (#705 review, 2 Oct). Search cost is bounded by SolveBudget's caps and
      // the Parks job's per-seed timeout; it never restarts a park.
      // A missing layout trace is still the instrument failing: a void.
      const unmeasured = builtWellProblems(seed, counts, true).filter((p) => p.startsWith('UNMEASURED'));
      return { faults: [], voids: [...unmeasured, ...(falseRefusal ? [falseRefusal] : [])] };
    },
  ],
  [
    'check:entrance-road',
    async (park) => {
      const { measureEntranceRoad, entranceRoadFaults, entranceRoadVoids } = await import('./lib/entranceRoad.mts');
      const report = await measureEntranceRoad(park);
      return { faults: entranceRoadFaults(report), voids: entranceRoadVoids(report) };
    },
  ],
  [
    'check:swept-bus',
    async (park) => {
      const { measureSweptBus, sweptBusIntrusion, sweptBusVoids } = await import('./lib/sweptBus.mts');
      const report = await measureSweptBus(park);
      const intrusion = sweptBusIntrusion(report);
      return { faults: intrusion === null ? [] : [intrusion], voids: sweptBusVoids(report) };
    },
  ],
  [
    'check:coplanar',
    async (park) => {
      const { gardenCoplanarRegressions } = await import('./lib/coplanarRatchet.mts');
      return { faults: await gardenCoplanarRegressions(park), voids: [] };
    },
  ],
  [
    'check:castle-towers',
    async (park) => {
      const { castleTowerFindings } = await import('./lib/castleTowers.mts');
      // Only the clauses a park decides: turret solidity is code, fixed at cause.
      const { decisions, voids } = await castleTowerFindings(park);
      return { faults: decisions, voids };
    },
  ],
  [
    'check:path-preference',
    async (park) => {
      const { pathPreference } = await import('./lib/pathPreference.mts');
      // Only the clauses the park decides (the network it drew, how routes sit
      // on it); the router's own are code, fixed at cause.
      const { decisions, voids } = await pathPreference(park, { quiet: true, clauses: 'decisions' });
      return { faults: decisions, voids };
    },
  ],
  [
    'check:waypoints',
    async () => {
      const { waypointFindings } = await import('./lib/waypointFindings.mts');
      const { voids, failures } = await waypointFindings();
      return { faults: failures.map((f) => `(${f.x}, ${f.z}) ${f.why}`), voids };
    },
  ],
  [
    'check:castle-window',
    async (park) => {
      const { castleWindowFindings } = await import('./lib/rideFindings.mts');
      return { faults: (await castleWindowFindings(park)).complaints, voids: [] };
    },
  ],
  [
    'check:cruiser-turn-radius',
    async () => {
      const { cruiserTurnRadius } = await import('./lib/rideFindings.mts');
      return { faults: (await cruiserTurnRadius()).complaints, voids: [] };
    },
  ],
];

export interface AttemptFailure {
  /** The measure's name — an invariant's test name, `check:park <key>`, or `build`. */
  readonly measure: string;
  readonly count: number;
  /** The first few complaints, verbatim. */
  readonly first: readonly string[];
}

export interface BacktrackStats {
  readonly refusals: number;
  readonly retries: number;
  readonly accommodations: number;
  readonly unwinds: number;
  readonly deepestUnwind: number;
  readonly decisionZero: number;
  readonly forgone: number;
  /** The driver budget that ended the solve, or null (`SolveStats.exhausted`). */
  readonly exhausted: string | null;
}

export interface AttemptVerdict {
  readonly seed: number;
  readonly restart: number;
  readonly built: boolean;
  readonly accepted: boolean;
  /** A measure threw: an instrument bug no restart can fix. The loop stops on it. */
  readonly broken: string | null;
  readonly failures: readonly AttemptFailure[];
  /** How many measures were asked, so a verdict that asked nothing cannot pass for one that asked everything. */
  readonly measuresAsked: number;
  readonly cpuMs: { readonly build: number; readonly invariants: number; readonly checks: number; readonly findings: number };
  /**
   * How hard the driver worked inside this park — the backtracking below the
   * root rung, per phase: refusals, retries, accommodations, unwinds, trips to
   * decision zero, forgone optional increments. Null where the phase never ran.
   */
  readonly backtracking: { readonly plan: BacktrackStats | null; readonly world: BacktrackStats | null };
  readonly wallMs: number;
  /**
   * The measures this attempt never asked, because an earlier, cheaper stage
   * had already rejected the park (or found a void). Null when every measure
   * was asked, which an accepted verdict always is.
   */
  readonly notAsked: NotAsked | null;
  /** CPU per stage asked, in order. */
  readonly stageCpuMs: readonly number[];
  /** The park file this attempt hydrated (`LGP_PARK_FILE`), or null for a fresh solve. */
  readonly parkFile: string | null;
  /**
   * The placement digest of the park this attempt built
   * (`scripts/lib/parkLayoutDigest.mts`), taken straight after the build —
   * before any measure moves anything. Null when the build threw.
   */
  readonly layout: string | null;
  /**
   * Measures that only a solve can be asked, **not asked of this attempt**
   * because it was told its file has no solve behind it
   * (`LGP_PARK_FILE_UNSOLVED`, set by `validate:parks`). Empty for a fresh
   * solve and for `build:parks`' own file attempts, which ask everything.
   */
  readonly askedOfASolveOnly: readonly string[];
}

const parkFile = process.env['LGP_PARK_FILE'] || null;
/**
 * **`LGP_PARK_FILE_UNSOLVED=1`: this file is a checked-in park being validated,
 * and nothing may be solved to judge it** (`validate:parks`,
 * `scripts/lib/parkFiles.mts`). Every measure a *file* can be asked is asked,
 * exactly as below — `check:stall-accommodate` included, since it resumes the
 * stalls builder over the hydrated park rather than needing a search's. The one
 * that needs a live search — the layout rung's false-refusal proof, which is a
 * second solve, and only when the rung fired (no checked-in park today) — is
 * **not asked**, and the verdict names it (`askedOfASolveOnly`) so no log reads
 * as though it passed. It is asked when the park is solved (`build:parks`).
 */
const unsolved = parkFile !== null && process.env['LGP_PARK_FILE_UNSOLVED'] === '1';
const askedOfASolveOnly: string[] = [];
const seed = Number(process.env['LGP_SEED'] ?? NaN);
// A file names its own restart (and the register hook refused a contradicting LGP_PARK_RESTART).
const restart = parkFile
  ? Number((globalThis as { __LGP_PARK_RESTART__?: number }).__LGP_PARK_RESTART__)
  : Number(process.env['LGP_PARK_RESTART'] ?? 0);
if (!Number.isInteger(seed) || seed < 0 || !Number.isInteger(restart) || restart < 0) {
  console.error(`park-attempt: LGP_SEED (${process.env['LGP_SEED']}) and LGP_PARK_RESTART must be non-negative integers`);
  process.exit(2);
}

const FIRST = 3;
const began = performance.now();
const failures: AttemptFailure[] = [];
let measuresAsked = 0;
let built = false;
let buildCpu = 0;
let invariantsCpu = 0;
let checksCpu = 0;
let findingsCpu = 0;

/**
 * The solve's own give-up, where an error carries one: it arrives wrapped
 * (`park plan forced here`, its cause the `ParkSolveExhausted`), and its first
 * line is the one that says what spent the solve — the wrapper's says nothing.
 */
const solveGiveUp = (error: unknown): Error | null => {
  let at: unknown = error;
  for (let depth = 0; at instanceof Error && depth < 6; depth += 1) {
    if (at.message.startsWith('park solve:')) return at;
    at = at.cause;
  }
  return null;
};

const firstLine = (error: unknown): string => {
  const shown = solveGiveUp(error) ?? error;
  return (shown instanceof Error ? `${shown.name}: ${shown.message}` : String(shown)).split('\n')[0]?.slice(0, 800) ?? '';
};

/**
 * A measure that throws is an instrument bug, not a park that failed: a
 * restart cannot fix it, and letting the loop restart on it would hide it
 * behind a long search. So it is reported as `broken`, and the loop stops.
 */
let broken: string | null = null;

const cpu0 = cpuMs();
let facts: import('../test/procgen/parkFacts.ts').ParkFacts | null = null;
try {
  const { buildParkFacts } = await import('../test/procgen/parkFacts.ts');
  facts = await buildParkFacts(seed, restart);
  built = true;
} catch (error) {
  // The build itself gave up — a solver exhausted, a search that threw. That
  // is a park that could not be made from this stream: a reason to start again.
  // **Unless it is a bug** (`lib/attemptError.mts`: a TypeError, RangeError,
  // ReferenceError or SyntaxError anywhere in its cause chain): a restart
  // cannot fix that and must never be what hides it, so it is `broken`.
  const bug = buildBug(error);
  if (bug) broken ??= `build: ${firstLine(bug)}${bug.stack ? ` @ ${(bug.stack.split('\n')[1] ?? '').trim()}` : ''}`;
  failures.push({ measure: 'build', count: 1, first: [firstLine(bug ?? error)] });
}
buildCpu = cpuMs() - cpu0;

if (facts && parkFile) {
  // The file's park, or nothing: every search the game does not have must
  // have stayed idle while it was built.
  measuresAsked += 1;
  const complaints: string[] = [];
  const { parkPlanHydrated } = await import('../src/world/parkPlan.ts');
  const { parkSolveStats } = await import('../procgen/world/planSolver.ts');
  const { worldSolveTrace } = await import('../procgen/world/worldPhaseSolver.ts');
  const { builtDecisions } = await import('../procgen/world/builtLog.ts');
  if (!parkPlanHydrated()) complaints.push(`the plan was not hydrated from ${parkFile}`);
  if (parkSolveStats() !== null) complaints.push('the plan driver ran — the park was searched, not hydrated');
  if (worldSolveTrace().length > 0) complaints.push('the world phase was searched, not hydrated');
  const searched = Object.keys(builtDecisions().values);
  if (searched.length > 0) complaints.push(`the World searched ${searched.join(', ')} instead of reading the file`);
  if (complaints.length > 0) failures.push({ measure: 'hydrate', count: complaints.length, first: complaints.slice(0, FIRST) });
}

const backtrackOf = (stats: BacktrackStats | null | undefined): BacktrackStats | null =>
  stats
    ? {
        refusals: stats.refusals,
        retries: stats.retries,
        accommodations: stats.accommodations,
        unwinds: stats.unwinds,
        deepestUnwind: stats.deepestUnwind,
        decisionZero: stats.decisionZero,
        forgone: stats.forgone,
        exhausted: stats.exhausted ?? null,
      }
    : null;
// Taken now, straight after the build: the simulated checks below build
// fresh Worlds of their own, and the world phase's stats would then be theirs.
// Not wrapped in a catch: a build that threw before the plan existed already
// reads as null stats (the accessors return null), and an import that fails is
// a broken instrument that must be loud — a swallowing catch here once hid a
// moved module and filed `backtracking: null` for every attempt (found on #705).
// And the placement digest, for the same reason: it is of the attempt's own
// park as built, before a measure or a second World commits another claim.
const layout = facts ? (await (await import('./lib/parkLayoutDigest.mts')).digestBuiltPark(facts.headless.world)).layout : null;
// From procgen/: the solvers moved out of the game (#705).
const { parkSolveStats } = await import('../procgen/world/planSolver.ts');
const { worldSolveStats } = await import('../procgen/world/worldPhaseSolver.ts');
const backtracking: AttemptVerdict['backtracking'] = {
  plan: backtrackOf(parkSolveStats()),
  world: backtrackOf(worldSolveStats()),
};


/**
 * **The measures in cost order, cheapest stage first** (`lib/attemptStages.mts`):
 * a rejected attempt pays only up to the stage that rejected it, and an
 * accepted one has been asked every measure. The order is a cost order and
 * nothing else.
 *
 * 1. **Placement** — every invariant, then the checks that read the attempt's
 *    own park (path-preference last of them, because it routes over the park).
 * 2. **Whole park** — `check:park`'s findings, which demote the park's
 *    hoppable colliders as the game's boot does, so every check that reads the
 *    undemoted park runs before it.
 *
 * Nothing that plays the game forward is asked (see the header).
 */
let notAsked: NotAsked | null = null;
let stageCpuMs: readonly number[] = [];
if (facts) {
  const parkFacts = facts;
  const outcome = (name: string, faults: readonly string[], voids: readonly string[]): MeasureOutcome =>
    voids.length > 0
      ? { failures: [{ measure: name, count: voids.length, first: voids.slice(0, FIRST) }], broken: `${name}: ${voids[0]}` }
      : { failures: faults.length > 0 ? [{ measure: name, count: faults.length, first: faults.slice(0, FIRST) }] : [], broken: null };

  const { PARK_ACCEPTANCE, REPORTED_WHEN_SOLVED } = await import('../test/procgen/invariants.ts');
  const invariants: StageMeasure[] = PARK_ACCEPTANCE.map(([name, measure]) => ({
    name,
    cpu: 'invariants' as const,
    run: () => {
      const faults = measure(parkFacts);
      if (unsolved || !REPORTED_WHEN_SOLVED.includes(name)) return outcome(name, faults, []);
      for (const fault of faults) process.stderr.write(`${REPORTED_ONLY}restart ${restart}, ${name}: ${fault}\n`);
      return outcome(name, [], []);
    },
  }));
  const parkCheck = ([name, measure]: (typeof ACCEPTANCE_CHECK_MEASURES)[number]): StageMeasure => ({
    name,
    cpu: 'checks',
    run: async () => {
      const { faults, voids } = await measure(parkFacts.headless, { seed, restart });
      return outcome(name, faults, voids);
    },
  });
  const findings: StageMeasure = {
    name: 'check:park',
    cpu: 'findings',
    run: async () => {
      const { measureParkFindings } = await import('./lib/parkFindings.mts');
      const park = measureParkFindings(parkFacts.headless, true);
      return {
        failures: park.regressions.map((line) => ({ measure: `check:park ${line.split(':')[0] ?? line}`, count: 1, first: [line] })),
        broken: null,
      };
    },
  };

  const pathPreference = ACCEPTANCE_CHECK_MEASURES.filter(([name]) => name === 'check:path-preference');
  const lightChecks = ACCEPTANCE_CHECK_MEASURES.filter(([name]) => name !== 'check:path-preference');
  const stages: Stage[] = [
    { name: 'placement', measures: [...invariants, ...lightChecks.map(parkCheck), ...pathPreference.map(parkCheck)] },
    { name: 'whole park', measures: [findings] },
  ];
  const result = await runStages(stages);
  failures.push(...result.failures);
  broken ??= result.broken;
  measuresAsked += result.measuresAsked;
  notAsked = result.notAsked;
  stageCpuMs = result.stageCpuMs.map((ms) => Math.round(ms));
  invariantsCpu = result.cpuMs.invariants;
  checksCpu = result.cpuMs.checks;
  findingsCpu = result.cpuMs.findings;
  if (notAsked) process.stderr.write(`park-attempt: ${describeNotAsked(notAsked)}\n`);
  if (unsolved) {
    process.stderr.write(
      `park-attempt: seed ${seed} is a checked-in file with no solve behind it, so ${askedOfASolveOnly.length} measure(s) that need a ` +
        `live search were NOT asked: ${askedOfASolveOnly.join(', ') || '(none)'}\n`,
    );
  }
}

const verdict: AttemptVerdict = {
  seed,
  restart,
  built,
  accepted: built && failures.length === 0 && broken === null,
  broken,
  failures,
  measuresAsked,
  cpuMs: {
    build: Math.round(buildCpu),
    invariants: Math.round(invariantsCpu),
    checks: Math.round(checksCpu),
    findings: Math.round(findingsCpu),
  },
  wallMs: Math.round(performance.now() - began),
  notAsked,
  stageCpuMs,
  backtracking,
  parkFile,
  layout,
  askedOfASolveOnly,
};
process.stdout.write(`park-attempt: ${JSON.stringify(verdict)}\n`);
// Handles the build left open (timers in the World) must not keep the process alive.
process.exit(0);
