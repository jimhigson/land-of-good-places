# HANDOFF: tap-dash (branch fix/tap-dash, worktree .claude/worktrees/tap-dash)

Goal: `pnpm run check:tap-dash` exit 0 on main's code by fixing real causes, no limit widened.
History: HANDOFF-low-fps-move.md (last sections).

## Baseline on main 937ff7744 (13 Dec): exit 1, 4 failures, identical to CI
- seed 5 pets: 191.5 m at 1/60, one pet 37.4 m behind.
  from (-74.21371642201859, -51.36927695089553) to (7.377701228771983, -56.38970915983121)
- seed 9: 235.8 m at 1/30, 4.40 s.
  from (-60.994484755250696, 24.083838084787757) to (71.45982445941026, 27.823274292874732)
- seed 13: 213.4 m, 4.68 s (1/60) / 4.73 s (1/30); also fails "longest takes 3.6-4.35 s".
  from (68.53165053476104, -9.36427271497453) to (-70.09424795890924, -38.88825684659815)
  NB this start is the "inside the closed railway stretch" spot (hopOntoTheMap) from the old handoff.

## Done
- 0a912c437: FAIL lines print the journey's from/to in full.

## Next
- Tracer: scripts/zz-diag-dash.mts (untracked copy of the check).
- Own stream for journey draws; pin the three journeys above.
- Root-cause seed 9 / 13 slow dashes and seed 5 pet fling.
