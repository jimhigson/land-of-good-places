# Handoff: map works indoors (#789)

Branch `feat/map-indoors-789`, worktree `.claude/worktrees/map-indoors`, draft PR #794.

## Done (commit dd27667b)
- `src/world/wayOut.ts`: `WayOut` + `LeavableBuilding { wayOut(); leaveNow(then) }`.
- Castle/Hotel(+HotelInterior)/Library/ReptileHouse: `wayOut()` is the one owner of the
  exit spot; their door exits now teleport to it. `leaveNow(then)` = the door's own
  `spaces.changeTo(() => { <door midpoint>; then(); })`.
- `World.buildingOf(space)` dispatches space -> building (same dispatch as `openAreaOf`).
- `ParkMap`: indoor castle floor-plan mode deleted; one park view. `pickAt` decides first
  (attraction thunk / reachable / refuse), then from indoors calls `leaveBuilding(go)`.
  Reachability asked against `GARDEN_PLAY_BOUNDARY` (indoors bounds are the room's).
  `clientPointOf(x,z)` exposed for checks. Marker drawn at `whereInPark()`.
- `Game`: `attractionNear` (thunk), `whereInPark`, `leaveBuilding` (invalidates zone cache).
- Verified locally: /hotel?seed=5, M, click gate -> out of hotel door, walked to gate, all
  interiors detached.

## Next
1. Preview link -> SendMessage main (Jim wants early feedback).
2. Checks: served browser check (every building, canonical seed, `?clock=` stepping) +
   procgen invariant (every building's wayOut standable & reaches the park, every seed).
3. Prove red (skip the space switch), add to `check` chain (new shard?), PR write-up.

## Port
Dev server 5811 (pid in scratchpad vite5811.pid). Kill by PID.
