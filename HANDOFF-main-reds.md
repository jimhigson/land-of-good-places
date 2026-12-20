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

## Other main reds (to take after #998 and the 8 s PR)

ball-pit (shard 2), hotel wardrobe solids (4), served-render-budget arcade
triangles (10), served-claw-machine (11), shard 20 timeout in reptile-house.
NOT exits / pet-slide (the artist's).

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
