# Handoff: ferris kiosk beside the wheel (fix/ferris-booth)

Jim, 16 Dec 2026: "the entrance booth for the space ferris wheel should be right
up next to it, not a few meters away".

## Done (commit b4b1e3b5a)
- `src/minigames/ferrisWheel/wheelPlan.ts`: the wheel's ground plan (deck, feet,
  yaw, local<->world), data only. `wheelProp.ts` builds from it.
- `stallPlacement.ts` `ferrisKiosk()`: nearest-first ring search round the deck's
  mouth, kiosk side as before (so `procgen/world/ferrisExit.ts` stays opposite).
  Body a WALKABLE_GAP off deck + base rect, off the doormat->mouth lane, stand
  clear, path lead (DOORMAT_LEAD, moved to src/core/constants.ts) clear of the
  wheel and walkable from the lane. Fallback: the old 5 m-beside-doormat spot.
- Result: 14 seeds ~1.3 m from the wheel. Seeds 3 and 11: the camera-facing
  counter looks INTO the wheel, so the head-on path lead would run under it;
  the search backs off to ~5 m from the feet (only ~1.4 m closer than before).

## Done since
- Invariant `theFerrisKioskStandsBesideTheWheel` in test/procgen/invariants.ts
  (b3ad96202). Seed 5: 1.61 m from the wheel, walk 2.22 m clear. Control
  (kiosk forced onto the deck mouth): red, -0.66 m / -1.57 m.
- `build:parks -- --from-recorded` (a4b5eb6e1): try each seed's manifest
  restart first; only a seed rejected there is searched from restart 0.
  Coordinator's order: keep the recorded restarts, don't hand Jim 16 new parks.
- Stale comments fixed (60f4f6c4d).

## In progress
- Run 1 (node PID 37685) died: seed 0's probe at restart 4 passed the 1800 s
  wall-clock limit with load average ~40 (three agents' park builds on 14
  cores). Nothing written.
- Run 2: `LGP_PARK_TIMEOUT_MS=7200000 LGP_SOLVE_ALL=1 LGP_LANES=4 LGP_RESTART_LANES=1 pnpm run build:parks -- --force --from-recorded`
  (node PID 49807, log /private/tmp/claude-501/s/721454580087/scratchpad/ferris-booth/build-parks-recorded2.log).
  Each finished seed is written to parks/ at once; if it dies, re-run the
  unfinished seeds only with LGP_SEEDS=...
  DO NOT edit src/, procgen/, scripts/ or test/procgen/ while it runs.
  Recorded restarts: 0:4 1:5 2:16 3:2 4:0 5:7 6:4 7:4 8:1 9:1 10:4 11:2 12:8 13:3 14:0 15:32.
  The earlier from-0 run rejected seed 3 at restart 2 (poi.stranded).
- Then: commit parks/, `pnpm run check`, `pnpm run test:procgen`, PR,
  preview + `/spawn` screenshot. Report which seeds needed a fresh search.
