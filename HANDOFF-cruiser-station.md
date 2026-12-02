# HANDOFF — Sky Cruiser boards at its own platform (#804)

Branch `fix/cruiser-station-boarding`, worktree `.claude/worktrees/cruiser-station`.
Engineer; reports to the Overseer ("main"). Dev-server port 5871 (`--strictPort`),
headless playwright-core only. Scratch: `scratchpad/cruiser-station/`.

## Done
- Issue #804 filed (table + main seed-10 screenshot).
- Invariant `skyCruiserStopsAtItsPlatform` cherry-picked from 661e4c22, proven red on
  main's checked-in parks (076008a1): 9 failed | 7 passed — seeds 0 3 4 7 10 11 13 14 15,
  numbers match the issue table exactly (see commit b6466e98 message).

## Root cause (measured from parks/*.json, main)
Two modes, not one:
- **Mid-loop station (10, 14, 15)**: the profile puts the station at the plan metre
  NEAREST THE BOOTH, which on these parks is not the loop's start pose but a later
  passage (seed 10: start pose 11 m from the booth, castle-exit passage 9 m) — right
  where the loop leaves the castle (3.5-9 m from the span). The station was carved where
  the search never chose or vetted a station.
- **Castle at the start/end (0 4 11 departure, 3 7 13 arrival)**: stop is the start, but
  the castle span begins/ends 6.5-20 m of track away; the level run's 16 m ramp lifts it.

## Fix (committed aeddd039 + 1be... see git log)
1. The station IS the loop's start (plan 0, curve 0). `coasterProfileSearch(plan, rng)` lost
   its `stall` param.
2. `STATION_CASTLE_KEEP` = STATION_FLAT + WINDOW_FLAT + WINDOW_RAMP + 1.5 = 31.5 m: castle
   padded footprint illegal within it either way. `castleTooNearStation` is the one owner;
   `clear` asks it on the way out (distanceAlong exact), `boardsAtItsPlatform` is the new
   generic `RouteBrief.finishes` hook (whole track at closure, exact; refusal = closer did
   not fit, search continues). NOT satisfies.
3. Boot check in `checkCoasterClearances` now = invariant's question (clearanceAt at stop vs
   STATION_HEIGHT within BUILDING_STEP_UP); parkFacts uses the same clearanceAt.

## Measured (16 checked-in layouts x 6 cruiser draws; scratchpad/cruiser-station/draws-*.jsonl)
- C (main): accepts 16/16 layouts, only 7/16 board; per draw 52% board; 0.71 M pieces/draw.
  Reproduces the checked-in table exactly (instrument control).
- P (main + dd47c7fa post-hoc predicate), on the 10 layouts main got wrong or 12: 3/10;
  1.84 M pieces/draw.
- F (final code, aeddd039): accepts 11/16, ALL board; per draw 57%; 1.21 M pieces/draw.
  Fails layouts 3 4 7 12 13 (booth off a castle X-end) -> plan driver must pick another layout.
- Variants tried and dropped: K24 12/16 (keep without station flat), tangential station poses
  (0/5 on hard layouts), late castle influence (0/4) — no help.
- Mutations (d446b27a message): no finishes hook -> 3,7,13 board 3.7/3.3/4.9 m up again;
  no clear half -> still boards (hook checks both ends) but layout 11 unsolved.
- Solve-rate numbers sent to main.
- Scratch worktrees -f -m -p removed.

