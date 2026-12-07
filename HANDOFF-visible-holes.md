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
- [ ] before/after screenshots (after/ taken for all; cmp-*.png montages in vh/), measurements, control
- [ ] check, test:procgen, build; PR; CI green; report to Overseer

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
