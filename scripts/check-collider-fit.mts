/**
 * **No kind of solid, and no walk surface, may come to sit further from what
 * is drawn than it already does** — issue #832's instrument as a gate.
 *
 * ```
 * pnpm run check:collider-fit                         # every shipped park
 * pnpm run check:collider-fit -- --verbose            # and every key's reading
 * pnpm run check:collider-fit -- --print-baseline > scripts/collider-fit-baseline.mts
 * LGP_RATCHET=off pnpm run check:collider-fit         # report, do not fail
 * MUTATE=shift pnpm run check:collider-fit            # the control: every collider 0.10 m east
 * MUTATE=shift-one pnpm run check:collider-fit        # one crate on seed 5, 0.15 m east: one solid is seen
 * MUTATE=shift-pole pnpm run check:collider-fit       # one pole leaning with the planet on seed 7, 0.3 m east
 * MUTATE=shift-pylon pnpm run check:collider-fit      # one Sky Cruiser pylon on seed 3, 0.15 m east
 * MUTATE=lift-pylon pnpm run check:collider-fit       # one Sky Cruiser pylon's top on seed 3, 0.2 m high
 * MUTATE=lean pnpm run check:collider-fit             # every collider's sides read 10° off how they stand
 * ```
 *
 * Jim, 4 Dec 2026: *"All collision meshes should match the render meshes,
 * rotation included, to a good approximation."* `measure-collider-fit.mts` is
 * the measurement — every solid and walk surface held against the drawn scene
 * by rays — and `lib/colliderFit.mts` the reading of it; this is only the
 * gate. Five measures, each per kind (or per walk surface), worst over all
 * sixteen parks, each against the engine's own tolerance rather than one
 * chosen here:
 *
 * - `surface`: a walk surface's height off the drawn top under her —
 *   `STEP_DOWN_ASKED`, the drop she is still stood on;
 * - `top`: a solid's top off its drawn top — the same;
 * - `side`: a solid's side drifting off its collider between her ankle and a
 *   jump's apex — `FOOT_HALF_WIDTH`, the width of what she stands on;
 * - `place`: the drawn section's median displacement from the footprint at
 *   her ankle — the same: a whole kind registered off its drawing;
 * - `placeOne`: the same displacement of the kind's worst single solid, so
 *   one misplaced collider among hundreds is seen (a median is not moved by
 *   it, and `side` measures lean, which a slide does not change).
 *
 * A kind whose worst solid is already over tolerance is held at that worst:
 * a second solid of it, off by less, is not caught until the kind is moved
 * onto its drawing and its entry goes. The coverage line says so.
 *
 * ## A ratchet, not a cleanup
 *
 * Phase 1 found dozens of kinds over those tolerances, and #832 moves them
 * onto their drawings one kind at a time (`Physics.solid`, which builds a solid
 * from the drawn mesh itself). So
 * `collider-fit-baseline.mts` records each over-tolerance key's worst as it
 * stands, and this fails on a key that is **new over its tolerance, or worse
 * than its baseline** by more than `RATCHET_SLACK`. A key that has got better
 * by more than the slack **fails too**, as `BASELINE LOOSE`, until the
 * baseline is re-taken (`--print-baseline`) in the commit that made it better
 * — that is how a kind turning green stays green: an entry left at its old
 * worst would let any one solid of the kind drift back up to it unseen.
 *
 * **Do not add or raise an entry to make this pass.** An entry says "this was
 * already wrong when the gate was written". Register the thing from its
 * drawing instead.
 *
 * ## What it does not measure — said on every run
 *
 * A top she cannot stand on (not level, or narrower than her foot — an edge
 * she leans on) is not measured as a top; a top with no drawn top near its
 * middle is not measured (the instrument cannot pair it); a solid that begins above her feet (a canopy) has no side
 * probed; a moving body is measured where the build left it. The coverage
 * line on stderr gives the counts.
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { SUPPORTED_PARK_SEEDS } from '../src/world/parkSeedPool.ts';
import { COLLIDER_FIT_BASELINE } from './collider-fit-baseline.mts';
import { MEASURES, NOT_MEASURED_BY_FIT, RATCHET_SLACK, fitWorsts, kindOf, type FitDocument, type Measure } from './lib/colliderFit.mts';

const verbose = process.argv.includes('--verbose');
const printBaseline = process.argv.includes('--print-baseline');
const ratchetEnforced = process.env['LGP_RATCHET'] !== 'off';
const mutate = process.env['MUTATE'] ?? '';

// ------------------------------------------------------------------ the parks

/** Every park the game ships, each at its recorded restart (`LGP_SEED=s` alone does that) — the pool's one owner, never a list here. */
const seeds = [...new Set(SUPPORTED_PARK_SEEDS)].sort((a, b) => a - b);
const started = performance.now();
const scratch = mkdtempSync(join(tmpdir(), 'collider-fit-'));
const docs: FitDocument[] = [];

