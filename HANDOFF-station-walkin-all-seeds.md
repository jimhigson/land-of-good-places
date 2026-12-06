# Handoff: seed 11 station walk-in (#867)

Branch `fix/station-walkin-all-seeds`, worktree `.claude/worktrees/walkin-seed11`. Off main 4be0c05d.

## The problem

`check:solids` clause 13's walk-in at seed 11's Bluebell Halt, carriage 1: she ends the walk 0.46 m inside the carriage. CI builds seed 5 only, so nothing went red. Issue #867.

## Root cause (traced frame by frame)

It is none of the three suspects (walk surfaces, the refused drop, or plumb car pieces).
- The rim is 0.567–0.588 m over her feet, inside the 0.59 m reach, so `walkingOntoStep` calls it a step and `resolve` lets her body in.
- Jasper, riding in carriage 1, is a rider body (`ParkTrain.riderBodies`, r 0.5). He holds her middle at 1.120 m, the two radii, 0.16 m short of the rim. So she is never stood on the rim, and never bumped off it either.
- The refused-drop count there was 0: there is no gap at that spot.

#840 exposed it by walking in at both stations; before #840 only the first stop (Sunny Side) was asked.

## Fix

`standing.ts` gains `roomOnStep`, the lateral twin of the headroom rule. A step whose top leaves her no room where she gets up is a side.
- Her body at the first point of the top, feet on the top, is checked with `wedgeDepth`.
- If wedged, she is pushed as `settlesWedged` would push her, and must still be over the same top.
- `crowdedStepTally` counts these refusals; check:solids' walk-in line reports it.

Unit tests are in `test/collision/refusedDrop.test.ts`:
- proved red with the rule off (2 fail);
- the push control proved red without the push (1 fails).

## Still to do

- Per-seed table, all 16 seeds, before and after. Main's logs are in scratchpad `walkin/main-all/`.
- CI gap: an all-seeds walk-in, either an invariant or check:solids on every seed. Prove it red on main's seed 11.
- Riders-are-solid on seed 11 also fails on main ("hopping at the child from where the put-down left her: 1.072 m"). Check whether the fix cures it.
