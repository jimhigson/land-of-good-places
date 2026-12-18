# Handoff: Skyride station walks clip their own stairs (fix/cruiser-station-walks, off feat/combined-layout bcb73d3ea)

Ask (coordinator, 18 Dec): walks from the path's end to each staircase clip the stairs ("a walk between
the end of the Sky Cruiser's path and its stairs is blocked ... (sky cruiser stairs)"): commonest
rejection on the combined branch (seed 5: 4 of 11 restarts; also 2-r4, 1-r7, 0-r0). Give each walk a
straight run-in square to the flight, a child's radius off it, decided at placement (refuse the pose if
none fits). Prove on attempts6/{5-r2,5-r3,5-r7,2-r4}.json: new walks clear, old walks (control) blocked.
Load rules: one process under `lockf <scratchpad>/park-solve-rr.lock nice -n 10`; no browsers/dev servers.

## Root cause (measured on 5-r2 hydrated, scratch/walk-map.mts, foot-probe.mts, bend-probe.mts)
Two misses in the planner's model of its own station (`walkOffTheStation`, stationWalks.ts):
1. The lower flight is solid as a ramp whose foot is one tread (0.42 m) before the first riser
   (stationBuild.ts `footZ: FLIGHTS_Z0 - STATION_STAIR_TREAD`); the planner's staircase box starts at
   FLIGHTS_Z0. So the 0.42 m in front of each flight was invisible to it.
2. The planner maps walks into the station's FLAT frame (`stationFromWorld`); the built station leans
   with the planet and is bent about its middle (`StationFrame`, stationFrame.ts — already the one owner,
   used by stairFootRefusal and the paving). Drawn vs flat: up to 0.42 m (5-r2, 64.7 m out), 0.40 m (2-r4),
   0.12 m (5-r3, 5-r7). The ramp's foot is drawn at station z 2.37-2.45, not 2.58.
Plus the walk's last grid leg reaches the foot at the station's yaw off the grid (18 deg on 5-r2), so it
runs across the front of the flight.
Note: the acceptance invariant (skyCruiserBoardsFromItsStation) measures each walk up to the stored FOOT
(STATION_FOOT, 0.9 m before the riser) and skips within PLAYER_RADIUS of it. walks.mts (combined agent's
trace) measures up to the RISER instead, so it flags the ramp's own foot patch on any walk.

## Fix (5ca3f131a + bc5212d28, pushed)
- cruiserStation.ts: FLIGHTS_FOOT_Z (one owner of where a flight's ramp meets the ground), read by
  stationBuild.ts and the walk check.
- stationWalks.ts: `StationGround` {frame: StationFrame, base, groundAt}; the walk check maps each sample
  through StationFrame at the ground's height (`whereInStation`), keeps off flights from FLIGHTS_FOOT_Z,
  pad = kidRadius + DRAWN_AGREEMENT (2 cm; measured disagreement < 5 mm). Each walk = grid way to a run-in
  point straight out from the foot (FLIGHTS_FOOT_Z - 2r - more, more in RUN_IN_MORE [0,.5,1,2,3]), drawn
  at the base, then foot, then riser. No walk -> pose refused (station.ts tries the next; route.ts
  start-pose search filters the same way). Callers pass `stationGround(pose, base, groundAt)`.
- Stored walk layout unchanged ([..., foot, riser]; Coaster.stationApproaches draws the last two).

## Proof (scratch/walks-proof.mts, LGP_PARK_FILE=attempts6/<f>.json; logs scratchpad walks-proof2-*.log)
Invariant's own walk rule (legs to the stored foot, skip within PLAYER_RADIUS of it, column r x KID_HEIGHT):
| file | CONTROL old walks blocked | NEW walks blocked | model sweep misses new / CONTROL old |
| 5-r2 | 4 of 462 (8.7,-67.0 stairs = attempt's msg) | 0 of 452 | 0 / 217 |
| 5-r3 | 12 of 461 (-30.4,-13.3 = msg) | 0 of 475 | 0 / 166 |
| 5-r7 | 9 of 434 (25.7,-22.2 = msg) | 0 of 440 | 0 / 166 |
| 2-r4 | 14 of 469 (53.2,-27.0 = msg) | 0 of 506 | 0 / 183 |
Model sweep: 43,084 spots every 0.1 m round the station, feet excluded; "miss" = check says clear, built
station (its own colliders) blocks. Before the 2 cm: 0/1/3/2 misses, all < 5 mm deep.
New walks planned with `clear` = world minus the station's own solids (later scenery included: stricter).
tsc + typecheck:test pass. test:procgen NOT run (generator change -> re-solve; forbidden by load rules).
No new invariant: skyCruiserBoardsFromItsStation already measures this; a run-in-shape invariant would
reject parks already accepted with walks that are clear.

## Cost (670b45228): start-pose search, seeds 0-3 x 3 layouts (scratchpad start-poses.mts / .sh)
Walks are checked from the station end back (same verdict; a refused way stops at its last leg).
Before (bcb73d3ea): 500-984 stops, 1.1-2.7 s. After: 650-1152 stops, 0.8-2.6 s (seed 0 L0 818 / 2.09 s ->
1152 / 1.59 s). An intermediate version without the reversed order took 3.2-9.2 s. The proof above was
re-run at 670b45228: identical. More stops offered = the run-in gives more of them a legal walk.
