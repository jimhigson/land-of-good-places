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
- 8 s walk budget (coordinator, Jim 20 Dec): tapDash DASH_WALK_SECONDS 8,
  DASH_CRUISE_SECONDS = DASH_WALK_SECONDS, DASH_MAX_SECONDS 8.5; check:tap-dash
  clauses updated (sprint clause retired, "exactly 8 s past it" added).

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