## In flight
- `pnpm run build:parks` (LGP_LANES=4) in this worktree, log scratchpad/cruiser-station/
  build-parks.log; my PIDs zsh 15879 / pnpm 15881 / node 15888. DO NOT edit park-closure
  source here while it runs. (PID 1330 is the arcade agent's build:parks — not mine.)
- Validation verdict (source 73df1981ede1): accepted 1 2 5 6 8 9 12 (12 took 75 min, load 100+);
  rejected 0 3 4 7 10 11 13 14 15, all by "stops at its own platform" with main's exact numbers.
  Now solving those 9. If killed: `LGP_SEEDS=<the unsolved ones> nice -n 15 pnpm run build:parks`.
- Accepted + committed (30376372): 0 r5, 3 r3, 4 r3 — all stop at 1.10 m (stop-height.mts).
- COST FOUND: ~half my restarts fail the park build ("B"): the cruiser refusing ~1/3 of
  layouts eats the plan's 16 decision-zero redraws. Base-commit plan-only on the same restarts
  (worktree .claude/worktrees/cruiser-station-main at 076008a1, scratch plan-lane.sh, logs
  plan-base-*.log): of 11 restarts mine failed, base built 6. Base also fails often on the
  cruiser itself (4:2, 13:1, 10:3). Running base over seeds 7 and 11 restarts 0..12 for a
  like-for-like build rate.
- Screenshots on qa-screenshots/cruiser-station/ (e15544db): seed3 before/after, seed4 after.
- OVERSEER (15:00): refusal rate is a regression to fix IN THIS PR; search locally (station
  position/orientation/deck/move obstacle) before refusing; no more parks committed until fixed.
- Like-for-like plan builds, seeds 7+11 restarts 0..10: base 16/21, mine 9/21.
- Geometry (scratch geom.mts): failing layouts 3 4 7 12 13 all have the booth off a castle X end
  (castle-local |lx| 21-25), where the passage points. Z-side booths (1 2 5 6 8 9) all solve.
- Tried: crossing moved into finishes (X) — worse. Running: radial station headings (R30, R24 =
  keep 25.5, deck untouched) in scratch worktree cruiser-station-x (KEEP_SCRATCH env switch).
  Base plan solves for seeds 0-15 r0-2 running (plan-base-e/f.log) for the final comparison.
- Local station search, measured on the 5 hard layouts (scratch -x worktree):
  - another orientation (radial headings as well as tangential, R30): 3, 4, 12 still fail.
  - looser keep 25.5 (R24): identical to R30. Keep 0/12 solve seed 3 (so the keep binds).
  - other positions along the line (feas.mts, keep-0 loops, ANY metre 4-15 m from the booth
    clearing 31.5 m both ways, window-clear ignored = upper bound): seed 3 0/6 loops,
    seed 4 3/4, seed 12 1/2 — the only spots are 31.5 m before the castle, 10-12 m out.
  => the impossible decision is the booth's position, off a castle X end on the passage axis.
- Candidate fix L (scratch worktree cruiser-station-l): manifest field on the cruiser booth,
  layout `validate()` rejects candidates with |x - castle centre x| > CASTLE_OUTER_X (off an
  end), so the layout redraws THAT candidate (no plan refusal). Hydration never re-runs
  validate(), so every checked-in park still validates. Measuring L vs base plan builds:
  seeds 7+11 r0-11 (plan-L-a/b.log) and seeds 0-15\{7,11} r0-2 (plan-L-e/f vs plan-base-e/f).
- 16:00 Overseer: booth-redraw rule "is the right shape"; send build-rate numbers when in.
  Train-physics agent (fix/train-ride-physics) adds a railway-clearance rule for pylons
  (seed 11 pylon 0.62 m off the rail) and re-solves; agree merge order with it — second
  re-solves its seeds on top.
- COMMITTED daece384: `ManifestEntry.besideCastleLongWalls` on stall.skyCruiser, checked in
  layout validate() (helper besideCastleLongWalls in procgen/world/parkLayout.ts).
- build:parks under F FINISHED: all 9 solved (0 3 4 7 10 11 13 14 15), every stop 1.10 m with
  a castle span. Exit 1 only because the source hash moved mid-run (doc commit a751b8f4).
  Parks 7 10 11 13 14 15 + manifest are UNCOMMITTED in the worktree (Overseer: no park commits
  until the refusal rate is measured down) — backed up at origin wip/cruiser-station-parks
  (c530ee61). Restore: git checkout origin/wip/cruiser-station-parks -- parks/
- Along-the-line feasibility (feas.mts, keep 0, 6 loops each): 3 0/6, 7 0/6, 12 1/6, 4 3/4,
  13 mostly missed the castle.
- test:procgen (with the 6 uncommitted parks, source daece384): 2232 passed, 1 failed + 1 file
  failed — railRaceRoadBounded and railRaceRefusals TIMED OUT (240 s). Both live-solve the
  pinned park seed 3 restart 7, whose layout my rule changes: road test ran decision-zero=6
  in 449 s (doc expects 0). Their docs say re-pick the pin by measuring the mutated solve
  (fewest decision-zero). Doing it: scratch worktree cruiser-station-t, test/pinProbe.test.ts
  (PIN_SEED/PIN_RESTART env), scratch pin-lane.sh -> pin-*.log.
- Train agent (a029698ced061c369) told: my seeds 0 3 4 7 10 11 13 14 15; whoever merges second
  validates all 16 and re-solves rejects; mine likely later.
- REPINNED (d85fae18): railRaceRefusals + railRaceRoadBounded -> seed 1 restart 2 (mutated
  solve 33 turns, 0 dz, 9 s under load); both files pass (8 tests).
- Per-layout refusal rates from the plan traces (scratch, decision-zero lines): base 0.88
  refusals/layout (cruiser 0.41, nearly all "missed the castle" — PRE-EXISTING), L 0.88
  (cruiser 0.34), F 0.94 (cruiser 0.48). So L restores base's per-layout rate.
- validate:parks (LGP_LANES=2, nice 15) running on all 16 incl. the 6 uncommitted parks ->
  scratch validate-parks.log.
- main moved (render-budget, CI pnpm; only src/core/perfProbe.ts is in the park closure).
  Force-push is NOT permitted here, so main was MERGED in (a9255291), not rebased. The 6
  uncommitted parks were stashed and restored around it. validate:parks restarted on the
  merged source (scratch validate-parks.log).
- Paired plan builds so far (compare.py base L): all 27/36 vs 23/36; seeds 7+11 15/18 vs 8/18;
  others 12/18 vs 15/18. Per-layout refusals equal (base 0.88-0.89, L 0.86-0.92; cruiser
  ~0.4 in both — base's own "missed the castle"). Difference is variance-shaped, not proven.
- NODE: check:node needs Node >= 26 (.node-version = 26); default shell node is 25.6.1. Use
  `eval "$(fnm env --shell zsh)" && fnm use --install-if-missing` (v26.5.0 installed) before
  check / test:procgen / validate:parks / build:parks. Earlier build:parks + test:procgen ran
  on 25 — validate:parks (now on 26) is what decides whether those parks stand (placement
  digest). check + validate:parks running on 26 (scratch check.log, validate-parks.log).
- Overseer: run every solver at low priority (`nice -n 15`; renice +15 anything running).

## PAUSED (Overseer, ~17:50) — state at pause
- All my processes stopped by verified PID (plan lanes, validate:parks, check). No dev server.
- Branch pushed; last code commits: daece384-equivalent layout rule, 9e72fe90 repin, a9255291
  merge of main. NOTHING new in parks/ on the branch (0 3 4 committed earlier, 30376372).
- UNCOMMITTED in this worktree: parks/7 10 11 13 14 15 .json + manifest (solved under the keep,
  all stop 1.10 m, cross the castle). Backed up: origin wip/cruiser-station-parks (c530ee61).
- validate:parks on Node 26 and `pnpm run check` were started and killed before any result —
  both still to run. test:procgen ran (Node 25, before repin): only the two stale-pin timeouts.
- FINAL paired plan builds at pause (scratch compare.py base L; plan-only, Node 25, nice 15,
  same seed:restart on both, base = 076008a1, L = layout rule + keep):
  | set | base | L |
  |---|---|---|
  | all common (43) | 30/43 (70%) | 28/43 (65%) |
  | seeds 7+11 (20) | 15/20 (75%) | 8/20 (40%) |
  | other seeds (23) | 15/23 (65%) | 20/23 (87%) |
  F (keep without the layout rule), seeds 7+11 r0-10: 9/21 vs base 16/21.
  Per-layout refusals: base 0.88-0.89, L 0.86-0.92; cruiser ~0.4/layout in BOTH (base's own
  "every loop missed the castle"). The 7+11 deficit is not explained by per-layout refusals;
  L's failures there are mostly the 40M-piece budget (5) + pathGraph (3) + cruiser (3).
  Not yet reported to the Overseer as final — send these numbers on resume.
- Train agent (a029698ced061c369, fix/train-ride-physics): agreed "second to merge validates
  all 16 and re-solves rejects"; it owes me its seed list (seed 11 overlaps).
- Scratch worktrees kept for resume: cruiser-station-main (base 076008a1, for base lanes),
  cruiser-station-l (scratch L, superseded by the branch), cruiser-station-x (radial headings
  + KEEP_SCRATCH, uncommitted), cruiser-station-t (pinProbe.test.ts). Remove -l -x -t when done.
- Scratch: pr-body.md (has @@BUILDRATE@@ @@PARKS@@ @@CHECKS@@ @@SHOTS@@), compare.py,
  plan-lane.sh, pin-lane.sh, feas.mts, stop-height.mts.

## Resume order
1. fnm use (Node 26). Decide with the Overseer whether 65% vs 70% (7+11 40% vs 75%) is
   acceptable or needs more restarts / a cheaper cruiser search (budget failures).
2. git checkout origin/wip/cruiser-station-parks -- parks/ (if the worktree lost them).
3. LGP_LANES=2 nice -n 15 pnpm run validate:parks; then check, test:procgen, build (exit codes).
4. Commit parks; PR from pr-body.md; preview link with /sky-cruiser.

## Next
- Mutation proof of both halves of the keep (disable clear half / finishes half in -f, expect
  lifted stops on departure seeds 0/4/11 and arrival seeds 3/7/13).
- Commit parks/ + manifest; check, test:procgen, build (exit codes); PR; screenshots;
  preview link with /sky-cruiser.
- Remove scratch worktrees cruiser-station-p and cruiser-station-f when done.
