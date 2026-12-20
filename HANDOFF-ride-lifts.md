# HANDOFF — ride lifts (feat/ride-lifts)

Ticket (Jim, 19 Dec 2026): "rides will need a lift up where they have stairs to
get in, re-using lift code from before, but without multi-floors, ie floors all
in the same space." Wheelchair users (her, ~1 in 10 NPCs — `feat/wheelchair`)
take the lift; anyone may.

## Decisions

- **One lift machine**: `src/world/lift/Lift.ts` (abstract `Lift<Stop>`): phases,
  call, panel seam (`floors`/`go`/`panelState`/`call`), boarding, holding,
  letGo, step out, companion. `HotelLift`, the castle's `LiftRide` and
  `RideLift` extend it. Fixed in passing: the hotel's 'going' replayed the
  boarding glide from phaseT 0 (the step now has its own stepT).
- **RideLift** (`src/world/lift/RideLift.ts`, drawn by `src/art/models/rideLift.ts`,
  numbers in `src/world/lift/rideLiftDimensions.ts`): two stops in the park; a
  glass shaft, a car that climbs with her in it, sliding doors at each stop
  (doors open only once the car is there; shut before it moves). Shaft = one
  filled 'box' solid (nobody is inside on foot; she is glided in/out), stand
  spots 1.1 m out of each door. `carry(to, done)` = autopilot.
- **RideLifts** (`src/world/lift/RideLifts.ts`): registry in World; Game makes
  one LiftPanel per lift + an input claim each. `byLift` +
  `TapNavigator.byLift` hook: for a wheelchair user, a walk between a deck and
  the ground goes to the lift door, rides, walks on. Off the Skyride a
  wheelchair user is walked to the exit lift and carried down
  (`Game.walkOffTheCruiser`).
- **Skyride**: one lift per platform off its far (−Z) end, x ±3.3
  (`STATION_LIFT_X`), top door onto the deck through a railing gap
  (cruiser_station_build.py reads STATION_LIFT_X + door width), bottom door
  facing away along the track. Built in Coaster (before pylons).
- **Rail Race**: one lift on the first flight's side (+X), beside the top
  landing (`STATION_LIFT_ACROSS/ALONG` 5.25/−3.34), top door onto the top
  landing through a railing gap (rail_race_station_build.py). Built in World
  after the world phase (`railRaceLiftSite()`), inside the station's plot.
- **Wheelchair question**: `Player.usesWheelchair` (#974, rebased onto it);
  every lift sets `player.ridesInChair = player.usesWheelchair` after
  `beginRide`, in `lift/Lift.ts`.
- **Foot**: `rideLiftFootY` (RideLift.ts) is the one owner — lawnOffLevel over
  the footprint, along the up. Corner world-y max floated the Skyride's lifts
  0.56 m on the default park.

## Placement commits (need a re-solve; combined re-solve is feat/park-bigger's)
- `543b0dba9` Skyride: STATION_AREAS + bend loop + walks keep off the lifts.
- `eb3d059ad` Rail Race: plot radius includes the lift (8.92 vs 6.57 m), so
  STATION_EDGE_REACH 12.3 -> 15.1 (band 2.79-3.29 m). Bridge 2.8 m longer.
  Existing park files place the tower 2.8 m further in than their plot until
  re-solved.

## Status
- [x] shared Lift; hotel + castle on it
- [x] RideLift + geometry + collider; RideLifts; panels; zones; tap routing
- [x] Skyride + Rail Race lifts and placement commits
- [x] check:exits ride-lift section (rides each both ways + let go; solid-shaft control)
- [x] regenerated glbs committed
- [x] tsc 0, check:hotel 0; check:flat-primitives fixed (#974's chair lines + lift-local heights, flat-ok)
- [x] lift model coplanar pairs: 4 -> 0 (scratch sweep over both rises, car + doors posed)
- [x] Rail Race station segmentAlongGround before standing (bridge 10.15 m > 9.38 m warp max)
- [ ] check:exits lifts: Rail Race top stand spot "inside rail race station" (probing)
- [ ] seed 0 validate (checked-in park, 19 Dec): rejected — placement clauses (expected,
      re-solve), Skyride exit lift blocks path-end->stairs walk (re-solve),
      Rail Race "lift stands inside the station" (probing), coplanar x17 (model fixed; re-sweep)
- [ ] prove one seed by re-solve (LGP_SEEDS=0 build:parks), do not commit parks/
- [ ] headless screenshots (car bottom + top); PR
