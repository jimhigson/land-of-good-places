import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DEPLOYING_WORKFLOW, describeRun, judge, runsListPath, type CiRun, type Verdict } from './lib/liveVersionWait.mts';

/**
 * **Waits until the live park has had its chance to catch up with `main`,**
 * then hands `check:live-version` the commit it should be serving and the later
 * ones it may be serving instead. `.github/workflows/live-version.yml` runs it
 * before the check. The judgement, and why it is made as it is, is in
 * `scripts/lib/liveVersionWait.mts`.
 *
 * It takes the head of the default branch when it starts and keeps it. Then it
 * waits until that commit's Deploy run, and every earlier run, has finished. A
 * merge landing during the wait never moves the target, so the wait always
 * ends.
 *
 * **It fails loudly rather than checking anyway.** The step it replaces gave up
 * after an hour and asked the live site regardless. That turned a stuck run
 * into a "live site is stale" issue about a deploy that had not been tried yet.
 * Both of the following stop the job red, with the runs named:
 *
 * - the head having no Deploy run after {@link NO_RUN_LIMIT_MS};
 * - a run still in flight after {@link LIMIT_MS}.
 *
 * Both limits are inside the job's own `timeout-minutes`. A job that times out
 * reads as *cancelled*, and a grey tick is the very failure this workflow
 * exists to catch.
 *
 * Usage:
 *   GITHUB_TOKEN=… node --import ./scripts/ts-extension-resolver-register.mjs scripts/live-version-wait.mts
 *   … live-version-wait.mts --once     # judge once, print the verdict, never wait
 *
 * In the workflow it writes `expect` and `also_accept` to `$GITHUB_OUTPUT`.
 * Locally, the token falls back to `GH_TOKEN` and then to `gh auth token`.
 */

const NAME = 'live-version-wait';

/**
 * **How long a run may stay in flight before this calls it stuck.** CI on
 * `main` took 48 minutes on 5 December 2026, from push to completion, with
 * the runners shared with several PRs. This leaves room above that and stays
 * under the job's 90-minute `timeout-minutes`.
 */
const LIMIT_MS = 75 * 60 * 1000;

/** **How long the head may go without a Deploy run at all.** A push starts its run within seconds. */
const NO_RUN_LIMIT_MS = 10 * 60 * 1000;

const POLL_MS = 60 * 1000;

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

/** The default branch and its head, read live from the remote, so neither is written down here. */
function remoteHead(): { branch: string; sha: string } {
  const text = execFileSync('git', ['ls-remote', '--symref', 'origin', 'HEAD'], { cwd: repoRoot }).toString();
  const branch = /^ref: refs\/heads\/(\S+)\s+HEAD$/m.exec(text)?.[1];
  const sha = /^([0-9a-f]{40})\s+HEAD$/m.exec(text)?.[1];
  if (!branch || !sha) throw new Error(`${NAME}: \`git ls-remote --symref origin HEAD\` gave no branch and head:\n${text}`);
  return { branch, sha };
}

/** `owner/name`: the Actions environment's, else the `origin` remote's. */
function repository(): string {
  const fromEnv = process.env['GITHUB_REPOSITORY'];
  if (fromEnv) return fromEnv;
  const url = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: repoRoot }).toString().trim();
  const found = /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/.exec(url)?.[1];
  if (!found) throw new Error(`${NAME}: cannot read owner/name from origin ${url}`);
  return found;
}

function token(): string {
  const fromEnv = process.env['GITHUB_TOKEN'] ?? process.env['GH_TOKEN'];
  if (fromEnv) return fromEnv;
  try {
    return execFileSync('gh', ['auth', 'token']).toString().trim();
  } catch {
    throw new Error(`${NAME}: no GITHUB_TOKEN, GH_TOKEN or \`gh auth token\` to read the runs with`);
  }
}

