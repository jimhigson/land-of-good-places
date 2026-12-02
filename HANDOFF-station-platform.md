# HANDOFF — station platform walks where it is drawn (#805)

Branch `fix/station-leaned-platform`, worktree `.claude/worktrees/station-platform`.
Engineer, reporting to the Overseer ("main"). Dev-server port **5881** (--strictPort).
Scratch: `scratchpad/station-platform/` (session scratchpad), never the root.

## The defect (measured, issue #805)

`Station.asPlatform` answered one flat `surfaceY` (ground at the stand point +
0.34) while the deck, the bench and its collider lean with the planet. On
main's 16 parks the seat stands 0.11–0.81 m over the walk surface (designed
0.47) and the walk surface is 0.10–0.75 m off the drawn deck at a platform end.
Probe: `scratchpad/station-platform/probe.mts` (run with
`LGP_SEED=n node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs <probe>`).

## Plan / decisions

- Fix: `Station.surfaceYAt(x, z)` = the drawn deck's top plane in the station's
  own frame (closed form, the bridges' `tangentY`); `covers` = the drawn top
  face's footprint (project the column's deck point into the frame). The bench
  collider is already radius-topped (`solidInFrame`), so it leans with the deck.
- Readers to move onto it: `ParkTrain.nearLine` (`onPlatform`), `ParkTrain.alight`
  (`endRide` y), `Station.interactZone` y, `check-solids.mts` platform filters.
- Mesh tags via `userData.stationPart` (not names: names would change
  `coplanar-baseline.mts` keys).
- Invariant in `test/procgen/invariants.ts`: walk surface vs drawn deck over a
  grid, not past its edges, and seat (drawn + collider) over the walk surface
  vs the drawn seat-over-deck height.

## Status

- [x] Issue #805 filed, number sent to main.
- [x] Invariant, proven red on main + tags (commit 73f4061f): **16 of 16 seeds red**.
  seed 13: Bluebell Halt seat -0.07 m over the walk surface at (-76.2, 20.0), deck
  walk surface 0.65 m over the boards at (-76.7, 18.8); Sunny Side seat 0.70, deck
  0.42 m under the boards. seed 4: Bluebell seat -0.17 at (67.1, 11.8), solid -0.12.
  Worst deck gap per seed 0.45–0.65 m. Log: scratchpad/station-platform/red-all.log
- [x] Fix (commit 78e4ce99): Station.surfaceYAt + drawn covers; ParkTrain.nearLine;
  check-solids bench clause uses station.surfaceYAt.
- [x] check:solids red on a steep station before, green after — seed 4 (checked-in,
  main) is red before: "station bench at (66.1, 11.5), 270° at 0.05 m: 0.28 m into it"
  (scratchpad/station-platform/solids-4-before.log). After: "check:solids OK", exit 0.
- [x] Invariant green on all 16 after the fix (worst deck 0.011 m — the stripe's 1 cm —
  seat 0.000 drawn / 0.009 solid). Seed 15 needed places under the standing train
  excluded (commit b60b13e7): a carriage swings 0.15 m in over Sunny Side's stripe on
  the curve; she stands on the carriage there. Pre-existing train/platform clearance,
  not this fix's.
- [x] Screenshots on qa-screenshots/station-platform/ (93eb9832): feet 0.000 m off the
  boards after at all three spots. Dev server killed.
- Before screenshots (main code, dev server 5881): scratchpad/station-platform/shots/*-before.png,
  she floats +0.57 m (seed 4 Sunny open end), +0.46 (seed 4 Bluebell by bench), +0.62 (seed 13 Bluebell).
- [ ] validate:parks
- [ ] check / test:procgen / build
- [ ] PR, screenshots on qa-screenshots/station-platform/, preview link
