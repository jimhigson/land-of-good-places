# HANDOFF — combined fit/cull (fix/combined-fit-cull, off feat/combined-layout 6d47d1b31)

Task (from the coordinator): make three CI reds on #946 green at the root —
`check:collider-fit` (14 keys), `check:served-cull-audit` (rail race draws,
sky cruiser + slide off-screen tris), `check:solids-park` clause 2 (Sky
Cruiser stairs: nothing drawn under her). Never raise a ceiling or baseline.
Report one line: head sha + before -> after numbers.

## Before (6d47d1b31, measured locally)
- collider-fit: 14 NEW/WORSE (scratchpad `fit-before.log`), 13 loose.
- cull-audit (seed 5): rail race 10 draws / 95,444 tris (ceil 9 / 153,818);
  sky cruiser 11 / 226,896 (ceil 16 / 203,430); slide 14 / 214,426 (ceil 21 / 170,562).
- render-budget (not mine, but do not worsen): park 450 draws (ceil 437, ALREADY RED
  on the combined park), rail race 1190 (ceil 1257).

## collider-fit: done so far (committed)
- Solids record their drawing (`SolidInfo.drawn`), soup keeps mesh identity;
  measurer holds a solid against its own drawing only. Fixed pylon, castle
  tower, fairy pole, train, bush mispairings.
- relLean against the collider's own faces (hotel spire). Control MUTATE=lean.
- Side probe skipped where the collider's face is a top/underside.
- Tops anchored/measured only where the collider's top faces up (train engine).
- Ankle shift fitted over probes that face another probe only (banquet bench:
  end beside the next bench never probed -> 0.14 m fake shift).
- Colliders: spooky walls/trim/roof 'mesh', door 'hull'; wooden wall post and
  its cap a hull each.
- Controls added: lift-pylon (seed 3), shift-pylon (seed 3, minHeight 1).
  lift-pylon only goes red against the RE-TAKEN baseline (old entry 0.29).
- Stone garden wall top and snakeGrove lid now "not measured": honest (no
  drawn wall top under the coping; the lid is undrawn by ruling).

## check:solids: done (committed f65030539)
Lower flight ramp starts at the first riser (FLIGHTS_Z0, STATION_RISER), same
slope; the foot one tread out stood over undrawn terrain. NOT YET RE-RUN.

## cull-audit: in progress
- Lamp posts merged (one geometry, vertex colours) + tiled COARSE, 3 draws a
  tile; Physics.solidInstanceParts keeps a hull per part (commit 158e57dbb).
  Full per-part tiling measured: sky 152k tris but 21 off draws, render budget
  park 536 / rail 1302 — too many draws, hence the merge.
- Next candidates for the slide (needs ~-31k more): race sleepers tiling
  (check-tie-frame + 2 invariants read 'railRace:sleepers' by name, need
  original order), tree-light bulbs tiling.
- Rail race needs -1 off draw: treeline tiles (canopy+trunk pairs) are 6 of 10.

## Scratch (not committed)
- `scripts/zz-fitdebug.mts` (regenerate: `python3 <scratch>/fitcull/mkdebug.py`),
  `scripts/zz-stairsprobe.mts`. Delete before finishing; never `git add`.
- Scratchpad `fitcull/`: measure-batch.sh, debug-batch.sh, controls.sh,
  render-measure.sh, budget-only.sh, both.sh, worsts.mts (gate evaluator:
  `WT=<wt> LOOSE=1 node ... worsts.mts <docsdir>`).
- Base worktree for render comparisons: .claude/worktrees/fitcull-base (detached
  at f65030539). Remove when done.
