# Handoff: map works indoors (#789)

Branch `feat/map-indoors-789`, worktree `.claude/worktrees/map-indoors`, draft PR #794.

## Done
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
- `scripts/check-map-indoors.mts` + `check:map-indoors` / `check:served-map-indoors`, in
  `check:shard-12`; `CHECK_MAP_INDOORS_URL` in with-dev-server. Green locally on seed 5:
  12 of 12 spaces, landed 0.000 m off the door, arrived 0.31-0.36 m from the gate,
  0 programs made. Red proofs: `MAP_INDOORS_PROVE=no-space-switch|wrong-door|no-walk`.
- Procgen invariant `everyBuildingsWayOutIsUsable` (test/procgen/invariants.ts): green seed 5.

## CI
Shards 2-14 red fleet-wide at "Install Chromium" (dpkg libasound2 from cache). NOT ours —
another engineer owns `fix/ci-install-chromium`. Once it merges: merge main into this branch.

## Next
1. Preview link -> SendMessage main (Jim wants early feedback). Preview gated on Parks only.
2. Invariant on all 16 seeds; prove it red (mutate a wayOut into a collider), revert.
3. Screenshots -> `qa-screenshots` branch under `map-indoors-789/`. PR body, ready.

## Port
Dev server 5811 (pid in scratchpad vite5811.pid). Kill by PID.
