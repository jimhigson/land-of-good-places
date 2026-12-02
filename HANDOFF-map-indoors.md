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

## Proved
- check:map-indoors green 12/12 on seed 5. Red: no-space-switch (bounds/pets/drawn/walk fail per case),
  wrong-door (12x "landed 3.000 m from the door spot"), no-walk (12x "walk ended 79-93 m from"),
  midwalk-program (pending). Logs in scratchpad run*-*.log.
- Invariant green 16/16 seeds. Red (throwaway worktree, diff in scratchpad inv-redproof.diff): castle
  way out moved into the facade -> "not clear ground" + "put-down moves her 0.750 m"; reptile wayOut
  null -> "no way out"; library 10 m back into the cella -> "cannot be walked to from the gate".
  Library only 4 m back (onto its steps) is NOT caught by the invariant: a legit standable spot;
  the browser check's 1 cm door pin is what catches a moved door.
- check:exits (NOT_DRIVEN key updated), park-map, hud-during-rides, castle, hotel, library,
  reptile-house, tap-spacing: all exit 0. tsc + typecheck:test exit 0.
- Preview https://pr-794-2453830-land-of-good-places.blockstack.workers.dev/hotel loaded headless, works;
  sent to main. Screenshots on qa-screenshots under map-indoors-789/ (1..9).

## CI
#796 (Install Chromium fix) merged; main merged into this branch at 7d418b95 (rerere off).

## Open question (do NOT change until the Overseer relays Jim's answer)
The castle's old indoor floor-plan map view was removed by this PR. Jim has been asked about it.

## CI cost
check:served-map-indoors on CI (SwiftShader): 16m19s; shard 12 18m26s of 30m (11m34s spare), run 46855620724.

## Gotcha
The session scratchpad is SHARED with sibling agents: a generic `pr-body.md` there was overwritten by the
#790 engineer and briefly clobbered #794's body (restored from GraphQL userContentEdits). Use unique names.

## Next
PR body with red/green evidence, mark ready (after CI green). Don't merge.

## Port
Dev server 5811 (pid in scratchpad vite5811.pid). Kill by PID.
