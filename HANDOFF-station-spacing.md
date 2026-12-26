# Stations well apart (fix/station-spacing)

Jim, 26 Dec 2026: two stations far too close together; a new rule for the least distance apart.

- **Rule:** `stationSpread` in `src/world/train/clearance.ts`: two thirds of an even spread along the loop (a third of it for two stations), never under 45 m, and 40 m in a straight line. 1 or more keeps it.
- **Placing:** `procgen/world/train/stations.ts` chooses all the stations together over the whole loop. `route.ts` passes over a loop with no room for them. If no places keep the rule it takes the furthest apart and warns.
- **Invariant:** `stationsStandWellApart`.
- **Park 5:** `scripts/move-station.mts` moved Sunny Side only (header says how). Whichever of this and `feat/planetarium` merges second runs its own script on the other's park 5, then `validate:parks`, then `LGP_SEEDS=5 pnpm run build:parks`. Validate first: `build:parks` solves a rejected park again and overwrites it.
