/**
 * **Has the live park had its chance to catch up with `main` yet, and which
 * commits may it be serving when it has?** The judgement behind
 * `scripts/live-version-wait.mts`, kept free of the network so it can be
 * replayed against any list of runs (#858).
 *
 * The deploy is a job inside `ci.yml`'s run on `main`. It `needs:` the Parks
 * validation only, so it publishes partway through the run, while the check
 * shards are still going. Three facts follow:
 *
 * - **A commit's deploy has had its chance once that commit's CI run is
 *   `completed`.** Nothing earlier is safe to read, because the deploy may still
 *   be queued behind the Parks validation.
 * - **An older run still in flight may yet publish after it.** Its deploy queues
 *   on `deploy-main`, so the commit waited for is only settled once every run
 *   up to its own has finished.
 * - **A newer run's deploy may already have landed**, because a newer run
 *   publishes before it completes. Its commit was pushed to `main` after the one
 *   waited for, so the site serving it is ahead, not behind. Those commits are
 *   accepted too.
 *
 * **Why the runs are read with no status filter.** The step this replaces asked
 * `listWorkflowRuns` for each of `queued`, `in_progress`, `waiting` and
 * `pending` in turn, and read "none of them" as "nothing in flight". On
 * 5 December 2026 that came back empty at 23:42 for the run deploying
 * 3b6179f6, which was still going and did not publish until 23:46:55. The
 * check then asked the live site for a commit that had not been published yet,
 * and failed (#858). Here every run comes back, and anything not `completed`
 * is in flight, whatever GitHub calls its state.
 *
 * The cause was caught live the next night, polling every 17 s. At 00:43:41
 * on 6 December, run 47585520283 (fa87c7f0) was in flight, and its deploy job
 * had just been picked up. At that moment:
 *
 * - none of the five status filters returned it;
 * - its own address said `queued`;
 * - the unfiltered list said `in_progress`.
 *
 * The filtered lists found it again 17 s later. The old step, run verbatim at
 * 00:43:43, returned "nothing in flight" 33 s before the deploy finished. A run
 * changes state each time a job is queued or picked up, and the filtered
 * search does not keep up. A single empty answer was enough to end the old
 * wait.
 *
 * **Why the commit is fixed when the wait starts.** The step this replaces
 * waited for *no run at all* to be in flight. That is a moving target: with
 * merges landing every half hour, CI on `main` can be busy for hours on end.
 * On that same night the run for fa87c7f0 started 36 minutes into the
 * 3b6179f6 run, so the earlier wait could not have finished before its own
 * limit. Waiting for one fixed commit's run always ends, because that run ends.
 */

/** The workflow whose run on the default branch deploys: `ci.yml` calls `deploy.yml` as a job. */
export const DEPLOYING_WORKFLOW = 'ci.yml';

/**
 * **The REST path the runs are read from: every run on `branch`, with no
 * status filter and no event filter.** A status filter is #858 itself. An
 * event filter of `push` would hide a hand-made republish
 * (`gh workflow run ci.yml --ref main`), which deploys too. `pull_request` runs
 * are dropped by {@link judge} instead, because `branch=` matches a fork's PR
 * opened from its own `main`.
 */
export function runsListPath(repo: string, branch: string): string {
  return `/repos/${repo}/actions/workflows/${DEPLOYING_WORKFLOW}/runs?branch=${encodeURIComponent(branch)}&per_page=100`;
}

/** One run of the deploying workflow, as the REST API's `workflow_runs` entries carry it. */
export interface CiRun {
  readonly id: number;
  /** Per-workflow and increasing: a higher number is a later run. */
  readonly run_number: number;
  readonly head_sha: string;
  readonly status: string;
  readonly conclusion: string | null;
  readonly event: string;
}

export type Verdict =
  | {
      readonly ready: true;
      /** The commit the site should be serving: the head of `main` when the wait began. */
      readonly expect: string;
      /** Later commits whose runs began after `expect`'s, so whose deploys may already have landed. */
      readonly alsoAccept: readonly string[];
      readonly why: string;
    }
  | {
      readonly ready: false;
      /** The runs still to finish, or empty while `expect` has no run at all yet. */
      readonly waitingOn: readonly CiRun[];
      readonly why: string;
    };

const short = (sha: string): string => sha.slice(0, 8);

/** How a run reads in a log line. */
export function describeRun(run: CiRun): string {
  return `${run.id} (#${run.run_number}, ${short(run.head_sha)}, ${run.event}, ${run.status})`;
}

/**
 * **Is it time to ask the live site about `head`?** `runs` must cover every run
 * of the deploying workflow on the default branch that could still be in
 * flight: in practice the newest page, newest first or in any order.
 */
export function judge(head: string, listed: readonly CiRun[]): Verdict {
  // A `pull_request` run never deploys: `ci.yml`'s deploy job is gated on
  // `github.event_name != 'pull_request'`. But the list's `branch=main` matches
  // a run's head branch, and that includes a fork's PR opened from its own
  // `main`. Left in, such a run would hold the wait for an hour and then turn
  // it red, and its commit, which is not on main, would be accepted as later.
  const runs = listed.filter((run) => run.event !== 'pull_request');
  const own = runs.filter((run) => run.head_sha === head);
  if (own.length === 0) {
    return { ready: false, waitingOn: [], why: `main's head ${short(head)} has no CI run yet` };
  }
  const last = Math.max(...own.map((run) => run.run_number));
  const inFlight = runs.filter((run) => run.run_number <= last && run.status !== 'completed').sort((a, b) => a.run_number - b.run_number);
  if (inFlight.length > 0) {
    return {
      ready: false,
      waitingOn: inFlight,
      why: `${inFlight.length} run(s) up to ${short(head)}'s own still in flight, and a deploy may yet land: ${inFlight.map(describeRun).join(', ')}`,
    };
  }
  const later = [...new Set(runs.filter((run) => run.run_number > last && run.head_sha !== head).map((run) => run.head_sha))];
  return {
    ready: true,
    expect: head,
    alsoAccept: later,
    why:
      `every run up to ${short(head)}'s own (#${last}) has finished` +
      (later.length > 0 ? `; ${later.length} later commit(s) are accepted as well, as their deploys may already have landed: ${later.map(short).join(', ')}` : ''),
  };
}
