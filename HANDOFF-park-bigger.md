# HANDOFF: park 50% bigger (feat/park-bigger)

Jim, 19 Dec 2026: "the park is getting quite crowded, increase the total park area by 50%."

## Decision
- Owner: `PARK_GROWTH` in `src/core/constants.ts` (not `PARK_AREA_MULTIPLIER`: growing
  area against a pinned gate swells the outline; PARK_GROWTH moves gate + outline together).
  New `PARK_ROOM_GROWTH = sqrt(1.5)`; `PARK_GROWTH = 1.0416 * PARK_ROOM_GROWTH`.
- Band **rims** grow by PARK_ROOM_GROWTH via `parkBandMax` (manifest + Rail Race station
  shortfall). Minimums don't: relaxation only, `near` relations unchanged.
- Counts round the edge scale: wall pillars (28 -> 34), treeline (540 -> 661).
- Bush candidates scale with area (4200 -> 6300), keeps density floor honest.
- Entrance stop now `ENTRANCE_WALL_RADIUS - 10.6` (was bare 52).
- Crowd count unchanged on purpose (fewer children per m2). Planet stays 220 m.

## Expected
Old parks: max edge 103-115 m, mean 84.6. New: mean ~103.6, max ~141.

## Status
- [ ] tsc
- [ ] one seed solved (LGP_SEEDS=0 build:parks --force)
- [ ] balloon branch checked
- [ ] full re-solve under lock
- [ ] validate:parks, test:procgen one seed
- [ ] headless boot before/after
- [ ] PR
