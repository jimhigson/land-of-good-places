import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describeRun, judge, type CiRun, type Verdict } from './lib/liveVersionWait.mts';

/**
 * **Waits until the live park has had its chance to catch up with `main`,**
 * then hands `check:live-version` the commit it should be serving and the later
 * ones it may be serving instead. `.github/workflows/live-version.yml` runs it
 * before the check. The judgement, and why it is made as it is, is in
 * `scripts/lib/liveVersionWait.mts`.
 *
 * It takes the head of the default branch when it starts and keeps it. Then it
 * waits until that commit's CI run, and every earlier run, has finished. A
 * merge landing during the wait never moves the target, so the wait always
 * ends.
 *
 * **It fails loudly rather than checking anyway.** The step it replaces gave up
 * after an hour and asked the live site regardless. That turned a stuck run
 * into a "live site is stale" issue about a deploy that had not been tried yet.
 * Both of the following stop the job red, with the runs named:
 *
 * - the head having no CI run after {@link NO_RUN_LIMIT_MS};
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

/** The workflow whose run on the default branch deploys: `ci.yml` calls `deploy.yml` as a job. */
const DEPLOYING_WORKFLOW = 'ci.yml';

/**
 * **How long a run may stay in flight before this calls it stuck.** CI on
 * `main` took 48 minutes on 5 December 2026, from push to completion, with
 * the runners shared with several PRs. This leaves room above that and stays
 * under the job's 90-minute `timeout-minutes`.
 */
const LIMIT_MS = 75 * 60 * 1000;

/** **How long the head may go without a CI run at all.** A push starts its run within seconds. */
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

/**
 * Every recent run of {@link DEPLOYING_WORKFLOW} on `branch`, **with no status
 * filter** (see `scripts/lib/liveVersionWait.mts` for why). A failed call is
 * retried, and never read as "nothing in flight".
 */
async function recentRuns(repo: string, branch: string, auth: string): Promise<CiRun[]> {
  const url = `https://api.github.com/repos/${repo}/actions/workflows/${DEPLOYING_WORKFLOW}/runs?branch=${encodeURIComponent(branch)}&per_page=100`;
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${auth}`, 'x-github-api-version': '2022-11-28' },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
      const body = (await response.json()) as { workflow_runs?: CiRun[] };
      if (!Array.isArray(body.workflow_runs)) throw new Error('no workflow_runs in the answer');
      return body.workflow_runs.map(({ id, run_number, head_sha, status, conclusion, event }) => ({ id, run_number, head_sha, status, conclusion, event }));
    } catch (error) {
      if (attempt >= 6) throw new Error(`${NAME}: listing ${DEPLOYING_WORKFLOW}'s runs failed ${attempt} times: ${error instanceof Error ? error.message : String(error)}`);
      process.stderr.write(`${NAME}: listing runs failed (${error instanceof Error ? error.message : String(error)}), retrying\n`);
      await new Promise((resolve) => setTimeout(resolve, attempt * 30_000));
    }
  }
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
  const verdict = judge(head, await recentRuns(repo, branch, auth));
  const elapsed = Date.now() - started;
  if (verdict.ready) {
    report(verdict);
    break;
  }
  if (once) {
    console.log(`${NAME}: would wait — ${verdict.why}.`);
    process.exitCode = 3;
    break;
  }
  const noRun = verdict.waitingOn.length === 0;
  if (elapsed > (noRun ? NO_RUN_LIMIT_MS : LIMIT_MS)) {
    console.error(`${NAME}: FAILED after ${Math.round(elapsed / 60_000)} min — ${verdict.why}.`);
    console.error(
      noRun
        ? `  A push to ${branch} starts its ${DEPLOYING_WORKFLOW} run within seconds, so nothing is going to deploy ${head}.`
        : `  The deploy cannot be judged until these runs finish. A run in flight this long is stuck: ${verdict.waitingOn.map(describeRun).join(', ')}.`,
    );
    console.error('  The live site was not asked. This is about the deploy never getting its chance, not about the site.');
    process.exitCode = 1;
    break;
  }
  console.log(`${NAME}: ${Math.round(elapsed / 1000)} s — ${verdict.why}; waiting.`);
  await new Promise((resolve) => setTimeout(resolve, POLL_MS));
}
