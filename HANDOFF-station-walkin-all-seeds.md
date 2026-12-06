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

## Round 2: room asked at the top's edge (stability)

The first version asked for room at whichever lookahead sample first fell over the top, 0–9 cm in depending on where her frame ended. On seed 11's wooden garden walls (a post on the wall top, 0.19 m off her line), that flickered between room and no room.

The rule now bisects to the edge on her line and asks 2 cm in (`EDGE_BISECTIONS`, `EDGE_IN`). There is a unit test for "the same answer from wherever on her walk in it is asked", proved red with the old probe.

Clause 9's "every face got one answer on every frame clock" still went red on 5 seed-11 faces ("no room / step"). The cause is not the rule:
- On impact she overshoots 0.115 m into the wall.
- `resolveAmong` pushes circles before walls, so the wall post (r 0.21, inside the wall's 0.22 half-width) kicks her +x by 0.02 m.
- That push is read back as 1.2 m/s of sideways velocity, so she slides along the face.
- At 30 fps on a sprint the slide reaches room, and she steps up 0.6 m along.

On main this face was "no room" on every clock, because she was let into the wall and held by the post: the #867 disease.

The all-seeds sweep with the fix is in scratchpad `walkin/fix2-all/`.

## Round 3: out of the deepest overlap first (resolve)

With the room rule alone, clause 9's "every face got one answer on every frame clock" went red on 15 of 16 seeds, seed 5 (CI) included. The face is now a side, so she hits it and overshoots 0.115 m into the wall. `resolveAmong` goes circles first, then walls in the order they were added. So she was pushed out of a shallower body first:
- a post on the wall (r 0.21, inside the wall's 0.22 half-thickness), or
- at a junction, the next wall's rounded end.

That came out about 2 cm along the face, was read back as 1.2 m/s sideways, and she slid along the wall. At some clocks she found room and climbed it.

A containment-only rule cured the posts but not the junctions. `Collision.ts`'s `deepestPush` takes one push out of the deepest solid overlap before the two passes.

Taken unconditionally (9ea3c104), it broke riders-are-solid on seeds 0, 2, 3, 6, 12 and 15, and seed 3's Bluebell walk-in. On seed 0, hopping over the rim, she was 0.51 m into a carriage side; the deepest push carried her 0.508 m into the rider beside it, and she stayed there (trace in scratchpad `walkin/proto/trace-rider0.log`). So it is now gated: `freeingPush` takes it only when, from where it leaves her, she is in nothing solid (FREED 1e-6). Otherwise the passes run as on main.

Unit test `test/collision/deepestFirst.test.ts`, in shard 6:
- red without the push: 0.0204 m for the post and 0.0229 m for the junction, against 0.0203 and 0.0228 measured in the park;
- green with it.

Seeds 5 and 11 are clean in clause 9 with it.

Side effect: the crowd moves slightly differently (the rider on seed 11 became Yara rather than Jasper). The full gates will show anything else.

PR #854 (squeeze traps, draft) replaces the resolve with an exact least-distance solver. That would supersede `deepestPush`, and it will conflict with it textually in `resolveAmong`.

## Riders-are-solid, seed 11 (not this fix; red on main too)

"Hopping at the child from where the put-down left her": 1.072 m from the rider, against 1.10. It is an in-air shuttle of 0.1 m per frame beside the rider, over the carriage's rim, frames 80–89 (trace in scratchpad `walkin/proto/trace-rider.log`). The numbers are identical with and without these changes. File it.

## Still to do

- Per-seed table, all 16 seeds, before and after. Main's logs are in scratchpad `walkin/main-all/`.
- CI gap: an all-seeds walk-in, either an invariant or check:solids on every seed. Prove it red on main's seed 11.
- Riders-are-solid on seed 11 also fails on main ("hopping at the child from where the put-down left her: 1.072 m"). Check whether the fix cures it.
