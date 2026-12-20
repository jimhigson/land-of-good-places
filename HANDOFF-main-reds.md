# Handoff: main's CI reds (shards 6, 17, 19 and coplanar)

Branch `fix/main-ci-reds` from origin/main 608b960b1. Coordinator's ticket:
root-cause and fix `check:nav-frame` (castle-mall walk), `check:map-indoors`
(Reptile House walk), `check:tap-dash` (incl. seed 0's 170 m dash at 12.70 s),
and coplanar if still red. Prove each red on main first. Checks only under
`lockf <scratchpad>/check.lock`, nice 19. A red that is a real game bug Jim
would notice is reported to the coordinator BEFORE it is fixed.

Scratch: `<scratchpad>/main-reds/` (run-under-lock.sh, joblog.sh, logs).

## Bisect from PR CI (shard pass/fail on each PR's own run)

- Green on #976, #977, #978. Red from #979 ("Tap-to-walk goes wherever she
  taps, jumping where it must", merged 13:52 20 Dec) on shards 6/17/19.
  #979's own handoff (HANDOFF-tap-anywhere.md) says tap-dash was red on the
  branch with the base green, and it merged red.
- NB shard 19 is a `&&` chain: tap-dash failing hides everything after it
  (look-around, camera-breath, nav-routes, path-preference, rail-race, …).
  Same for shard 6 (nav-spaces && nav-warm && nav-frame). Run the rest too.

## Root causes (measured, scratch probe scripts/probe-main-reds.mts, untracked)

1. **Taps stop short** (tap-dash seed 0: 6 of 10 journeys; map-indoors Reptile
   House seed 5): since #979 her free routes hop the knee-high FAR fence of a
   station onto the open track by the platform (stations were the one
   unclosed stretch of the line) and walk up the platform: across the line.
   A train standing at the platform boxes her in; navigator gives up.
   Also: a walk begun in the corridor had `leaves` for the WHOLE search.
2. **Castle trap** (nav-frame): free route to the back-wall point went up the
   slide, hopped onto the outdoor roof deck, the curtain wall, then DOWN INTO
   THE COURTYARD (1405 nodes, no way out). nav-frame stands her at each
   route's end, so she was put in there.

## Fixes (on the branch)

- NavGrid: `SearchContext.pure` / `ReachFlood.pure` — only the start's own
  closure may be stepped out of. A hop over closed ground obeys the step rule
  (`hopCrossesClosure`).
- fence.ts: each station window's track closed from far fence to rails' middle.
- NavGrid: `getsBack` — a drop deeper than JUMP_RISE must land where she gets
  back (flood walk+hops: reaches take-off / known open park / > POCKET_NODES
  4000); else a pit, remembered (`pitOf`). Seed 0 pits: courtyard, 1 tower
  node, 1 bush node. Worst single test 31 ms at nice 19, load 31.
- 8 s walk budget: MOVED to its own PR, branch feat/walk-budget-8s, stacked
  on this one (coordinator, 20:40). Reverted here.

## nav-frame (flaky on main, not steadily red) — three causes, all to fix here

Reproduced CI's failure locally with the scheduler budget raised 2 -> 3.5 ms
(untracked scripts/probe-nav-frame.mts, env PROBE_BUDGET):
1. GAME: she walks straight at a far tap while its route is pending; when it
   lands (seed 5, castle back wall from (-10,25), frame 182) she steers from
   (-12.1, 14.8) to its first waypoint (-28.6, 25.0), a line nobody checked,
   through the arcade's coin-door band -> walks into the arcade. Fix approved:
   re-plan from where she is if her line to the route is not clear.
2. CHECK: standAtLastRouteEnd teleports by x,z only -> a route ending on the
   castle roof deck (y 2.75) puts her on the courtyard floor below; the door
   tap from inside never crosses the band. Fix: stand at the route end's height.
3. CHECK: a route that has not landed in the tap's window -> next tap starts
   wherever she is (CPU-dependent). Fix: wait for it to land.

### Done on the branch (coordinator approved all, 20:40-21:10)

- 1: TapNavigator.routeLanded -> joinsRoute (NavGrid.chordClear, lineCost);
  else re-plan from here once (DRIFT_REPLANS), else walkBackToRouteStart.
- 2+3: check-nav-frame noteRouteEnd keeps y; standAtLastRouteEnd teleportTo;
  tapAndWalk waits for the route to land.
- castle-wall tap not chained from (its end is the roof deck = castle roof
  space in the game). After this the park chain is identical at budgets 2,
  3.5, 6 and the castle walk-in passes at all.
- 4th cause, mall: 'mall, 15 m' hops up the 1.2 m porch ledge onto her
  kitten (stood at the ledge top), pinned for good (1 run in 4 at 3.5 ms).
  Fix: CharacterBody.personUnder -> noteHeldUp (a person she stands on or is
  within 1.5 m above while airborne steps aside / backpack).
- Coordinator also asked: check pets follow her DOWN a ledge rather than
  waiting at the top (probe PROBE_SETTLE, running).

Probe: scratch make-navframe-probe.py + probe-under.py + probe-settle.py
generate scripts/probe-nav-frame.mts (untracked) from the check; env
PROBE_BUDGET (scheduler ms), PROBE_PETS, PROBE_SETTLE.

## 8 s PR (feat/walk-budget-8s, worktree .claude/worktrees/walk-8s)

Coordinator: estimate her real walking time (hops, corners); real time if
<= 8 s; else warp only enough for about 8 s; pets keep up (fix, not limit);
indoor fast-forward still measured on journeys long enough to warp.
CI data (afdcb77a0): typical warped door-to-door 8.3-8.8 s; outliers are
journeys whose walk itself stalls (seed 9 172.5 m, walk +3.5-7 s). Plan:
static estimate decides warp-or-not; warped journeys adapt the boost to the
wall clock left (dt / timeScale), so stalls are caught up.

## After the merge of main (09fc51bc5): tap-dash's last three causes (coordinator: fix all in #998)

CI on 09fc51bc5: nav-frame green; tap-dash red (4.65-4.93 s past 4.5 on hop
routes; seed 9 172.5 m 7.18 s / 10.63 s); flat-primitives red (mine).
1. Mid-air past a hop's landing she steered BACK at it (landing retires only
   on her feet) and came down outside the railway fence again. Fix:
   pastLandingInTheAir -> aim at the next waypoint, or none. 1411c51be.
