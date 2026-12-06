# Handoff: #858, the Live version wait race

Branch `fix/live-version-wait-858`, off main fa87c7f0. Worktree `.claude/worktrees/live-version-858`.
The order came from the coordinator: fix the race, prove it, open one PR, send the sha, and close #858 once a
scheduled run passes for real. It is invisible, so it merges on review plus green CI.

## Cause
- Scheduled run 47582832894 at 23:30:56, 5 Dec. Its old inline wait queried `listWorkflowRuns` by
  status (queued, in_progress, waiting, pending). It saw run 47581665587 (#861, 3b6179f6) as queued for 612 s,
  then got nothing from all four at 23:41:57. The run went on: deploy 23:46:55-23:47:26, completed 00:06:15.
- Second fault: the old wait waited for no CI run at all in flight. Under steady merges that starves. fa87c7f0's
  run (#865) began 00:01:36.

## Fix (4ddbed82, 159ea28d)
- `scripts/lib/liveVersionWait.mts` `judge(head, runs)`: head pinned at the start. It waits for the head's run and every
  earlier run to be `completed`, where anything else counts as in flight. Later runs' shas are accepted too.
- `scripts/live-version-wait.mts`: no status filter, retries, and fails loudly (no run after 10 min, or in flight after
  75 min). It writes `expect` and `also_accept` to GITHUB_OUTPUT. `--once` is the dry run.
- `check:live-version` reads `ALSO_ACCEPT`. The workflow runs the script after checkout and Node setup; timeout 75 -> 90.
- `check:live-version-wait` (shard 1) replays the night offline. All 4 mutations go red.

## Live confirmation: DONE (in a PR #862 comment, and in 1648e6b6)
- 00:43:41, 6 Dec: run 47585520283 was in flight with its deploy job just picked up. All five filters returned 0,
  its own address said queued, and the unfiltered list said in_progress. The old step, verbatim at 00:43:43, returned
  "nothing in flight", 33 s before the deploy finished. The new wait held.
- 1648e6b6: the head's runs must also be completed at their own address (`laggingRuns`). At 00:44:16 the list said
  completed a second before the run did.

## Verified
- Local gate on 540bbc8f: tsc, typecheck:test, `pnpm run check` (Node 26) and test:procgen (2301) all exit 0.
- PR CI on 540bbc8f is green. check:live-version-wait ran in shard 1.
- The branch's own workflow ran for real via `gh workflow run live-version.yml --ref fix/live-version-wait-858`:
  run 47589846946 succeeded (wait ready on fa87c7f0, check agreed on the first attempt). That proves the YAML,
  GITHUB_TOKEN, outputs and env wiring in Actions, which PR CI never runs.
- Merged main 068cb0d0 (#859, no overlap) as db5078e8 for CI on the combination.

## Still to do
- PR CI green on the head, then send the sha. #858 was already auto-closed at 00:45:07 by main's own (old-code)
  workflow_run pass after fa87c7f0 deployed. After the merge, watch the first scheduled Live version run on main
  with the fix, and report it.
