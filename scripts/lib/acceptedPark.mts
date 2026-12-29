/**
 * **The root of the ladder: start the whole park again until it passes.**
 *
 * Jim, 24 Sep 2026: *"there should be no 'fail some placement checks'
 * GUARANTEED STRUCTURALLY because ALL FEATURES SHOULD BE BACKTRACKABLE — this
 * means that even in the case of total failure, backtracking to zero will
 * work, effectively starting again."*
 *
 * The driver (`src/boot/parkSolve.ts`) backtracks within a park — retry,
 * accommodate, unwind, decision zero — against everything a builder can see
 * while it builds. What no builder can see is a property of the finished park:
 * a duck bar that slows nobody, a camera running backwards round a hairpin, a
 * welcome sign that seals a gap. Those are measured on the built `World` by the
 * acceptance measures — every procgen invariant and every `check:park` key,
 * the same functions the suite and the check assert (`scripts/park-attempt.mts`
 * asks them). This loop is the terminal rule over all of them:
 *
 * > try restart 0 (the seed's own park); while any measure complains, or the
 * > build throws, start again from zero with restart `r + 1` — a fresh
 * > generation seed (`src/world/parkRestart.ts`), so a wholly independent
 * > park under the same identity.
 *
 * **So a park this returns satisfies every measure by construction**: it is
 * the first attempt that did. What forced each restart is recorded, in order,
 * and travels with the park (the prebuilt park file's metadata), so a restart
 * is never silent.
 *
 * ## Termination
 *
 * Each restart is an independent draw from the space of parks the generator
 * makes, so if a fraction `p` of parks pass every measure, the attempts a
 * seed needs are geometric with mean `1/p` — finite for any seed whenever
 * `p > 0`, and `p` is measured, not assumed (`scripts/accept-parks.mts` sweeps
 * seeds and reports attempts per seed). {@link MAX_RESTARTS} is a bug-catcher
 * in the spirit of the driver's `MAX_UNWINDS`: far above anything a healthy
 * generator needs, and hitting it throws with the whole restart log — a
 * measure that nothing can pass is a generator (or instrument) bug.
 *
 * ## Determinism
 *
 * Attempts are tried in order, each in a fresh process whose only inputs are
 * the seed, the restart and the source — so the same seed at the same commit
 * accepts the same restart, every run, on every machine that builds the same
 * park.
 */
