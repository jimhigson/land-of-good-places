# HANDOFF — combined fit/cull (fix/combined-fit-cull, off feat/combined-layout 6d47d1b31)

Task (from the coordinator): make three CI reds on #946 green at the root —
`check:collider-fit` (14 keys), `check:served-cull-audit` (rail race draws,
sky cruiser + slide off-screen tris), `check:solids-park` clause 2 (Sky
Cruiser stairs: nothing drawn under her). Never raise a ceiling or baseline.
Report one line: head sha + before -> after numbers.

## Before (6d47d1b31, measured locally)
- collider-fit: 14 NEW/WORSE (see `fit-before.log` in the scratchpad), 13 loose.
- cull-audit (seed 5): rail race 10 draws / 95,444 tris (ceil 9 / 153,818);
  sky cruiser 11 / 226,896 (ceil 15 / 203,430); slide 14 / 214,426 (ceil 21 / 170,562).

## collider-fit: root causes found
- **Instrument mispairing by name/geometry.** A top anchored to any drawn
  face near the collider's top: pylon -> the track on it (lean 127°), castle
  tower -> the roof deck (88°), fairy pole shaft -> a tree canopy (41°). Sides
  took any mesh met by 15 % of lines as "own": the pylon took a wooden wall,
  the spooky walls took the roof. Bush "own" by name: every bush tile's row 6
  is `bushes[6]`.
  FIX: `Physics` records each solid's drawing (`SolidInfo.drawn`: solid /
  solidInstances / movingSolid automatically; addStatic `drawn:` for the bush
  heart, ball pit wall, cruiser stairs + landing). The soup keeps mesh
  identity (`objects`, `instances`, `meshesOf`). The measurer holds a solid
  against its own drawing only, by identity, when known.
- **Train engine top:** the anchor plane ran on under the funnel. FIX: a
  point counts only where the plane is the own top nearest the collider top.
- **Hotel spire side drift (seed 8):** `relLean` was against the planet's up,
  but the spire is a trimesh of itself. FIX: `relLean` = drawn lean less the
  collider's own face lean, fitted the same way at the same probes. Control:
  `MUTATE=lean` (collider sides read 10° east).
- **Spooky house:** the trim's hull ran 0.16 m proud of every wall (corner
  boards), walls' hull bellied off the plinth lip. FIX: walls, trim, roof,
  roof trim are `'mesh'`. The roof's sides were probed across its slope:
  FIX: skip a probe whose collider face is not a side (|ny| >= SIDE_MAX_NY,
  the same rule as the drawn faces).

## Scratch (not committed)
- `scripts/zz-fitdebug.mts` (FOCUS/PROBES debug copy of the measurer),
  `scripts/zz-stairsprobe.mts`. Delete before finishing; never `git add`.
- Scratchpad `fitcull/`: `debug-batch.sh`, `measure-batch.sh`, `read.mts`,
  `cull-measure.sh`, docs-before/, cull/before.json.

## Next
1. Controls: top lift-one on a pylon, MUTATE=lean, re-run shift-one.
2. Full 16-seed measure, then re-take the baseline (loose entries).
3. cull-audit: lamp-post and sleeper tiling (budget notes name them).
4. check:solids-park: cruiser stairs ramp foot over undrawn ground.