2. Dash eased to real time before every hop (#979), ~1 s each. Removed:
   a warped hop is strided like any frame (<= 1/30 s). add7fbc45.
3. Trapped inside the fence (seed 13 pin, main too): corridor is closed
   ground ON her map since #979, so hopOntoTheMap never fired. Fix:
   NavGrid.standsClosedAt; hop off the map OR off closed ground. 6062917e5.
- flat-primitives: chord instead of y difference in check-nav-frame. 7fc2b9a67.
Local single-seed tap-dash (LGP_PARK_FILE=parks/N.json): seeds 9, 13, 0 all
clear (slowest 4.20 / 4.03 / 4.17 s, 0 unfinished).
Camera-framing (shard 15) red once on 09fc51bc5 only; green on every other
recent run incl. #998's 9f3729545. Coordinator: check if it is on main.
8 s PR must merge these in (fix 2 removes toNextHop).

## Other main reds (to take after #998 and the 8 s PR)

Mine: claw-machine (likely #994's Catch chip outranking Play), ball-pit,
shard 20 reptile-house timeout. NOT: hotel wardrobe (wardrobe agent), render
budget (item-cull agent), exits (artist).


Probe after: seed 0 all 10 tap-dash journeys arrive; seed 5 Reptile->gate
arrives (19.5 s walk); castle back-wall route ends on the roof deck, and a
walk out of there reaches (0,0).

## State

- Runs under the lock (logs `<scratch>/main-reds/{main,fix}-check_*.log`):
  main = worktree `.claude/worktrees/main-reds-base` (608b960b1),
  fix = `.claude/worktrees/main-reds-snap` (fb9cb436a). Remove both when done.
- Draft PR #998.
- Probe seed 5 castle (nav-frame's park): back-wall routes end on the roof
  deck (y 2.75), not the courtyard; her walk there and back out to (0,0) both
  arrive (15.5 s, 10.8 s).
- Route cost, seed 0 at nice 19: pit tests 359 calls / 320 ms in the first
  cold route (worst 31 ms); later routes reuse them.

## PAUSED 20 Dec 2026 (Jim paused all work) — resume from here

Queue, in order: (1) #998, (2) the 8 s PR, (3) claw-machine. Ball-pit, the
balloon tap-open-ground red and the shard 20 reptile-house timeout went to a
new agent: not mine. The Vite "extensionless imports" line is a warning only;
the coordinator said to leave it.

Branch heads at pause:
- fix/main-ci-reds (#998, draft): this commit. It contains main at b37a30690,
  but NOT #1010.
- feat/walk-budget-8s: e3030435b, pushed, no PR yet. Stacked on #998's
  6062917e5.
- fix/boot-set-reptile-house: #1010, MERGED. It moved the Reptile House's
  .glb into a chunk fetched with the game. Boot set 5118 -> 4779 KB, against
  a 5120 KB budget.

**Exact next step (#998):**
1. `git merge origin/main` (brings in #1010), then tsc, then push.
2. On CI, shard 6 should now pass boot-chunk and go on to run nav-frame,
   which was never reached on 6062917e5.
3. Then update the PR body with before/after per check, report the PR
   number, head sha and the before/after to the coordinator, and mark it
   ready.

CI on 6062917e5 (run 50689477101), shard by shard:

| shard | result | cause | owner |
|---|---|---|---|
| 19 | tap-dash **all clear** on seeds 5, 0, 9 and 13 (0 unfinished) | then tap-open-ground failed on the hot-air balloon | new agent |
| 6 | red | boot 5121 KB | fixed by #1010 |
| 2 | red | pet-slide | fixed on main by #1003 |
| 3 | red | check:exits timeout | artist |
| 4 | red | check:hotel | wardrobe agent |
| 11 | red | claw-machine "no Play chip" | queue item 3 |
| 16 | red | camera-framing, "drag up: the tap after the drag walked her only 0.5 m" | **on main**; leave for later |

On shard 16: #991's (perf/item-cull) own run shows the same foul, at 0.8 m.

**8 s PR next steps:**
- e3030435b fixes seed 9's short-walk clause. The cause was a 52.5 m walk of
  7.45 s whose estimate was 7.90 s, so the world reached 1.01x near the end.
  - A journey judged a walk is now caught up only past DASH_MAX_SECONDS.
  - `journeyBudget` is fixed on the first judge with the route in hand, and
    kept through replans.
  - Not yet run.
- Still red on seed 9: "dash comes to rest no further than the walk +0.1 m".
  - 172.5 m at dt 1/30: the dash rests 0.67 m from the marker; the limit is
    max(0.33, ARRIVE_RADIUS 0.55) + 0.1 = 0.65. On #998 the same journey rests
    at 0.58.
  - Journey: from (62.67, -26.48) to (-83.68, -8.43).
  - Was about to run it with
    `LGP_PARK_FILE=parks/9.json LGP_LANES=1 LGP_TAP_DASH_DEBUG=-83.68,-8.43`
    under the lock, timeout 1750 s, to see the final strides. Stopped by the
    pause, so there is no result.
- Then run seeds 0, 5 and 13. Check that pets keep up and check map-indoors'
  MAX_HALF_SECOND.
- Merge #998 (once it has main) into the 8 s branch, then open a draft PR
  stacked on #998.
- Estimate error at 60 fps is about ±0.6 s, mean about +0.2 s
  (`<scratch>/main-reds/td8-s0b.log` and `td8-s9.log`, columns "walk s" and
  "est s").

Housekeeping still to do:
- Untracked probes `scripts/probe-main-reds.mts` and
  `scripts/probe-nav-frame.mts` in this worktree: never commit them; delete
  them when finished.
- Worktrees to remove when finished: main-reds-base, main-reds-snap,
  vite-ext (#1010 merged), walk-8s, main-reds.
- Lock rules: each locked job 30 min or less; never run check:exits locally.