import { REPORTED_ONLY } from './attemptStages.mts';
import { execFile, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';

import type { AttemptVerdict } from '../park-attempt.mts';
import { PREBUILT_PARKS_OUT, SUPPORTED_PARK_SEEDS } from '../../src/world/prebuilt/parkFileName.ts';
import { parkSourceHash } from './park-source-hash.mjs';
import { builtRestartOf } from './builtParks.mts';

const run = promisify(execFile);

/** Restarts per park before the loop gives up — a bug-catcher, not a budget. */
export const MAX_RESTARTS = 200;

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** One restart of the log: what that attempt measured, and why it was not accepted. */
/**
 * **Why a solve gave up**, as lines to print under a restart's verdict: the
 * give-up's own first line for each `build` failure (which names the pieces each
 * feature spent and the refusals given most often — `ParkSolve`'s give-up line),
 * so a log never says only "rejected by build". One owner for `build:parks` and
 * `accept:parks`, which both print it.
 */
export function giveUpReasons(record: Pick<RestartRecord, 'forcedBy'>, indent: string): string {
  return record.forcedBy
    .filter((f) => f.measure === 'build')
    .map((f) => `\n${indent}build: ${f.first.slice(0, 800)}`)
    .join('');
}

export interface RestartRecord {
  readonly restart: number;
  readonly accepted: boolean;
  readonly built: boolean;
  /** Each failing measure with its first complaint — what forced the next restart. */
  readonly forcedBy: readonly { readonly measure: string; readonly count: number; readonly first: string }[];
  readonly measuresAsked: number;
  readonly wallMs: number;
  readonly cpuMs: number;
  /** The driver's backtracking inside this attempt, per phase (see `AttemptVerdict.backtracking`). */
  readonly backtracking: AttemptVerdict['backtracking'];
  /**
   * What this attempt never asked because a cheaper stage had already rejected
   * it (`lib/attemptStages.mts`) — said, so the log never reads as though a
   * measure passed that did not run. Null when every measure was asked.
   */
  readonly notAsked: AttemptVerdict['notAsked'];
}

export interface AcceptedPark {
  readonly seed: number;
  /** The restart that passed — `PARK_RESTART` for the park that ships. */
  readonly restart: number;
  /** Every attempt, in order; the last is the accepted one. */
  readonly attempts: readonly RestartRecord[];
  readonly wallMs: number;
}

/**
 * Run one attempt in a fresh process. The default attempt runner. With
 * `parkFile`, the attempt is the park hydrated from that file
 * (`LGP_PARK_FILE`, `park-attempt.mts`) — what `build:parks` asks of every
 * file it ships; the file must be `seed` at `restart`.
 *
 * `solveBacked: false` says the file is a **checked-in park being validated**,
 * with no solve of this source behind it, and that none may be started to
 * judge it (`LGP_PARK_FILE_UNSOLVED`): the attempt asks every measure a file
 * can be asked and names the ones only a solve can (`askedOfASolveOnly`).
 * The measures themselves are the same list, from the same owner.
 */
export async function attemptInFreshProcess(
  seed: number,
  restart: number,
  parkFile?: string,
  signal?: AbortSignal,
  options: { readonly solveBacked?: boolean } = {},
): Promise<AttemptVerdict> {
  const { LGP_PARK_FILE: _inherited, LGP_PARK_FILE_UNSOLVED: _inheritedToo, ...rest } = process.env;
  const env = {
    ...rest,
    LGP_SEED: String(seed),
    LGP_PARK_RESTART: String(restart),
    ...(parkFile ? { LGP_PARK_FILE: parkFile } : {}),
    ...(parkFile && options.solveBacked === false ? { LGP_PARK_FILE_UNSOLVED: '1' } : {}),
  };
  let out = '';
  let err = '';
  let code = 0;
  try {
    const result = await run(
      process.execPath,
      ['--no-warnings', '--import', './scripts/ts-extension-resolver-register.mjs', 'scripts/park-attempt.mts'],
      { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...(signal ? { signal } : {}) },
    );
    out = result.stdout;
    err = result.stderr;
  } catch (error) {
    const failed = error as { stdout?: string; stderr?: string; code?: number };
    out = failed.stdout ?? '';
    err = failed.stderr ?? '';
    code = failed.code ?? 1;
  }
  for (const said of err.split('\n')) if (said.startsWith(REPORTED_ONLY)) process.stderr.write(`${said}\n`);
  const line = out.split('\n').find((l) => l.startsWith('park-attempt: '));
  if (!line) {
    // The attempt script itself broke (not the park: a park that fails is a
    // verdict). That is a bug in the loop, never a reason to restart — a
    // restart could not fix it, and looping on it would hide it.
    const tail = `${out}\n${err}`.trim().split('\n').slice(-12).join('\n');
    throw new Error(`accepted park: attempt ${restart} of seed ${seed} gave no verdict (exit ${code}):\n${tail}`);
  }
  return JSON.parse(line.slice('park-attempt: '.length)) as AttemptVerdict;
}

/**
 * Start seed `seed`'s park again from zero until an attempt passes every
 * acceptance measure. `onAttempt` hears each attempt as it lands, in restart
 * order (for a live log).
 *
 * **`lanes` runs restarts speculatively in parallel, with the same answer.**
 * Restarts `r, r + 1, …, r + lanes - 1` are attempted at once, but their
 * verdicts are consumed strictly in restart order, exactly as the sequential
 * loop would see them: the first accepted restart in order is the answer, the
 * first broken one in order throws, and the log holds restarts `0..answer` and
 * nothing past it. Attempts already running past the answer are aborted
 * (`signal`) and their results discarded unseen, so they can neither change
 * the answer nor fail the loop. `lanes: 1` is the plain sequential loop.
 */
export async function acceptPark(
  seed: number,
  options: {
    readonly onAttempt?: (record: RestartRecord) => void;
    readonly attempt?: (seed: number, restart: number, signal?: AbortSignal) => Promise<AttemptVerdict>;
    readonly maxRestarts?: number;
    readonly lanes?: number;
  } = {},
): Promise<AcceptedPark> {
  const cap = options.maxRestarts ?? MAX_RESTARTS;
  const found = await acceptParkInRange(seed, 0, cap, options);
  if (found.accepted) return found.accepted;
  const log = found.attempts
    .map(
      (a) =>
        `  restart ${a.restart}: ${a.forcedBy.map((f) => `${f.measure} (${f.count})`).join('; ')}` +
        (a.notAsked ? ` — not asked: rejected at stage ${a.notAsked.rejectedAtStage}` : ''),
    )
    .join('\n');
  throw new Error(
    `accepted park: seed ${seed} passed no attempt in ${cap} restarts — a measure nothing passes is a generator or ` +
      `instrument bug. Restarts:\n${log}`,
  );
}

/**
 * **{@link acceptPark} over restarts `[from, to)` only — one block of a seed's
 * restarts**, so several machines can search one seed at once (`build:parks`'s
 * `LGP_RESTART_BLOCK`, `parks.yml`'s seed × block matrix). It returns the
 * lowest accepted restart in the block, or `accepted: null` with every
 * attempt's record when none passed; it never throws for running out. The
 * whole-seed answer is the lowest block's accepted restart with every block
 * below it `null` (`merge-parks.mts`) — the same restart the sequential loop
 * finds, because each block is itself consumed strictly in restart order.
 */
export async function acceptParkInRange(
  seed: number,
  from: number,
  to: number,
  options: {
    readonly onAttempt?: (record: RestartRecord) => void;
    readonly attempt?: (seed: number, restart: number, signal?: AbortSignal) => Promise<AttemptVerdict>;
    readonly lanes?: number;
  } = {},
): Promise<{ readonly accepted: AcceptedPark | null; readonly attempts: readonly RestartRecord[] }> {
  const began = performance.now();
  const attempt =
    options.attempt ?? ((s: number, r: number, signal?: AbortSignal) => attemptInFreshProcess(s, r, undefined, signal));
  const cap = to;
  const lanes = Math.max(1, options.lanes ?? 1);
  const attempts: RestartRecord[] = [];
  const abort = new AbortController();
  type Settled = { readonly ok: true; readonly verdict: AttemptVerdict } | { readonly ok: false; readonly error: unknown };
  const pending = new Map<number, Promise<Settled>>();
  let launched = from;
  const launch = (): void => {
    while (launched < cap && launched < from + attempts.length + lanes) {
      const restart = launched;
      launched += 1;
      pending.set(
        restart,
        attempt(seed, restart, abort.signal).then(
          (verdict): Settled => ({ ok: true, verdict }),
          (error: unknown): Settled => ({ ok: false, error }),
        ),
      );
    }
  };
  const stop = async (): Promise<void> => {
    abort.abort();
    await Promise.all(pending.values());
  };
  try {
    for (let restart = from; restart < cap; restart += 1) {
      launch();
      const settled = await (pending.get(restart) as Promise<Settled>);
      pending.delete(restart);
      if (!settled.ok) throw settled.error;
      const verdict = settled.verdict;
      if (verdict.seed !== seed || verdict.restart !== restart) {
        throw new Error(
          `accepted park: asked for seed ${seed} restart ${restart}, the attempt built seed ${verdict.seed} restart ${verdict.restart}`,
        );
      }
      if (verdict.broken !== null) {
        throw new Error(
          `accepted park: seed ${seed} restart ${restart}: broken (${verdict.broken}) — a measure that threw, or a ` +
            'build that threw a programming error (scripts/lib/attemptError.mts): a bug in an instrument or a ' +
            'generator, which no restart can fix, so the loop stops here rather than search around it',
        );
      }
      const record: RestartRecord = {
        restart,
        accepted: verdict.accepted,
        built: verdict.built,
        forcedBy: verdict.failures.map((f) => ({ measure: f.measure, count: f.count, first: f.first[0] ?? '' })),
        measuresAsked: verdict.measuresAsked,
        wallMs: verdict.wallMs,
        cpuMs: verdict.cpuMs.build + verdict.cpuMs.invariants + verdict.cpuMs.checks + verdict.cpuMs.findings,
        backtracking: verdict.backtracking,
        notAsked: verdict.notAsked ?? null,
      };
      attempts.push(record);
      options.onAttempt?.(record);
      if (verdict.accepted) {
        return { accepted: { seed, restart, attempts, wallMs: Math.round(performance.now() - began) }, attempts };
      }
    }
  } finally {
    await stop();
  }
  return { accepted: null, attempts };
}

/**
 * **Everything an acceptance verdict depends on**, hashed: the files
 * `scripts/lib/park-source-hash.mjs` hashes — the game (`src/`), the generator
 * (`procgen/`), the measures (`test/procgen/`, `scripts/` — the harness, the
 * attempt, `parkFindings`) and the toolchain — plus every `LGP_*` switch that
 * changes a build. A verdict is a fact about exactly this; change any of it
 * and the verdict must be taken again. The files are the prebuilt parks'
 * `sourceHash` too, one owner for both: a park file and the verdict that
 * accepted its restart are about the same source.
 */
export function acceptanceSourceHash(): string {
  const hash = createHash('sha256');
  hash.update(parkSourceHash(REPO));
  hash.update('\0');
  // Every other `LGP_*` switch changes what a park build does
  // (`LGP_LAYOUT_RUNG=off`, `LGP_WARP`, …), so a verdict taken under one is
  // not a verdict about the park without it.
  for (const [key, value] of Object.entries(process.env).sort(([a], [b]) => a.localeCompare(b))) {
    // Not these: which park (seed, restart), how many lanes, and which CI
    // shard is asking are not inputs to what a park build does, and counting
    // the shard would give every CI job a different hash for the same park.
    if (
      !key.startsWith('LGP_') ||
      key === 'LGP_SEED' ||
      key === 'LGP_PARK_RESTART' ||
      key === 'LGP_LANES' ||
      key === 'LGP_PROCGEN_SHARD'
    ) {
      continue;
    }
    hash.update(`${key}=${value ?? ''}\0`);
  }
  return hash.digest('hex').slice(0, 20);
}

const CACHE_DIR = join(REPO, '.cache', 'lgp-accepted');

/**
 * The accepted park for `seed` at this source, from the cache if a previous
 * run already took the verdict, otherwise by running the loop and caching it.
 * A cached verdict is only ever reused for byte-identical inputs
 * ({@link acceptanceSourceHash}), so it is the same answer the loop would give.
 */
export async function acceptParkCached(
  seed: number,
  options: Parameters<typeof acceptPark>[1] = {},
): Promise<AcceptedPark & { readonly cached: boolean; readonly sourceHash: string }> {
  const sourceHash = acceptanceSourceHash();
  const file = verdictFile(seed, sourceHash);
  if (existsSync(file)) {
    return { ...(JSON.parse(readFileSync(file, 'utf8')) as AcceptedPark), cached: true, sourceHash };
  }
  const accepted = await acceptPark(seed, options);
  mkdirSync(dirname(file), { recursive: true });
  // Written whole and renamed into place: several processes may be asking for
  // the same seed at once, and none may ever read half a verdict.
  const partial = `${file}.${process.pid}.partial`;
  writeFileSync(partial, `${JSON.stringify(accepted)}\n`);
  renameSync(partial, file);
  return { ...accepted, cached: false, sourceHash };
}

/** Where the verdict for `seed` at `sourceHash` is kept. */
function verdictFile(seed: number, sourceHash: string): string {
  return join(CACHE_DIR, sourceHash, `${seed}.json`);
}

/**
 * **Which restart is `seed`'s park, answered synchronously** — for
 * `parkManifest.ts`, which needs it at import, in Node.
 * `scripts/ts-extension-resolver-register.mjs` installs this as the resolver
 * `src/world/parkRestart.ts` asks (and `test/setupDeterministicMath.ts` does
 * the same for vitest).
 *
 * **The answer is the checked-in park's** — `parks/manifest.json`, the restart
 * its file was solved at (`builtParks.mts`). It is never searched for here: a
 * game seed with no checked-in park **throws**, saying how to get one
 * ({@link noCheckedInPark}). Before 13 November 2026 a miss ran the whole
 * acceptance loop on the spot, silently, in whatever process had asked — which
 * is how opening the game after a render-only edit became a 12-30 minute solve.
 *
 * A seed outside the game's own has no checked-in park to read, so tooling
 * that explores one still gets the loop's verdict at this source
 * ({@link acceptanceSourceHash}), cached under `.cache/lgp-accepted/`.
 */
/**
 * The switches the generator reads (`src/`) that change **what park it builds**.
 * Under any of these the park is a deliberately altered one — a mutation, a
 * forced refusal, a disabled screen — and "the accepted restart" means
 * nothing: there is no acceptance verdict about an altered generator, and
 * running the loop under one searches restarts of a park nobody ships.
 * Diagnostics (`LGP_DEBUG_*`, `LGP_TRACE_LIVE`) only print, so they are not here.
 *
 * Found by `check:layout-rung`: its machinery child sets
 * `LGP_LAYOUT_REFUSE=hotel:40` and no restart, so the resolver ran the whole
 * acceptance loop under the forced refusal and the child printed 11 solved
 * layouts across 12 restarts where the check expects one.
 */
export const PARK_CHANGING_SWITCHES: readonly string[] = [
  'LGP_LAYOUT_RUNG',
  'LGP_LAYOUT_REFUSE',
  'LGP_WARP',
  'LGP_SPUR_STRETCH',
  'LGP_SPUR_STRETCH_ID',
  'LGP_PLAN_NO_FORCE',
  'LGP_DISABLE_LEGIBILITY_SCREEN',
  'LGP_CONNECTOR_CAP',
  'LGP_ALLOW_UNPROVEN_BRIDGES',
  'LGP_DISABLE_INTERCONNECTS',
  // The desire paving left out (`procgen/world/desirePaths.ts`): its red run.
  'LGP_NO_DESIRE_PATHS',
];

/**
 * What to say when a game seed has no checked-in park: nothing solves one
 * unasked, so the error is the instruction.
 */
export function noCheckedInPark(seed: number): string {
  return (
    `accepted park: seed ${seed} has no checked-in park (${PREBUILT_PARKS_OUT}/manifest.json has no line for it). The solved parks are ` +
    `tracked in git and nothing solves one unasked: restore them (\`git checkout origin/main -- ${PREBUILT_PARKS_OUT}/\`), or — only if you ` +
    `really are changing park geometry — run \`LGP_SEEDS=${seed} pnpm run build:parks\` and commit the result.`
  );
}

export function acceptedRestartSync(seed: number): number {
  const altered = PARK_CHANGING_SWITCHES.filter((key) => process.env[key] !== undefined && process.env[key] !== '');
  if (altered.length > 0) {
    process.stderr.write(
      `[accepted park] seed ${seed}: ${altered.join(', ')} alters the generator, so there is no accepted restart to ` +
        'look up — building restart 0 (set LGP_PARK_RESTART to pick another)\n',
    );
    return 0;
  }
  // The checked-in park's restart (`builtParks.mts`).
  const built = builtRestartOf(REPO, seed);
  if (built !== null) return built;
  if (SUPPORTED_PARK_SEEDS.includes(seed)) throw new Error(noCheckedInPark(seed));
  const sourceHash = acceptanceSourceHash();
  const file = verdictFile(seed, sourceHash);
  if (!existsSync(file)) {
    process.stderr.write(
      `[accepted park] seed ${seed}: no verdict yet at source ${sourceHash}, so the acceptance loop runs now ` +
        `(scripts/accept-parks.mts ${seed})\n`,
    );
    const run = spawnSync(
      process.execPath,
      ['--no-warnings', '--import', './scripts/ts-extension-resolver-register.mjs', 'scripts/accept-parks.mts', String(seed)],
      { cwd: REPO, stdio: ['ignore', 2, 2] },
    );
    if (!existsSync(file)) {
      throw new Error(
        `accepted park: the acceptance loop for seed ${seed} left no verdict (exit ${run.status ?? run.signal}); its log is above`,
      );
    }
  }
  return (JSON.parse(readFileSync(file, 'utf8')) as AcceptedPark).restart;
}

/**
 * **What the prebuilt park file records about how its park was found** — every
 * restart and what forced it, and the driver's backtracking inside each
 * attempt. Plain data, stable field names: the park file's `acceptance`
 * metadata is exactly this object (`build:parks`), so a restart is visible in
 * the shipped file, never only in a CI log.
 */
export interface AcceptanceMetadata {
  readonly restart: number;
  readonly attempts: number;
  readonly log: readonly {
    readonly restart: number;
    readonly accepted: boolean;
    readonly forcedBy: readonly { readonly measure: string; readonly count: number; readonly first: string }[];
    readonly backtracking: RestartRecord['backtracking'];
    readonly notAsked: RestartRecord['notAsked'];
  }[];
}

/**
 * Nothing about *when* or *under what source*: the park file is checked in,
 * and solving the same park twice must write the same bytes
 * (`checked-in-parks.mjs`'s `checkedInParkText`). The source it was solved
 * under is the manifest's `solvedUnder`; how long each attempt took is in
 * `build:parks`' own output.
 */
export function acceptanceMetadata(accepted: AcceptedPark): AcceptanceMetadata {
  return {
    restart: accepted.restart,
    attempts: accepted.attempts.length,
    log: accepted.attempts.map((a) => ({
      restart: a.restart,
      accepted: a.accepted,
      forcedBy: a.forcedBy,
      backtracking: a.backtracking,
      notAsked: a.notAsked,
    })),
  };
}

/**
 * **Which restart of `seed` is its park**: the checked-in park's
 * (`parks/manifest.json`). What `check:park` and `test:procgen` measure. A
 * game seed with none throws ({@link noCheckedInPark}) rather than search for
 * one; only a seed outside the game's own falls back to the acceptance
 * loop's verdict at this source.
 */
export async function acceptedRestartOf(
  seed: number,
): Promise<{ readonly restart: number; readonly how: string; readonly log: readonly string[] }> {
  const hydrated = hydratedRestartOf(seed);
  if (hydrated !== null) {
    return {
      restart: hydrated.restart,
      how: `LGP_PARK_FILE ${hydrated.path} is seed ${seed} restart ${hydrated.restart}: that file's park, hydrated whatever the source — no acceptance verdict taken`,
      log: [],
    };
  }
  const built = builtRestartOf(REPO, seed);
  if (built !== null) {
    return { restart: built, how: `the checked-in park's restart (${PREBUILT_PARKS_OUT}/manifest.json)`, log: [] };
  }
  if (SUPPORTED_PARK_SEEDS.includes(seed)) throw new Error(noCheckedInPark(seed));
  const accepted = await acceptParkCached(seed);
  return {
    restart: accepted.restart,
    how: accepted.cached
      ? `the acceptance loop's verdict at source ${accepted.sourceHash}, cached`
      : `the acceptance loop, run now at source ${accepted.sourceHash}`,
    log: describeRestarts(accepted),
  };
}

/**
 * **The park this process was told to build (`LGP_PARK_FILE`), when it is seed
 * `seed`'s** — its path and restart, or null.
 *
 * Under `LGP_PARK_FILE` the `--import` hook (`ts-extension-resolver-register.mjs`)
 * has already pinned the file's restart (`__LGP_PARK_RESTART__`) and offered the
 * file, so the park this process builds *is* that file's, whatever the source
 * hash. Asking the acceptance loop instead ran a whole solve — with
 * `LGP_PARK_FILE` stripped from its children — to name a restart the process
 * was going to ignore: `check:park` sat silent for its full 600 s step timeout
 * with no `.parks/` manifest at this source (13 Nov 2026). The pin is the hook's
 * proof it hydrated: a search script or a park-changing switch makes it skip
 * the file, leaves the pin unset, and the loop is asked as before.
 */
function hydratedRestartOf(seed: number): { readonly path: string; readonly restart: number } | null {
  const path = process.env['LGP_PARK_FILE'];
  const pinned = (globalThis as { __LGP_PARK_RESTART__?: unknown }).__LGP_PARK_RESTART__;
  if (!path || typeof pinned !== 'number') return null;
  const file = JSON.parse(readFileSync(path, 'utf8')) as { readonly seed?: unknown; readonly restart?: unknown };
  return file.seed === seed && file.restart === pinned ? { path, restart: pinned } : null;
}

/** One line per restart, for a log or the park file's metadata. */
export function describeRestarts(accepted: AcceptedPark): string[] {
  return accepted.attempts.map((a) =>
    a.accepted
      ? `restart ${a.restart}: accepted (${a.measuresAsked} measures, ${(a.wallMs / 1000).toFixed(1)} s)`
      : `restart ${a.restart}: rejected by ${a.forcedBy.map((f) => `${f.measure} x${f.count} — ${f.first}`).join(' | ')}` +
        (a.notAsked ? ` (not asked: rejected at stage ${a.notAsked.rejectedAtStage}, ${a.notAsked.measures.length} measure(s))` : ''),
  );
}
