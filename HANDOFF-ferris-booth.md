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

## In progress
- `LGP_SOLVE_ALL=1 LGP_LANES=4 LGP_RESTART_LANES=3 pnpm run build:parks -- --force`
  (every park's recorded stall claims + path graph depend on the kiosk spot).
  DO NOT edit source in this worktree while it runs: attempts are fresh
  processes that read the tree.
- Then: add invariant (kiosk clear of the wheel's low drawn parts by
  WALKABLE_GAP; announce kiosk->mouth distance per seed), `pnpm run check`,
  `pnpm run test:procgen`, commit parks/, PR, preview + screenshot.
