import { judge, runsListPath, type CiRun, type Verdict } from './lib/liveVersionWait.mts';

/**
 * **Does the live-version wait end at the right moment?** It must not end while
 * a deploy may still land, and it must always end. This replays the night of
 * 5 December 2026 (#858) through `judge` in `scripts/lib/liveVersionWait.mts`,
 * plus the cases around it. It runs offline in milliseconds.
 *
 * That night, the scheduled Live version run 47582832894 began at 23:30:56
 * with main at 3b6179f6. Its wait asked `listWorkflowRuns` for one status at a
 * time and got nothing back at 23:41:57. But CI run 47581665587 (#861), the run
 * deploying 3b6179f6, was still going: its deploy job ran 23:46:55 to
 * 23:47:26, and the run completed at 00:06:15. So the check asked the live
 * site, found c5fffc36, and failed at 23:45:08, and #858 was filed against a
 * site 2 minutes from being published.
 *
 * At 00:01:36 run 47585520283 (#865) began for fa87c7f0. That is the second
 * half of the replay. The old wait wanted *no* run in flight, and fa87c7f0's run
 * was still going 45 minutes later, so the old wait could not have ended before
 * its own hour was up. The new wait ends at 00:06:15 for 3b6179f6.
 */

const NAME = 'check:live-version-wait';

const C5 = 'c5fffc36e764e703278494a9efa2335dd58c0e57';
const B3 = '3b6179f6c9f45a459d9f32913dc22b89c295637e';
const FA = 'fa87c7f04c1d7d433f6bab0fa40abfe96fe0996c';

const run = (id: number, runNumber: number, sha: string, status: string, event = 'push'): CiRun => ({
  id,
  run_number: runNumber,
  head_sha: sha,
  status,
  conclusion: status === 'completed' ? 'success' : null,
  event,
});

/** c5fffc36's run, long finished, and the site serving it all evening until 23:47:26. */
const before = run(47573572845, 848, C5, 'completed');

let failures = 0;
function say(ok: boolean, message: string): void {
  if (!ok) failures += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${message}`);
}
const describe = (verdict: Verdict): string =>
  verdict.ready ? `ready: expect ${verdict.expect.slice(0, 8)}, also ${verdict.alsoAccept.map((sha) => sha.slice(0, 8)).join(' ') || 'nothing'}` : `waits: ${verdict.why}`;

console.log(`${NAME}: the night of 5 December 2026, main pinned at ${B3.slice(0, 8)} from 23:30:56`);

// Every state the run deploying 3b6179f6 could be in before it completed. GitHub says `queued` for
// most of a busy run, while jobs are working. It gives `in_progress`, `waiting`, `pending` and
// `requested` too, and may add states later. All of them must hold the wait.
for (const status of ['queued', 'in_progress', 'waiting', 'pending', 'requested', 'action_required', 'some-state-github-adds-later']) {
  const verdict = judge(B3, [run(47581665587, 861, B3, status), before]);
  say(!verdict.ready, `${status}: its run (#861) not completed holds the wait (${describe(verdict)})`);
}

{
  const verdict = judge(B3, [before]);
  say(
    !verdict.ready && verdict.waitingOn.length === 0,
    `the seconds after a push, before its run exists: the head having no run holds the wait, and says so (${describe(verdict)})`,
  );
}

{
  // 00:01:36 to 00:06:15: fa87c7f0's run has begun, 3b6179f6's still going.
  const verdict = judge(B3, [run(47585520283, 865, FA, 'queued'), run(47581665587, 861, B3, 'in_progress'), before]);
  say(!verdict.ready && verdict.waitingOn.map((r) => r.id).join() === '47581665587', `00:03: waits on #861 only, never on the later #865 (${describe(verdict)})`);
}

{
  // 00:06:15: 3b6179f6's run completes while fa87c7f0's is still going.
  const verdict = judge(B3, [run(47585520283, 865, FA, 'queued'), run(47581665587, 861, B3, 'completed'), before]);
  say(
    verdict.ready && verdict.expect === B3 && verdict.alsoAccept.join() === FA,
    `00:06:15: ready while #865 is still in flight, expecting ${B3.slice(0, 8)} and accepting ${FA.slice(0, 8)} as well, whose deploy may land first (${describe(verdict)})`,
  );
}

{
  // An earlier run still in flight when the head's own finishes: its deploy queues on
  // `deploy-main` and may yet publish after, so the head is not settled.
  const verdict = judge(B3, [run(47581665587, 861, B3, 'completed'), run(47573572845, 848, C5, 'in_progress')]);
  say(!verdict.ready && verdict.waitingOn.map((r) => r.id).join() === '47573572845', `an earlier run (#848) still in flight holds the wait after the head's own finished (${describe(verdict)})`);
}

{
  // The head with two runs: its push run back in flight (a re-run keeps its id and number), and a later republish done.
  const verdict = judge(B3, [run(47581665587, 861, B3, 'in_progress', 'push'), run(47581665999, 862, B3, 'completed', 'workflow_dispatch'), before]);
  say(!verdict.ready, `the head with two runs, the earlier back in flight, waits for it (${describe(verdict)})`);
}

{
  // The stale-site issue says to republish by hand (`gh workflow run deploy.yml --ref main`). That is a second, higher-numbered
  // run of the head. Its deploy is the one that may yet land, so it must be waited for. Measuring "up to the head's run" from
  // its first run rather than its last would end the wait before the republish lands.
  const verdict = judge(B3, [run(47581666000, 866, B3, 'in_progress', 'workflow_dispatch'), run(47581665587, 861, B3, 'completed'), before]);
  say(
    !verdict.ready && verdict.waitingOn.map((r) => r.id).join() === '47581666000',
    `a hand-made republish of the head (#866), in flight after its push run finished, holds the wait (${describe(verdict)})`,
  );
}

{
  // A fork's PR opened from its own `main` is listed under branch=main. It never deploys, and its commit is not on main.
  const FORK = 'f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0';
  const inFlight = judge(B3, [run(47581665700, 863, FORK, 'in_progress', 'pull_request'), run(47581665587, 861, B3, 'completed'), before]);
  say(
    inFlight.ready && inFlight.alsoAccept.length === 0,
    `a fork's pull_request run listed under main, in flight and numbered after the head's, is neither waited on nor accepted (${describe(inFlight)})`,
  );
  const earlier = judge(B3, [run(47581665587, 861, B3, 'completed'), run(47581665500, 855, FORK, 'in_progress', 'pull_request'), before]);
  say(earlier.ready, `the same numbered before the head's own run does not hold the wait either (${describe(earlier)})`);
}

{
  // #858 itself was the listing, not the judgement: a status filter that came back empty mid-transition.
  const path = runsListPath('owner/name', 'main');
  say(
    !/[?&](status|event)=/.test(path) && path.includes('branch=main') && path.includes('/workflows/deploy.yml/runs'),
    `the runs are listed with no status or event filter, on the default branch only: ${path}`,
  );
}

{
  // A hand-made republish (`gh workflow run deploy.yml --ref main`) is a deploy too, whatever its event.
  const verdict = judge(B3, [run(47581665999, 862, FA, 'in_progress', 'workflow_dispatch'), run(47581665587, 861, B3, 'completed'), before]);
  say(
    verdict.ready && verdict.alsoAccept.join() === FA,
    `a later workflow_dispatch run counts as a later deploy and is accepted, not waited on (${describe(verdict)})`,
  );
}

if (failures > 0) {
  console.error(`${NAME}: ${failures} failure(s)`);
  process.exitCode = 1;
} else {
  console.log(`${NAME}: OK`);
}
