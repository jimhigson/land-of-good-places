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
- Crowd count unchanged on purpose (fewer children per m2).
- Planet: Jim added (19 Dec) "decrease the radius of the earth by 10%" -> GROUND_SPHERE_RADIUS 198
  (from 220). All 19 src readers derive from it (checked). Copies fixed: test/geo/types.test.ts
  (angles now derived from PLANET_RADIUS), scripts/check-walk-metric.mts. Don't copy the number:
  another engineer's horizon culling reads it from the owner.
- Fit estimate on R=198: rim ~141 m (lean ~45 deg), terrain edge ~165 m, all < 198 equator.

## Expected
Old parks: max edge 103-115 m, mean 84.6. New: mean ~103.6, max ~141.

## Status
- [ ] tsc
- [ ] one seed solved (LGP_SEEDS=0 build:parks --force)
- [x] balloon branch checked: only model commit 3e0fc6c29; placement not written and planned as runtime (no re-solve). Not included.
- [ ] full re-solve under lock
- [ ] validate:parks, test:procgen one seed
- [ ] headless boot before/after
- [ ] PR

## Finding: Rail Race station unplaceable (seed 5, 200/200 restarts)
`railRaceStation drew no legal candidate`: nearEdge band fell to 1.08-1.58 m, under
BOUNDARY_CLEARANCE 2.5 (shortfall 3.55 m at rim 134.7 m on R=198). Fix: station rim is an
angle round the planet (30 deg = old 110/220), `bandRimIsPlanet` exempts it from parkBandMax.
Now shortfall 1.85, nearEdge 2.79-3.29 (main: 2.80-3.30), band max 99 m.
