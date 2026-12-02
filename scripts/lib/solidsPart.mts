/**
 * **One part of `check:solids`, on one seed's park, in a child process of its
 * own** — how the procgen suite asks `--part=train` (clauses 8 and 13: the
 * train and its stations) of every seed.
 *
 * `scripts/check-solids.mts` is the one owner of those clauses; this runs it,
 * never a copy. It runs in a child because the script reads its seed once, at
 * module load (`LGP_SEED`, through `parkManifest.ts`), and builds its park at
 * the top level — so each seed needs a fresh process, exactly as
 * `LGP_SEED=n pnpm run check:solids-park` would by hand.
 *
 * Why the train part runs per seed (#805): `check:solids-park` ran on seed 5
 * alone, and with every station clause green there, seven of the other
 * fifteen checked-in parks were red on `main` — a canopy her hat went
 * through, a bench she could not step up onto, a carriage she could not step
 * off — and nothing that blocks a merge could see it. The census (clause 4)
 * is minutes a seed; clauses 8 and 13 are about a minute, so those are the
 * ones every seed is asked.
 */
import { spawn } from 'node:child_process';

/** The repository root: the script runs from it, as `pnpm run` would. */
const REPO = new URL('../..', import.meta.url).pathname;

/** What a run said. */
export interface SolidsPartRun {
  /** Exit 0, and the script's own `check:solids OK` printed. */
  readonly ok: boolean;
  /** The child's exit status (`null` if a signal ended it). */
  readonly status: number | null;
  /** Its `✓` / `✗` lines, as printed. */
  readonly verdicts: readonly string[];
  /** Everything it printed, stdout and stderr interleaved as they came. */
  readonly output: string;
  readonly ms: number;
}

/** Runs `check-solids.mts --part=<part>` on seed `seed`'s checked-in park. */
export function runSolidsPart(seed: number, part: 'train'): Promise<SolidsPartRun> {
  const started = performance.now();
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ['--no-warnings', '--import', './scripts/ts-extension-resolver-register.mjs', 'scripts/check-solids.mts', `--part=${part}`],
      { cwd: REPO, env: { ...process.env, LGP_SEED: String(seed) }, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString('utf8')));
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString('utf8')));
    child.on('error', reject);
    child.on('close', (status) => {
      const lines = output.split('\n');
      const verdicts = lines.filter((line) => /^\s+[✓✗] /.test(line)).map((line) => line.trim());
      const said = lines.some((line) => line.trim() === 'check:solids OK');
      resolve({ ok: status === 0 && said, status, verdicts, output, ms: performance.now() - started });
    });
  });
}
