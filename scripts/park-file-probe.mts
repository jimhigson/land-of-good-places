/**
 * **One park, one process: solve it and write its park file, or hydrate it
 * from one — and digest what was built either way.** The instrument behind
 * `check:prebuilt-park` and `build:parks` (`docs/design/PREBUILT-PARKS.md`).
 *
 * ```
 * LGP_SEED=11 node … scripts/park-file-probe.mts solve   <out.json>
 * LGP_SEED=11 node … scripts/park-file-probe.mts write   <out.json>   # solve, no digest (the dev server)
 * LGP_SEED=11 node … scripts/park-file-probe.mts hydrate <in.json>
 * LGP_SEED=11 node … scripts/park-file-probe.mts perturb <in.json>
 * ```
 *
 * One park per process because the seed is read once at import and
 * `paths.ts` keeps module state: a second park in the same process would be
 * measuring the first one's leftovers. The last line on stdout is JSON — the
 * digest (`scripts/lib/parkDigest.mts`, the same function `park-digest.mts`
 * uses), whether the plan was hydrated, whether the backtracking driver was
 * ever constructed (it must not be: the hydrated path is the client's, which
 * has no driver — if it ran, the "hydrated" park was quietly re-solved and
 * matching the fresh one proves nothing), and what each stage cost.
 *
 * Restarts: `solve` builds `LGP_PARK_RESTART` (the accept loop sets it per
 * attempt); `hydrate` builds the restart the file names, set the way the
 * browser's boot sets it (`__LGP_PARK_RESTART__`, before the park's modules
 * load). Both report the restart they built, and `parkFiles.mts` requires both
 * to be the restart the loop accepted.
 *
 * With `LGP_KEEP_PLACES=1` a solve takes every ride, building, railway and
 * bridge where the committed park has it, and lays only the paths and what
 * follows them anew (`scripts/lib/replayedPlan.mts`): for a layout Jim has
 * approved, when what stands between its places changes. A park that will not
 * take the new paths fails, and says why.
 *
 * `perturb` hydrates from the file with the Sky Cruiser's track raised half a
 * metre and its first tree moved a metre east: the control on both
 * instruments. The whole-park digest (`park`) and the placement digest
 * (`layout`, `scripts/lib/parkLayoutDigest.mts`) must each differ from the
 * file's, or that comparison is blind to the file's contents.
 */
import './headless-canvas.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

import { cpuMs } from './lib/cpuClock.mts';
import type { ParkFile } from '../src/world/prebuilt/parkFile.ts';
import type { Json } from '../src/world/prebuilt/plainData.ts';
// From the leaf, not `parkFile.ts`: nothing that loads the park may be
// imported before a hydrate run has offered its file.
import { PARK_FILE_FEATURES } from '../src/world/prebuilt/parkFileName.ts';
import { offerParkFile } from '../src/world/prebuilt/parkFileStore.ts';

const [mode, path] = process.argv.slice(2);
if ((mode !== 'solve' && mode !== 'write' && mode !== 'hydrate' && mode !== 'perturb') || !path) {
  throw new Error('usage: park-file-probe.mts solve|write|hydrate|perturb <file.json>');
}
/** `write` is `solve` without the digest: what the dev server runs to make a park file. */
const solving = mode === 'solve' || mode === 'write';
/** The committed park, whose places a solve keeps (`LGP_KEEP_PLACES`). */
const kept = solving && process.env['LGP_KEEP_PLACES'] === '1' ? (JSON.parse(readFileSync(new URL(`../parks/${process.env['LGP_SEED']}.json`, import.meta.url), 'utf8')) as ParkFile) : null;

if (!solving) {
  const file = JSON.parse(readFileSync(path, 'utf8')) as ParkFile;
  if (mode === 'perturb') {
    const points = file.features.cruiser.profile.points as Json[];
    for (let i = 1; i < points.length; i += 3) points[i] = (points[i] as number) + 0.5;
    // And one placed thing moved on the ground, which a raised track is not:
    // the placement digest reads claims, and a claim has no height.
    const tree = (file.features.world as unknown as { trees: Json[][] }).trees[0];
    if (!tree || typeof tree[0] !== 'number') throw new Error('park-file-probe: the file has no first tree to move — the placement control has nothing to perturb');
    tree[0] = tree[0] + 1;
  }
  // The file's restart, exactly as `boot/prebuiltPark.ts` applies it: before
  // any park module loads, since the restart is read once at module load.
  if (process.env['LGP_PARK_RESTART'] !== undefined) {
    throw new Error('park-file-probe: LGP_PARK_RESTART is set, which would override the restart the file names');
  }
  (globalThis as { __LGP_PARK_RESTART__?: number }).__LGP_PARK_RESTART__ = file.restart;
  // Before anything imports the plan: the driver reads the letterbox once, when it starts.
  offerParkFile(file);
}

