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

## Hypothesis (nav-frame), unmeasured yet

- She stops at (-25.29, -3.67, -32.16) on "castle courtyard floor": INSIDE
  the curtain wall (front door band z -31.42..-28.72). The 'onto the castle
  wall' tap aims 1.5 m inside the back wall = the courtyard; with hops it is
  now reachable (slide -> roof -> drop), and a drop is one-way: trapped.

## State

- Queued on main under the lock: nav-frame, coplanar,
  served-map-indoors-rest, tap-dash (logs main-*.log).