/** One GET of the REST API, retried; a failed call is never read as an answer. */
async function api<T>(path: string, auth: string): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(`https://api.github.com${path}`, {
        headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${auth}`, 'x-github-api-version': '2022-11-28' },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
      return (await response.json()) as T;
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      if (attempt >= 6) throw new Error(`${NAME}: GET ${path} failed ${attempt} times: ${why}`);
      process.stderr.write(`${NAME}: GET ${path} failed (${why}), retrying\n`);
      await new Promise((resolve) => setTimeout(resolve, attempt * 30_000));
    }
  }
}

const asRun = ({ id, run_number, head_sha, status, conclusion, event }: CiRun): CiRun => ({ id, run_number, head_sha, status, conclusion, event });

/**
 * Every recent run of {@link DEPLOYING_WORKFLOW} on `branch`, **with no status
 * filter** (see `scripts/lib/liveVersionWait.mts` for why).
 */
async function recentRuns(repo: string, branch: string, auth: string): Promise<CiRun[]> {
  const body = await api<{ workflow_runs?: CiRun[] }>(runsListPath(repo, branch), auth);
  if (!Array.isArray(body.workflow_runs)) throw new Error(`${NAME}: no workflow_runs in the answer`);
  return body.workflow_runs.map(asRun);
}

/**
 * **The head's own runs, asked one by one, where the run list says they have
 * finished.** GitHub's views of one run disagree while it changes state. At
 * 00:44:16 on 6 December, run 47585520283 was `completed` in the run list and
 * `in_progress` at its own address, a second before it finished. That was
 * harmless there, because the list was ahead and right. But a list that is
 * ahead and wrong would end the wait early, and that is exactly the direction
 * that matters. So the wait ends only when both views agree on the runs it
 * hangs on.
 *
 * Only the head's own runs are asked, and not the earlier ones. The same
 * "ahead and wrong" could in principle end the wait while an earlier run is
 * still deploying. Asking every earlier run costs up to a hundred calls a
 * poll, and the head's run is the one that publishes the commit expected.
 */
async function laggingRuns(repo: string, head: string, runs: readonly CiRun[], auth: string): Promise<string[]> {
  const lagging: string[] = [];
  for (const run of runs.filter((each) => each.head_sha === head)) {
    const own = asRun(await api<CiRun>(`/repos/${repo}/actions/runs/${run.id}`, auth));
    if (own.status !== 'completed') lagging.push(`${describeRun(run)} is ${own.status} at its own address`);
  }
  return lagging;
}

function report(verdict: Verdict & { ready: true }): void {
  console.log(`${NAME}: ready — ${verdict.why}.`);
  console.log(`${NAME}: the live site should serve ${verdict.expect}${verdict.alsoAccept.length > 0 ? ` or one of ${verdict.alsoAccept.join(' ')}` : ''}.`);
  const out = process.env['GITHUB_OUTPUT'];
  if (out) appendFileSync(out, `expect=${verdict.expect}\nalso_accept=${verdict.alsoAccept.join(' ')}\n`);
}

const once = process.argv.includes('--once');
const repo = repository();
const auth = token();
const { branch, sha: head } = remoteHead();
const started = Date.now();
console.log(`${NAME}: waiting on ${repo}'s ${branch} at ${head}, as it stood when this began.`);

for (;;) {
  const runs = await recentRuns(repo, branch, auth);
  const verdict = judge(head, runs);
  const lagging = verdict.ready ? await laggingRuns(repo, head, runs, auth) : [];
  const elapsed = Date.now() - started;
  if (verdict.ready && lagging.length === 0) {
    report(verdict);
    break;
  }
  // Still waiting, for one of three reasons. Every one of them is under a limit, checked here
  // once for all three. A wait with no limit ends only at the job's `timeout-minutes`, as
  // *cancelled*, the grey tick this exists to avoid. Until #862's review, the third reason (the
  // views disagreeing) had none: a fast-clock mock was still waiting at 1000 simulated minutes.
  const noRun = !verdict.ready && verdict.waitingOn.length === 0;
  const why = verdict.ready ? `the run list says finished, but ${lagging.join('; ')}` : verdict.why;
  if (once) {
    console.log(`${NAME}: would wait — ${why}.`);
    process.exitCode = 3;
    break;
  }
  if (elapsed > (noRun ? NO_RUN_LIMIT_MS : LIMIT_MS)) {
    console.error(`${NAME}: FAILED after ${Math.round(elapsed / 60_000)} min — ${why}.`);
    console.error(
      noRun
        ? `  A push to ${branch} starts its ${DEPLOYING_WORKFLOW} run within seconds, so nothing is going to deploy ${head}.`
        : verdict.ready
          ? `  GitHub's run list and the runs' own addresses have disagreed this long about whether ${head}'s run finished, so the deploy cannot be judged.`
          : `  The deploy cannot be judged until these runs finish. A run in flight this long is stuck: ${verdict.waitingOn.map(describeRun).join(', ')}.`,
    );
    console.error('  The live site was not asked. This is about the deploy never getting its chance, not about the site.');
    process.exitCode = 1;
    break;
  }
  console.log(`${NAME}: ${Math.round(elapsed / 1000)} s — ${why}; waiting.`);
  await new Promise((resolve) => setTimeout(resolve, POLL_MS));
}
