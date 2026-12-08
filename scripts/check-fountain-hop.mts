/**
 * **Can a child get into the fountain, can she get out — and is she left alone
 * when she is only walking past?**
 *
 * ```
 * pnpm run sweep:fountain-hop
 * ```
 *
 * Jim, 29 August 2026: *"make the fountain wall hoppable"*. Her body stands on
 * what is drawn: the basin floor 0.16 m up inside a wall and rim whose crest
 * is 1.27 m over the plaza, so in and out are both a jump and walking up to it
 * the wall stops her. The measurement is `src/world/fountainHop.ts`, one owner
 * for this and for CI, which asks it of every supported seed inside
 * `test/procgen` (the `aTapOnTheFountainWadesIn` invariant, on the park each
 * seed file has already built). This script stays for running by hand, over
 * every seed: the ground round the rim is not level, and how high the rim
 * stands over it is down to each park.
 *
 * Proven red by `scripts/physics/fountain-hop-control.mts`: with the basin and
 * rim taken out of the world, walking past gets her "in" on 24 of 24 bearings
 * and the walking-past clause fails (seed 5, 8 Dec 2026).
 *
 * `check:park` owns whether the park *works*; this owns the one spot where
 * getting in is a jump rather than a walk.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import './headless-canvas.mjs';
import { buildHeadlessPark } from './park-harness.mts';
import { measureFountainHop } from '../src/world/fountainHop.ts';
import { PARK_SEED } from '../src/world/parkManifest.ts';
import { CI_SWEEP_SEEDS } from '../src/world/parkSeedPool.ts';

/** Every supported seed, when run by hand without `LGP_SEED`. */
const CI_SEEDS = CI_SWEEP_SEEDS;

// Each seed needs its own module registry (the park is pinned to whichever
// seed built it first), so the sweep is child processes — the same reason
// `sweep-park-seeds.mts` spawns them. `LGP_SEED` in the environment means
// "you are the child, check this one park".
if (!process.env['LGP_SEED']) {
  const self = fileURLToPath(import.meta.url);
  const bad: number[] = [];
  for (const seed of CI_SEEDS) {
    const run = spawnSync(
      process.execPath,
      ['--no-warnings', '--import', './scripts/ts-extension-resolver-register.mjs', self],
      { env: { ...process.env, LGP_SEED: String(seed) }, encoding: 'utf8' },
    );
    const ok = run.status === 0;
    console.log(`--- seed ${seed}: ${ok ? 'passed' : 'FAILED'}`);
    if (!ok) {
      bad.push(seed);
      process.stdout.write(run.stdout ?? '');
      process.stderr.write(run.stderr ?? '');
    }
  }
  if (bad.length > 0) {
    console.error(`\nsweep:fountain-hop: the fountain is broken on seed(s) ${bad.join(', ')}`);
    process.exit(1);
  }
  console.log(`\nsweep:fountain-hop passed on all ${CI_SEEDS.length} seeds`);
  process.exit(0);
}

const park = buildHeadlessPark();
const clauses = measureFountainHop(park.world.fountain, park.world.collision, park.sample);
for (const { ok, what } of clauses) console.log(`${ok ? '  ok ' : 'FAIL '} ${what}`);
const failures = clauses.filter((c) => !c.ok).map((c) => c.what);

if (failures.length > 0) {
  console.error(`\nsweep:fountain-hop: ${failures.length} failure(s) on seed ${PARK_SEED}:\n`);
  for (const line of failures) console.error(`  ${line}`);
  process.exit(1);
}
console.log(`\nsweep:fountain-hop passed on seed ${PARK_SEED}`);