// A solve measures the bush scatter's legal ground as it finishes, so the
// file can carry it (`measures.bushGround`) to a hydrated park's acceptance.
if (solving) {
  const { bushScatterLedger } = await import('../procgen/world/sceneryBuilders.ts');
  bushScatterLedger.measureGround = true;
  if (kept) await (await import('./lib/replayedPlan.mts')).replayUpToThePaths(Number(process.env['LGP_SEED']));
}

// Dynamic, so the offer above lands first whatever the import graph does.
// `parkFile.ts` first: it is the order this probe has always loaded the park
// in, and the park's modules still hold module-scope reads inside import
// cycles (`check:cycle-tdz`) that a different first module can trip over.
await import('../src/world/prebuilt/parkFile.ts');
const plan = await import('../src/world/parkPlan.ts');
const solver = await import('../procgen/world/planSolver.ts');
const { PARK_RESTART, PARK_SEED, PARK_SEED_ASKED } = await import('../src/world/parkManifest.ts');
const { overriddenRestart } = await import('../src/world/parkRestart.ts');
const { buildHeadlessPark } = await import('./park-harness.mts');
const { digestScene } = await import('./lib/parkDigest.mts');
const { digestBuiltPark } = await import('./lib/parkLayoutDigest.mts');

// Drive the plan the way the game does — through the park's own forcing
// path — so a hydrate run takes the client's route and a solve run the
// installed solver's (`scripts/ts-extension-resolver-register.mjs`).
const planWall = performance.now();
const planCpu = cpuMs();
plan.solveParkPlanNow();
const planCpuMs = cpuMs() - planCpu;
const planWallMs = performance.now() - planWall;

// Null when no driver was ever constructed — the hydrated path, which is the
// only path the client has. Present means the plan was searched.
const stats = solver.parkSolveStats();
if (solving && !stats) throw new Error('park-file-probe: the plan solved but published no stats');

const park = buildHeadlessPark();
const digest = mode === 'write' ? { park: '', meshes: 0, byName: new Map<string, string>() } : digestScene(park.scene);
// Straight after the build, before anything else can commit a claim.
const placement = await digestBuiltPark(park.world);

// Written after the park is built: the world phase's decisions only exist once
// a `World` has searched them.
let bytes = 0;
if (solving) {
  const { worldPhaseDecisions } = await import('../procgen/world/worldPhaseSolver.ts');
  const world = worldPhaseDecisions();
  if (!world) throw new Error('park-file-probe: the World was built but the world phase recorded no decisions');
  // Ask for every built decision the game can ask for, so a lazily decided
  // one (the ferris wheel's exit is only read when somebody rides it) is in
  // the file rather than missed mid-play.
  const { FERRIS_WHEEL_EXIT } = await import('../src/minigames/ferrisWheel/exit.ts');
  const { RAIL_RACE_PLAN } = await import('../src/world/railRace/plan.ts');
  const { PARK_BOUNDARY } = await import('../src/world/boundary.ts');
  void FERRIS_WHEEL_EXIT.x;
  void RAIL_RACE_PLAN.exitX;
  void PARK_BOUNDARY.area;
  const { builtDecisions } = await import('../procgen/world/builtDecisions.ts');
  const built = builtDecisions();
  if (built.missing.length > 0) {
    throw new Error(`park-file-probe: the park was built but these decisions were never made: ${built.missing.join(', ')}`);
  }
  const file = solver.parkPlanFile(world, built.values);
  // Its layout was not searched for here: how it was found is what the park it is kept from says.
  const text = JSON.stringify(kept ? { ...file, measures: { ...file.measures, layoutTrace: kept.measures.layoutTrace } } : file);
  writeFileSync(path, text);
  bytes = Buffer.byteLength(text);
}

const piecesByHydratedFeature: Record<string, number> = {};
for (const feature of PARK_FILE_FEATURES) piecesByHydratedFeature[feature] = stats?.piecesByFeature[feature] ?? 0;

console.log(
  JSON.stringify({
    mode,
    seed: PARK_SEED_ASKED,
    restart: PARK_RESTART,
    /** Where the restart came from: the file (as the browser does) or the record. */
    restartFrom: overriddenRestart() === null ? 'record' : 'file',
    generationSeed: PARK_SEED,
    park: digest.park,
    layout: placement.layout,
    layoutClaims: placement.claims,
    meshes: digest.meshes,
    byName: Object.fromEntries(digest.byName),
    hydrated: plan.parkPlanHydrated(),
    driverRan: stats !== null,
    worldSolverRan: (await import('../procgen/world/worldPhaseSolver.ts')).worldSolveTrace().length > 0,
    // Which of the World's own searches (bridges, pylons, legs, rail race,
    // ferris exit, boundary) ran — none may, on the hydrated path.
    builtSearched: Object.keys((await import('../procgen/world/builtLog.ts')).builtDecisions().values),
    piecesByHydratedFeature,
    cpuMsByFeature: Object.fromEntries(Object.entries(stats?.cpuMsByFeature ?? {}).map(([k, v]) => [k, Math.round(v)])),
    planCpuMs: Math.round(planCpuMs),
    planWallMs: Math.round(planWallMs),
    worldBuildMs: Math.round(park.buildMs),
    bytes,
  }),
);
