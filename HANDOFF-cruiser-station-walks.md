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

## Fix (in progress)
- cruiserStation.ts: FLIGHTS_FOOT_Z (one owner of where a flight's ramp meets the ground), used by
  stationBuild.ts and the walk check.
- stationWalks.ts: walk check maps samples through StationFrame (drawn station) with the ground height;
  each walk = grid way to a run-in point straight out from the foot (her body a radius off the flight's
  foot line), then foot, then riser. Several run-in lengths tried. Pose refused if none fits (station.ts
  already moves to the next pose on a refusal; route.ts start-pose search filters the same way).
