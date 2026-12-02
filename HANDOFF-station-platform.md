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
- [ ] Invariant, proven red on main (numbers below)
- [ ] Fix
- [ ] check:solids red on a steep station before, green after (#792's seed-5 r20 park as a local fixture)
- [ ] validate:parks
- [ ] check / test:procgen / build
- [ ] PR, screenshots on qa-screenshots/station-platform/, preview link
