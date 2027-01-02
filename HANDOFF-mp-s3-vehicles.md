# HANDOFF: two players, both children in one vehicle

Branch `mp/s3-vehicles`, from `origin/claude/magical-meitner-2l7h1y` at
`3e15a1549`. 2 Jan 2027. Part of `HANDOFF-multiplayer.md`; the list this
works from is "Still player one's" in `HANDOFF-mp-s2-join.md`, and the rides'
own shape is in `HANDOFF-mp-s2-rides.md`. The model is the session's own,
chosen by the workflow that started it: ask the session, it is not written
here. Pushed after every commit. No pull request: the Overseer merges it.

## Every item of this part (most-played first)

1. The rollercoaster, the log flume and any other big ride (`ThrillRide`):
   both children in one train.
2. The Skyride: both children in one train.
3. Both in one vehicle is one full picture from outside; one getting off
   while the other stays; the ride ending; a pause; nobody stuck.
4. A child who leaves the game on a ride is taken off it first.
5. The castle's giant slide: two at once, or one after the other with the
   second not stranded.
6. The castle lift and the ride lifts: two in the car stand in different
   spots.
7. A panel with her floor choices for each child at every lift (castle,
   hotel, ride lifts).
8. The hot air balloon: both in the basket; getting in and out; the jump and
   the parachute for each; the hop button's parachute face for player two.
9. The Rail Race: a second seat if it makes sense, else one at a time with
   the other told plainly.
10. A selfie from a ride's seat for either child in her half.

## State

Taken over on 2 Jan 2027 by a second engineer (the first was stopped without
warning and had not written this part; there was no unfinished-edits commit).
The working branch was merged in at `131205d71` (clean; `tsc`,
`typecheck:test` and the three test files below pass on the merge).

| # | item | state | where | tested |
|---|---|---|---|---|
| 1 | big rides, both in one train | built | `ThrillRide.sitBeside`, `rides/passenger.ts` | `vehiclesForBoth.test.ts` (3) |
| 2 | Skyride, both in one train | built | `Coaster.ts` | `vehiclesForBoth.test.ts` (2) |
| 3 | one picture from outside; one off, other stays; ride ends | built | `RideScreens.ts` (`outside`), `ThrillRide.together` | same tests; browser: see "Played" |
| 4 | a child who leaves the game on a ride | built | `World.releaseVisitor` (`letGo`) | `vehiclesForBoth.test.ts` |
| 5 | castle giant slide | one after the other (`mp/s2-castle`): the second waits on the platform and goes when it is free | `Building.ts` | `castleForEach.test.ts` |
| 6 | two in a lift car stand apart | castle: built (`LiftRideDeps.aside`). Ride lifts: each lift is one child's at a time | `liftRide.ts` | `castleForEach.test.ts` |
| 7 | a floor panel each at every lift | castle and ride lifts: her own plate (`ui/liftPlate.ts`); hotel: `mp/s2-hotel` | `Building.ts`, `RideLifts.ts` | `castleForEach.test.ts` |
| 8 | balloon: both in the basket, jump and parachute each, hop button's parachute face | built | `BalloonRide.ts`, `balloon/friend.ts`, `PlayerHalves.ts` | `vehiclesForBoth.test.ts` (2) |
| 9 | Rail Race | one at a time; the other is told "Your turn next!" on the platform | `RailRace.interactZones` | `ridesForEach.test.ts` |
| 10 | a selfie from a ride's seat, in her half | built | `childSelfie.ts` (`seatOf`), `Game.selfieInHalf` | not tested headless |

## Still player one's (precisely)

See the end of this file once "Played" is filled in; until then treat every
row above as built but not watched.
