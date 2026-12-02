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

## Fix design (in progress)
1. The station IS the loop's start (plan 0, curve 0) — the pose the search chose for it.
2. Castle keep-out: castle padded footprint (the span's own definition) is illegal within
   KEEP m of track of the station. Departure: `clear` (distanceAlong, exact). Arrival:
   new generic `RouteBrief.finishes(track, length)` hook, asked of every fitting closer
   with the whole track (exact along-track), refusal = closer did not fit (search
   continues), NOT satisfies (which abandons the pose = the 36M-piece blow-up).
3. KEEP candidates: 21 (= WINDOW_FLAT + WINDOW_RAMP, stop untouched) vs 30 (+STATION_FLAT,
   whole boarding flat untouched). Measuring.

## Measurement harness
`scratchpad/cruiser-station/cruiser-draws.mts` + `lane.sh <variant> <seeds>`: hydrate the
checked-in park, run the cruiser builder's draws 0..5 on that layout under
`CRUISER_VARIANT` (scratch switch in procgen/world/coaster/route.ts — NOT to be committed):
C = main, P = main+post-hoc predicate, S = station-at-start+post-hoc, K21/K30 = mine,
L30 = straight-line keep-out both ends. Control: C draw 0 on seed 3 reproduces the
checked-in loop exactly (pose 4/62, 864 candidates, span 177-208.5, stop 5.01 m).

## Next
- Results table C vs P vs K30 (solve rate per draw, pieces) -> choose KEEP.
- Remove the variant switch; replace boot warning in `checkCoasterClearances`.
- `pnpm run build:parks` (re-solves the 9 rejected), check, test:procgen, build, PR,
  screenshots to qa-screenshots `cruiser-station/`, preview link + `/sky-cruiser`.