/**
 * A park per child process, several at once: `parkManifest.ts` reads
 * `LGP_SEED` once, at import, so a park is only that park in a fresh process.
 * Each child writes its document to a file rather than a pipe (`check:coplanar`
 * once lost a 150 KB stdout to an early exit). Never fewer than two lanes,
 * and at most four: a child holds its park's 2.3 M triangles, ~0.5 GB.
 */
const lanes = Math.max(2, Math.min(4, cpus().length));
const queue = [...seeds].reverse();
const run = promisify(execFile);
try {
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      for (let seed = queue.pop(); seed !== undefined; seed = queue.pop()) {
        const out = join(scratch, `seed-${seed}.json`);
        const { stderr } = await run(process.execPath, ['--no-warnings', '--import', './scripts/ts-extension-resolver-register.mjs', 'scripts/measure-collider-fit.mts'], {
          env: { ...process.env, LGP_SEED: String(seed), OUT: out },
          encoding: 'utf8',
          maxBuffer: 64 * 1024 * 1024,
        });
        const line = stderr.split('\n').find((l) => l.startsWith(`seed ${seed}`));
        if (line) process.stderr.write(`  ${line}\n`);
        const doc = JSON.parse(readFileSync(out, 'utf8')) as FitDocument;
        if (doc.seed !== seed) throw new Error(`check:collider-fit: asked for seed ${seed}, measured seed ${doc.seed}`);
        docs.push(doc);
      }
    }),
  );
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
docs.sort((a, b) => a.seed - b.seed);
const measureOf = (key: string): Measure => key.split('|')[0] as Measure;
/**
 * **The kinds of things warped onto the planet are left out** (Jim, 15 Dec
 * 2026). This check measures in flat slices — world-horizontal probes, tops
 * fitted as planes — which cannot read a bent mesh, and their colliders are
 * built from the warped drawing itself (`Physics`'s `SolidInfo.warped`). Only
 * those kinds, named on every run; their baseline entries are left alone.
 */
const warpedKinds = new Set(docs.flatMap((doc) => doc.solids.filter((solid) => solid.warped).map(kindOf)));
const leftOut = (key: string): boolean => measureOf(key) !== 'surface' && warpedKinds.has(key.slice(key.indexOf('|') + 1));
const worsts = new Map([...fitWorsts(docs)].filter(([key]) => !leftOut(key)));
process.stderr.write(
  `check:collider-fit: NOT measured — ${warpedKinds.size} kind(s) warped onto the planet, which flat slices cannot read: ${[...warpedKinds].sort().join(', ') || 'none'}\n`,
);
const over = [...worsts].filter(([key, worst]) => worst.value > MEASURES[measureOf(key)].threshold).sort((a, b) => a[0].localeCompare(b[0]));
/**
 * What the baseline records: every key over its tolerance, **and every key
 * within `RATCHET_SLACK` under it** — so a reading a hair under the line on
 * one machine and a hair over it on another is a key the baseline already
 * knows, not a new mismatch that only CI can see.
 */
const recorded = [...worsts].filter(([key, worst]) => worst.value > MEASURES[measureOf(key)].threshold - RATCHET_SLACK).sort((a, b) => a[0].localeCompare(b[0]));

// ----------------------------------------------------------- baseline printing

if (printBaseline) {
  if (mutate) throw new Error('check:collider-fit: refusing to print a baseline from a MUTATEd run');
  const lines = recorded.map(([key, worst]) => `  ${JSON.stringify(key)}: ${(Math.ceil(worst.value * 100) / 100).toFixed(2)}, // ${worst.where}`);
  process.stdout.write(`/**
 * **Every kind and walk surface already further from what is drawn than the
 * engine's tolerance when #832's gate was written** — the worst each reads over
 * every shipped park, metres, rounded up to the centimetre — and those within
 * the ratchet's slack under it, so a reading on the line is not new on one
 * machine and old on another.
 *
 * Generated — \`pnpm run check:collider-fit -- --print-baseline\`. Do not
 * hand-edit to make the check pass: an entry here means "this was already
 * wrong"; a key that is not here, over its tolerance, means somebody has just
 * made a new mismatch. Re-take it in the commit that makes a kind better.
 */
export const COLLIDER_FIT_BASELINE: Readonly<Record<string, number>> = {
${lines.join('\n')}
};
`);
  process.exit(0);
}

// --------------------------------------------------------------- the verdict

const regressions: string[] = [];
const loose: string[] = [];
for (const [key, worst] of over) {
  const was = COLLIDER_FIT_BASELINE[key];
  const says = MEASURES[measureOf(key)].says;
  if (was === undefined) regressions.push(`NEW   ${key}: ${says} ${worst.value.toFixed(3)} m, over ${MEASURES[measureOf(key)].threshold} m — ${worst.where}`);
  else if (worst.value > was + RATCHET_SLACK) regressions.push(`WORSE ${key}: ${says} ${worst.value.toFixed(3)} m, baseline ${was.toFixed(2)} m — ${worst.where}`);
}
for (const [key, was] of Object.entries(COLLIDER_FIT_BASELINE)) {
  if (leftOut(key)) continue;
  const now = worsts.get(key);
  const threshold = MEASURES[measureOf(key)].threshold;
  if (!now || now.value <= threshold - RATCHET_SLACK) loose.push(`${key}: now within tolerance (${now ? now.value.toFixed(3) : 'not measured'} m) — delete its entry`);
  else if (now.value < was - RATCHET_SLACK) loose.push(`${key}: now ${now.value.toFixed(3)} m against ${was.toFixed(2)} m — re-take it`);
}

