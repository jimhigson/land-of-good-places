# HANDOFF — ride lifts (feat/ride-lifts)

Ticket (Jim, 19 Dec 2026): "rides will need a lift up where they have stairs to
get in, re-using lift code from before, but without multi-floors, ie floors all
in the same space." Wheelchair users (her, ~1 in 10 NPCs — `feat/wheelchair`)
take the lift; anyone may.

## Decisions

- **One lift machine**: `src/world/lift/Lift.ts` (abstract `Lift<Stop>`): phases,
  call, panel seam (`floors`/`go`/`panelState`/`call`), boarding, holding,
  letGo, step out, companion. `HotelLift`, the castle's `LiftRide` and the new
  `RideLift` extend it and say only their stops, doors, steps and travel
  (portal vs a car that climbs). Fixes in passing: the hotel's 'going' replayed
  the boarding glide from phaseT 0 (now the step is held, stepT).
- **RideLift** (`src/world/lift/RideLift.ts`): two stops in the park; a glass
  shaft, a car that really rises with her in it, sliding doors at each stop.
  Built from primitives (architecture, not a character). The shaft is one
  filled box collider: she is only ever *glided* in and out by the ride, so
  nobody can be inside it on foot (no trap); stand spots are a body clear.
- **Skyride**: one lift per platform at the platforms' far (−Z) end, top door
  onto the deck through a gap in the far-end railing (Blender: cruiser_station_build.py),
  bottom door facing away along the track. Mirrored on the exit.
- **Rail Race**: TBD (see below).
- **Wheelchair question**: stubbed in ONE place, `src/world/lift/wheelchair.ts`
  (`usesWheelchair(player)` reads `Player.usesWheelchair` when present — the
  name `feat/wheelchair`'s HANDOFF promises). Rebase onto it when it lands.

## Status
- [x] shared Lift; hotel + castle on it
- [ ] RideLift + geometry + colliders
- [ ] Skyride placement (+ railing gap, planner areas) — separate commit
- [ ] Rail Race placement — separate commit
- [ ] panel + interact zones in Game/World
- [ ] tap-to-walk via lift for wheelchair
- [ ] check:exits ride-lift section; check:hotel
- [ ] headless screenshots; PR
