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

## Fitted to the parks as they stand (25 Dec 2026)
- Placement rules are main's again: the Rail Race's bridge is drawn 15.1 m by its
  GLB and scaled to the parks' 12.3 m (`stationFitMatrix`); the shaft is 1.1 m
  half-wide so the Skyride's cars pass it (>= 0.26 m, deck keeps 0.2).
- One new rule: `walkOffTheStation` keeps the Skyride's paved walks off its lifts.
- The four parks that rule refused (3, 8, 9, 14) went with the cut to eight (#1061); no park is solved again here.

## Who takes them
- `RideLifts.byLift`: tap on a deck, a car, the stairs, or the map's ride picture.
  `RideLifts.onTrip` keeps `Selection`'s pending press through the lift.
- The crowd: `RideLift.takeGuest`, driven by `CruiserRiders` ('inLift'). Nobody in
  the crowd goes up to the Rail Race's platform.
- Links: `/skyride-lift`, `/rail-race-lift`, with `?wheelchair=1`.

## Status (25 Dec 2026)
- Done and watched running on park 5; main is merged in, with the eight parks and the picnic area (nearest to a lift: 9.6 m, park 1).
- `validate:parks` accepts all eight parks at `90476413c`, with #1062, #1064 and #1065 merged in. The PR stays a draft until it is released.