if (verbose) {
  for (const [key, worst] of [...worsts].sort((a, b) => b[1].value - a[1].value)) console.log(`  ${worst.value.toFixed(3).padStart(7)}  ${key}  ${worst.where}`);
}
// A loose entry fails as a new one does: a kind that got better and kept its
// old worst could drift all the way back up to it unseen (#834 review: the
// placeOne entries' median is 0.52 m, their largest 4.66 m).
for (const line of loose) (ratchetEnforced ? console.error : console.log)(`BASELINE LOOSE: ${line} (scripts/collider-fit-baseline.mts)`);

// The coverage line, every run: what was measured, and what was not.
const notHeld = new Map<string, number>(Object.keys(NOT_MEASURED_BY_FIT).map((kind) => [kind, 0]));
{
  let solids = 0;
  let sided = 0;
  let canopies = 0;
  let anchored = 0;
  let unpaired = 0;
  let moving = 0;
  for (const doc of docs) {
    for (const solid of doc.solids) {
      const kind = kindOf(solid);
      if (kind in NOT_MEASURED_BY_FIT) {
        notHeld.set(kind, (notHeld.get(kind) ?? 0) + 1);
        continue;
      }
      solids += 1;
      if (solid.side && solid.side.probes > solid.side.miss) sided += 1;
      else if (solid.banded) canopies += 1;
      if (solid.top?.anchored) anchored += 1;
      else if (solid.top) unpaired += 1;
      if (solid.moving) moving += 1;
    }
  }
  const surfaces = docs.reduce((n, doc) => n + doc.surfaces.length, 0);
  const surfacesAnchored = docs.reduce((n, doc) => n + doc.surfaces.filter((s) => s.top.anchored).length, 0);
  process.stderr.write(
    `check:collider-fit coverage — ${docs.length} parks, ${solids} solids: sides measured on ${sided}; ` +
      `NOT measured: ${canopies} banded solids' sides (canopies — no head-height probe yet), ` +
      `${unpaired} tops with no drawn top near their middle (unpaired), ${moving} moving bodies (measured only where the build left them). ` +
      `Tops measured on ${anchored}; walk surfaces: ${surfaces === 0 ? 'none exist (every floor is a solid, measured with the rest)' : `measured on ${surfacesAnchored} of ${surfaces}`}. ` +
      `Placement is held per kind at its median and at its worst solid: in a kind already in the baseline, a second solid off by less than its worst is not caught.\n`,
  );
}

// What this check does not hold at all (`NOT_MEASURED_BY_FIT`), every run, passing or not.
for (const [kind, instead] of Object.entries(NOT_MEASURED_BY_FIT)) {
  process.stderr.write(`${kind}: ${instead}\n  (${notHeld.get(kind) ?? 0} ${kind} solids over ${docs.length} parks left out of the ratchet and the count above)\n`);
}

const seconds = ((performance.now() - started) / 1000).toFixed(0);
if (loose.length > 0 && ratchetEnforced && regressions.length === 0) {
  console.error(
    `\ncheck:collider-fit — ${loose.length} baseline entr${loose.length === 1 ? 'y is' : 'ies are'} looser than what is measured now (above). ` +
      'Something got better: re-take the baseline in this commit (`pnpm run check:collider-fit -- --print-baseline > scripts/collider-fit-baseline.mts`), so it stays better.',
  );
  process.exit(1);
}
if (regressions.length > 0) {
  const say = ratchetEnforced ? console.error : console.log;
  say(`check:collider-fit — ${regressions.length} kind(s) or surface(s) newly or further off what is drawn${ratchetEnforced ? '' : ' (LGP_RATCHET=off: reported, not enforced)'}${mutate ? ` [MUTATE=${mutate}]` : ''}:`);
  for (const line of regressions) say(`  ${line}`);
  if (ratchetEnforced) {
    console.error('\nMake it from its drawing (`Physics.solid` from the drawn mesh) so it matches what is drawn. Do not silence this by editing scripts/collider-fit-baseline.mts.');
    if (loose.length > 0) console.error(`(And ${loose.length} baseline entr${loose.length === 1 ? 'y is' : 'ies are'} loose, above: re-take once nothing is worse.)`);
    process.exit(1);
  }
}
console.log(
  `check:collider-fit ${regressions.length ? 'NOT ENFORCED' : 'OK'} — ${worsts.size} kinds and surfaces over ${docs.length} parks in ${seconds} s; ` +
    `${over.length} over tolerance, all within their baseline${regressions.length ? ' except the above' : ''}; ${loose.length} baseline entr${loose.length === 1 ? 'y' : 'ies'} loose.`,
);
