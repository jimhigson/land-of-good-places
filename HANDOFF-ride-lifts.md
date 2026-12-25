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
- Validated on all 16 files: **3, 8, 9, 14 must be re-solved** (their paved walk
  to the exit stairs runs through the exit lift; no clear re-route in the park as
  it stands). The other 12 are accepted, or were after code-only fixes (flowers
  keep off lift doors, jamb feet vs kerb, exit lift down-only).

## Who takes them
- `RideLifts.byLift`: tap on a deck, a car, the stairs, or the map's ride picture.
  `RideLifts.onTrip` keeps `Selection`'s pending press through the lift.
- The crowd: `RideLift.takeGuest`, driven by `CruiserRiders` ('inLift'). Nobody in
  the crowd goes up to the Rail Race's platform.
- Links: `/skyride-lift`, `/rail-race-lift`, with `?wheelchair=1`.

## Status
- [x] shared Lift; hotel + castle on it
- [x] RideLift + geometry + collider; RideLifts; panels; zones; tap routing
- [x] Skyride + Rail Race lifts and placement commits
- [x] check:exits ride-lift section (rides each both ways + let go; solid-shaft control)
- [x] regenerated glbs committed
- [x] tsc 0, check:hotel 0; check:flat-primitives fixed (#974's chair lines + lift-local heights, flat-ok)
- [x] lift model coplanar pairs: 4 -> 0 (scratch sweep over both rises, car + doors posed)
- [x] Rail Race station segmentAlongGround before standing (bridge 10.15 m > 9.38 m warp max)
- [x] Rail Race lift yaw: turned by a ground-level point (the sill 8.5 m up a leaning frame
      slid ~2 m outwards and turned the lift into its tower). check:exits lifts 0 after.
- [x] #974 flat-bed cart coplanar: fixed on main by #977 (ce219d26a); rebased onto it and
      this branch's duplicate dropped (cart.ts is main's).
- [x] lift floor a kerb (RIDE_LIFT_FLOOR_OVER_LAWN 0.04) over the lawn: fresh seed 0 restart 3
      was rejected only by coplanar car-floor/terrain seams.
- [x] seed 0 attempt on the checked-in park after these: only placement clauses remain
      (Rail Race path end -1.99 m; Skyride 2.25 m off its plot, exit lift on the path-end walk).
- [x] fresh seed 0 restart 0 "the Rail Race's lift stands inside the Rail Race station":
      cause (by reasoning, probe to confirm) — the lift stood on the world-y COLUMN under its
      site's (x, z); the station's verticals are the planet's, 16 deg off the column 60 m out,
      so a foot 1 m off the station's base slid 0.27 m sideways. Fix `ac3b651b9`: the site
      gives drawn points (middle, towards); `rideLiftFoot` follows the planet's up through
      the middle to the lawn; yaw measured in the lift's own tilted frame. The Skyride's
      sites are drawn through its StationFrame now (they were its flat plan).
- [ ] bundle4.sh (queued on the shared lock): tsc; fresh seed 0 r0 attempt (before/after
      control for the intruder); probe r0 (old column foot vs new radial foot, station-local);
      check:exits lifts; `LGP_SEEDS=0 build-parks --from-recorded` (50 min watchdog), then
      parks/ restored (copy of any solved 0.json in scratchpad/ride-lifts/solved). Results:
      scratchpad/rl-results5.txt.
- [ ] prove seed 0 by re-solve — do NOT commit parks/. First attempt (before the rebase)
      killed after 6 restarts (0,2,4 hit the station clause; 3 only the lift-floor coplanar)
- PR #980 (draft) open; rebased onto 70404b7ef (#967, #976), clean, head pushed.
- CI on 9acfa0aaa (main #977 passes all of these): most reds are the stale parks (station off
  its plot 2-2.8 m, Rail Race path ends 2 m behind the stairs, parks not accepted, route.unreachable
  1/2/9, path paving under a Skyride lift on seed 3, flowers by a lift's tap target). Mine, fixed:
  - collider-fit `top|the Skyride's * lift` 0.11/0.14 m: the box enclosed the roof's ball. Ball is
    its own hull now (`7058690b7`).
  - render-budget park 497/437, rail race 1355/1257 draws: the lift was ~57 draws. Baked to 15
    (`5f8d7a5ae`: frame + car via style/bake.ts, panes one glass mesh).
  - Sky Cruiser car through the exit lift (seed 3): the station planner now refuses a pose whose
    lift is within PLAYER_RADIUS of the car's envelope (`StationRoute.envelopeGap`) — placement.
- CI on fb550afd8: collider-fit now passes; render-budget park 443/437 (was 497), rail race
  1206/1257 (passes). Leaves instanced (`e0b55171f`): 15 -> 9 draws a lift, expect park ~425.
  Local bundle: tsc 0, fresh seed 0 r0 attempt 0 (the intruder fix holds), probe 0.
  Mine, NOT yet understood:
  - swept bus + shard 6 check:prebuilt-park: ROOT CAUSE FOUND. Both solve seed 5 at its recorded
    restart 20 (no park file for the swept-bus child; the prebuilt probe re-solves), and the new
    cruiser lift refusal leaves no legal station pose there: `NoRoomForCruiserStation` from
    planCruiserStation (station.ts:125). A fresh solve treats it as a plain Error and restarts, so
    the generator backtracks; seed 5 just needs its re-solve. Seed 0 re-solved and accepted (r7).
  - map-indoors great hall 0.497 m: fixed on main by #981 (a frozen crowd child at the door).
  - shard 7 layout-rung: MACHINERY_SEED 14 no longer reaches decision zero (40 refusals, 22 rung-1,
    18 rung-2, 11 restarts). A fresh-solve test: the bigger Rail Race plot changed the search. The
    file's own remedy is to swap the seed, measured on the combined layout (park-bigger's).
  - check:map-indoors (shard 12): castle great hall exit lands 0.497 m off the door spot (main 0.002).
  - shard 6: "she set off within 2 frames of every tap; late: mall, 19 m" (tap latency).
  - shard 7 check:layout-rung: no decision zero under LGP_LAYOUT_REFUSE=hotel:40 (11 restarts) —
    likely the bigger Rail Race plot making layouts restart (procgen shard 3 shows
    "railRaceStation drew no legal candidate").
- [x] screenshots seed 5, wheelchair: skyride5-1..4, railrace5-1..4 in scratchpad/ride-lifts; both ride end to end
- [ ] delete scripts/_probe-*.mts (untracked scratch), PR

## State at b7ec444a5 (20 Dec, 07:50)
- Rebased on main d6634c845 (#981). Pushed.
- Draws: 7 a lift (roof ball baked in, `Physics.solidPart` keeps it its own solid; leaves
  instanced, no shadow). Park 437/437 (main 426): passes with no margin. Further cuts if wanted:
  the car's shadow, the leaves' ink.
- Shard 3 is check:exits alone (its 14 steps moved to 14): 3 17m56s, 14 10m03s, exits OK.
- Green that was red: collider-fit, render-budget, map-indoors (#981), shard 3.
- Seed 0 re-solved and accepted (r7, 146 measures); parks/ not committed.
- Remaining reds, all needing the combined re-solve (feat/park-bigger): Parks N, procgen
  stale clauses, every-seed-builds (1, 2, 9), coplanar seed 3, swept-bus + prebuilt-park (seed 5
  r20 has no legal cruiser station under the lift refusal). Plus layout-rung's MACHINERY_SEED 14
  (fresh solve, needs re-picking on the combined layout). No preview (gated on Parks).
