# HANDOFF — combined fit/cull (fix/combined-fit-cull, off feat/combined-layout 6d47d1b31)

Task (from the coordinator): make three CI reds on #946 green at the root —
`check:collider-fit` (14 keys), `check:served-cull-audit` (rail race draws,
sky cruiser + slide off-screen tris), `check:solids-park` clause 2 (Sky
Cruiser stairs: nothing drawn under her). Never raise a ceiling or baseline.
Report one line: head sha + before -> after numbers.

## Before (6d47d1b31, measured locally)
- collider-fit: 14 NEW/WORSE, 13 loose.
- cull-audit (seed 5): rail race 10 draws / 95,444 tris (ceil 9 / 153,818);
  sky cruiser 11 / 226,896 (ceil 16 / 203,430); slide 14 / 214,426 (ceil 21 / 170,562).
- render-budget (not mine, do not worsen): park 450 draws (ceil 437, ALREADY RED), rail race 1190 (ceil 1257).

## collider-fit (committed)
- Solids record their drawing (`SolidInfo.drawn`); measurer holds a solid against its own drawing by identity.
- relLean against the collider's own faces; side probes skip collider tops/undersides; tops only where the
  collider's top faces up; ankle shift from facing probes only; own drawing excludes ink outlines
  (`triangleSoup.meshesOf`, isOutlineMesh: spooky roof read 1.12 m off its own triangles).
- Colliders: spooky walls/trim/roof 'mesh', door 'hull'; wooden wall post + cap a hull each.
- Controls: lift-pylon, shift-pylon (seed 3), lean. lift-pylon only red against the RE-TAKEN baseline.
- 16-seed measure after all that: nothing NEW or WORSE (docs-after3). Next: re-take baseline, gate, controls.

## check:solids (committed f65030539)
Lower flight ramp starts at the first riser. Not yet re-run.

## cull-audit (committed)
- Lamp posts: one merged post (vertex colours) + outline, tiled COARSE; hidden bulb removed (#947 filed).
  Physics.solidInstanceParts keeps a hull per part.
- Treeline: one mesh a tree (trunk+canopy, geometry group a part), stood at its trunk; scenery batcher
  tiles it. parkFacts' planted sweep now reads plain plant meshes part by part (it read instanced only).
- Tree-light bulbs tiled COARSE. Rail Race sleepers tiled COARSE; readers use TiledInstances.of(group).
- render4 (all of the above): rail race 9 / 79,860 (ceil 9 — at it); sky cruiser 14 / 123,928; slide 14 /
  169,022 (ceil 170,562 — 1.5k margin); park 28 / 153,682. Render budget: park 455 draws (base 450, already
  red at ceil 437, not mine; tris 907,912 -> 821,756), rail race 1204 (ceil 1257).
- Next: full served cull audit (all scenes, no MEASURE), test:procgen (sleeper + bus-road invariants touched).

## Scratch (not committed)
- scripts/zz-fitdebug.mts, scripts/zz-stairsprobe.mts: delete before finishing.
- Scratchpad fitcull/: chain.sh (baseline re-take + gate + controls + solids-park + tie-frame),
  render-measure.sh, measure-batch.sh, controls.sh, worsts.mts.
- .claude/worktrees/fitcull-base (detached f65030539): remove when done.
