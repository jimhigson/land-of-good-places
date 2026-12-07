# HANDOFF: visible holes and flicker (audit follow-up)

Branch `fix/visible-holes-flicker`, worktree `.claude/worktrees/visible-holes`, from origin/main 0ef33c53.
Overseer asked for one PR fixing the 7 visible defects from the shell audit (seed 5). Do NOT touch
`src/world/train/bridges.ts` (bridge is being rebuilt in Blender elsewhere). Do not merge: visible, waits for Jim.

Audit data/scripts (never commit): `/private/tmp/claude-501/-Users-jim-dev-landOfGoodPlaces/63860b08-4a9b-4597-b7cf-7b1677887a9f/scratchpad/audit-shells/`
(`see.py`, `see_verify.py`, `scripts-copy/diag-tmp-audit-export.mts` + `diag-tmp-audit-glbhook.mjs`).

## Status
- [x] 1 fountain basin: closed solid via `revolvedSolid` (shapes.ts), d29ee90c
- [x] 2 dodgems kerb: closed ring, d29ee90c. NOTE: grass still visible under the bumper pads: real 15 cm gap,
  pads float at deck+0.025 outside the kerb. Not a hole; report for Jim's call.
- [x] 3 reptile panes: closed 3 cm discs, rebuilt headless, manifest + renders, daa8bd21
- [x] 4 castle banners: 3 cm closed slab, 2cfcc3cd
- [x] 5 hotel suite TV see-through: not visible, left alone
- [x] 6 hotel room wall corners coplanar: not visible, left alone
- [x] 7 castle porch butts deck; deck alcove floor has a hole = car floor outline (read off mesh); stones no bite. a31723e3
- [x] before/after screenshots (vh/before, vh/after, vh/cmp-*.png), measurements, controls
- [x] rebased on 676cba47 (CLAUDE.md only)
- [x] check EXIT 0 (Node 26.14.0, second run), test:procgen 2418/2418 passed, build EXIT 0 (on a5a411a6)
- [x] rebased on f1732f3e (#870, hotel only, no shared files); tsc + typecheck:test 0
- [x] PR #890 opened at b46028fe
- [ ] CI green on head; preview URL; report to Overseer

## Findings

Eye check (before shots in scratchpad `vh/before/`, custom-camera renders in `vh/rc/`), dev server :5917:
- 1 fountain: VISIBLE. Tan sliver under the far rim, lighter band in the water by the far wall.
- 2 dodgems: VISIBLE. Green grass band between the purple floor and the barrier pads, far side.
- 3 reptile portholes: VISIBLE. Some portholes show an empty ring with no yellow pane from behind/oblique.
- 4 castle banners: VISIBLE but subtle. Near (S/E) walls are low from the game camera; the banners rise above
  them and are culled from behind, so you see the floor where the cloth hangs. Double-sided test shows the back.
  Fix: closed thin slab.
- 5 hotel TV: NOT see-through by eye. The screen prism is inside-out (extrude_outline + recalc=False) but closed,
  so it renders as an inset screen; `interior.ts` nudges it +0.09. Leave it; report as side finding
  (door-plaque, lift-dial-face built the same way).
- 6 hotel walls: NOT visible. Coplanar pairs are same material, same normal, untextured: identical pixels.
  Breakfast SE corner zoom shows a clean corner. Leave it.
- 7 castle: porch mat x deck VISIBLE (horizontal stripes at the doorway, `porch-crop-b.png`); lift car floor x
  deck VISIBLE (car's wood floor shows as deck flagstones/specks when doors open, `lift*-crop.png`); window
  stones VISIBLE from the sky cruiser (stipple stripes on sill and jambs, `castle-ext-stones-*.png`).

Tools: `vh/shoot.mjs` (deep-link screenshots, `keys` support), `vh/rendercam.mjs` (render live scene from a
custom camera aimed at a named mesh; `gameDir` = along the game camera).

## Measurements (seed 5; audit export + see.py, before = audit-shells/s5 from 0ef33c53, after = vh/s5_after)
See-through (iso m2 / worst m2 / dirs):
- fountain 2.31 / 4.43 / 25 of 25 -> 0 / 0 / 0
- dodgems:ride 0.72 / 3.36 / 25 -> 0 / 0 / 0
- reptile-house-outside 0.13 / 1.20 / 22 -> 0 / 0 / 0
- castle-banner-0 0.55 / 1.65 / 8 of 9 -> 0; castle-banner-1 1.94 / 3.77 / 7 of 9 -> 0
- hotel.tv 0.66 / 0.76 unchanged (not fixed, closed inside-out prism, not visible); lift-alcove 0.15 (lift-dial-face, same kind)
Coplanar (diag-tmp-vh-coplanar, seed 5): 411 pairs -> 405. Gone: porch x deck-0 8.325, car floor x deck-0/1/2 5.288 each,
stones x wall-upper 1.577, stones x wall-window 1.079. Banner at 3 cm made 2 new 'near' pairs with paintings (5 mm) -> 2 cm.
check:coplanar: 6 BASELINE LOOSE, deleted; then clean, 180 seams none new.
Controls: porch mutation (matFrom = -2.1) -> check:coplanar exit 1 "NEW ... interior-porch-mat 8.325 m2 fighting at 1.3e-8 m".
Banner back to PlaneGeometry -> see.py 0.55/1.65 and 1.94/3.77 again. Both reverted.
Side note: CLAUDE.md now says side-found bugs get an issue, not a fix. Dodgems pad gap = candidate issue.

## Full check, first run (Node 26): EXIT 1 at check:collider-fit
- `WORSE place|dodgems barrier: median 0.414 m, baseline 0.25` — the closed kerb grew an inside face that the
  instrument's side rays (inner perimeter of each barrier segment) now meet. Seed 8 detail: main median 0.261.
- `BASELINE LOOSE side|fountain rim` (now 0: the basin's inner wall exists, fit reads a shape not a lean) and
  `side|dodgems barrier 0.486 vs 0.51` — re-take with `--print-baseline` once nothing is worse.
- Response: dodgems floor + kerb + skirt made ONE closed revolved solid `dodgems-rink` (floor disc gone, so the
  flat-primitives entry `plot.ts::FLAT_DISC::floor...` deleted). Seed 8 median with it: 0.201. Full run pending.
- Full collider-fit with the rink solid: nothing WORSE; 3 LOOSE (placeOne|dodgems barrier 1.284 vs 1.51,
  side|dodgems barrier 0.484 vs 0.51, side|fountain rim gone). Re-taken with `--print-baseline`: diff touches only
  dodgems barrier (place 0.25->0.24, placeOne 1.51->1.29, side 0.51->0.49) and fountain rim (side entry deleted,
  two example comments moved). Next: full `pnpm run check` again (steps after collider-fit never ran).
- Final geometry re-measured (vh/s5_final, see-final.log): same see-through numbers as above, coplanar 405.
  Dodgems re-shot in vh/after-final/: view-iso 361 px from the earlier after (identical), spawn live-animated.
