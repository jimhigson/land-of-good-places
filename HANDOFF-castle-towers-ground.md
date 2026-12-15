# Handoff: castle towers meet the ground / one sphere warp

Branch `fix/castle-towers-ground`. Coordinator: main. Do NOT merge — Jim says yes to the preview first.

## Ask (Jim, 15 Dec)
"check why the castle towers from the outside don't touch the floor". Then: one constant warp
(function of R) for every non-small item; list first (sent to main); perimeter wall owned by
feat/perimeter-wall-mesh — leave it.

## Cause (measured, seed 5, main)
Far rim of each tower foot 95–129 cm off the ground; every shaft 3.98° off its own up (all parallel).
≈70 cm of that is the sphere falling from a flat castle (d²/2R at 17.5 m); the rest is the deck held
BUILDING_PLINTH (0.3) above the highest ground plus waves, with the shaft stopping at the deck.

## What the branch does
- `src/world/geo/warp.ts`: the one warp (`warpToSphere`/`unwarpFromSphere`/`sphereUpAt`/`sphereTurnAt`),
  tolerance 1 cm → min reach 2.10 m, max edge 4.20 m; `bendOntoSphere(root)` cuts + warps meshes,
  bends instances whole. `Chart.ts` curved chart now calls it (no copy of the formula).
- Called from `standOnSphere`, `standInPlot`, `standFrameInPlot` (stand last; library/arcade/reptile reordered).
  Stone walls call it explicitly (placed by placeOnSphere).
- `castleToWorld`/`worldToCastle` and `BuildingFrame.toWorld/toLocal` go through the warp.
- Castle towers: shaft to plinth foot (`TOWER_FOOT_DEPTH`), CASTLE_TOWERS bottom matches.
- `solids.ts`: 'box' on a bent drawing → hull.
- Invariant `castleTowersMeetTheGround` (parkFacts `footDaylight`, `axisOffLocalUp`).
  Red on main (seed 5): daylight 95.1–128.8 cm, lean 3.98° (73.5 cm at top). Green on branch:
  daylight −209.7 cm (buried), lean 0.16 cm.

## Left rigid on purpose (report)
Anchor-plot contents stood before built (water fight, ferris wheel already place parts by
groundInPlot; dodgems/ball pit floors carry cars/balls), fountain (stood before built; animated
flat water), train stations (stood before built; flat DrawnPlate deck), vehicles, lamp glow decals.

## Instruments
`scripts/rigid-items.mts` (the list). Control worktree `.claude/worktrees/castle-towers-ground-control`
= origin/main + test files + warp.ts (remove when done).

## Next
screenshots before/after, validate:parks, check, test:procgen, build, PR, CI, preview.
