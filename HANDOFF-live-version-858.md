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

## Live confirmation (in progress)
- Scratch: `scratchpad/live-858/poll.sh` and `proof-loop.sh`. They run the old step verbatim from main's YAML and the
  new `--once` every 30 s against the API while run 47585520283 moves out of `queued`.
- Logs: `scratchpad/live-858/poll-47585520283.log` and `proof-47585520283.log`.

## Still to do
- Capture the moment the old step says "No CI run" while the truth shows the run in flight, and paste it into the PR.
- Get PR CI green and send the sha. After the merge, watch a scheduled Live version run pass, then close #858.
