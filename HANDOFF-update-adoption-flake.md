# Handoff: update-adoption flake (Chromium, PR #936 efdf3cc)

- Cause: workbox installs the precache one entry at a time; the held entry chunk
  (`index-*.js`, ~#49 of 111) sits behind ~30 deploy-changed files (~3 MB). The
  check asserted the held request had arrived a fixed HELD_FOR_MS after the gate
  went up; on a loaded runner the install had not reached it yet.
- Fix (pushed): wait, bounded (FETCH_NEW_BUILD_WITHIN_MS / 2 from the reload),
  for the held request before the key press + hold.
- Proof harness (uncommitted, in worktree): scripts/diag-before.mts,
  scripts/diag-after.mts; env SLOW_MS delays /assets responses, WRONG_HOLD holds a
  path never requested. Runner + results in
  /private/tmp/claude-501/s/721454580087/scratchpad/update-adoption-flake/.
- CI history (1000 runs since 2 Dec): 3 failures. This one; a different WebKit
  phase-4 failure (49142810539: waiting=true gate=down, arrival missed); one real
  build failure (49061173114).
