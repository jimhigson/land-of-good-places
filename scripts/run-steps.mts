/**
 * **Every step of a chain, whichever of them fail**: runs the `&&` parts of a
 * package.json script one after another to the end, then says which failed,
 * and exits 1 if any did.
 *
 * ```
 * pnpm exec node scripts/run-steps.mts check:shard-20
 * ```
 *
 * CI's shards run this way (`check-watchdog.mts`). Run as the chain it is, a
 * shard stops at its first red, and what is behind that has not been asked: on
 * 30 Dec 2026 `check:collider-fit` had been hiding fourteen checks behind it in
 * shard 20, and two of those were red.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { formatDuration } from './checkChain.mts';

const chain = process.argv[2];
const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };
const body = chain === undefined ? undefined : scripts[chain];
if (body === undefined) throw new Error(`run-steps: package.json has no script "${String(chain)}"`);
const steps = body.split('&&').map((part) => part.trim()).filter(Boolean);
const failed: string[] = [];

/** Its exit code, or the signal that ended it. */
const run = (step: string): Promise<string> =>
  new Promise((resolve, reject) => {
    // Echoed as pnpm echoes one, for whoever reads the steps out of the log. `pnpm run x` echoes its own.
    if (!step.startsWith('pnpm run ')) process.stdout.write(`$ ${step}\n`);
    const child = spawn(step, { stdio: 'inherit', shell: true });
    child.on('error', reject);
    child.on('close', (code, signal) => resolve(signal ?? String(code)));
  });

for (const [i, step] of steps.entries()) {
  const from = Date.now();
  const ended = await run(step);
  if (ended === '0') continue;
  failed.push(`${step} (exit ${ended}, after ${formatDuration((Date.now() - from) / 1000)})`);
  process.stdout.write(`run-steps[${chain}] — FAILED: ${step}; ${steps.length - i - 1} of ${steps.length} still to run\n`);
}
process.stdout.write(
  failed.length === 0
    ? `run-steps[${chain}] — all ${steps.length} steps passed\n`
    : `run-steps[${chain}] — ${failed.length} of ${steps.length} steps FAILED:\n${failed.map((one) => `  ${one}\n`).join('')}`,
);
process.exit(failed.length === 0 ? 0 : 1);
