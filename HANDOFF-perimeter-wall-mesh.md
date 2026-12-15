# Handoff: perimeter wall as one generated mesh

Branch `feat/perimeter-wall-mesh`, worktree `.claude/worktrees/perimeter-wall-mesh`.

## Ask
Jim: replace the boundary wall's bonded "z" blocks with one mesh extruded along the
park's planned edge, same look, collider in the same change. Coordinator add-on: raise
the balls on the wall posts so ~20% is inside the post (Jim: "only about 20% should be
clipped by the post").

## Where things are
- Builder: `src/world/Garden.ts` `buildBoundaryWall` (blocks, pillars, caps, leash).
  The post-and-ball (pillar + cap) is built only there; the garden stone walls in
  `Scenery.ts` have end finials on coping (not posts) and the gate piers are an authored glb.
- Probe + cost: `scripts/physics/boundary-wall.mts` (`LGP_SEED=n`, `--control`).
- Invariants reading the wall's drawn stone: `theGateIsAHoleInTheWall`,
  `theRailwayFenceStandsClearOfTheWall` (instanced-only before; must learn the new mesh).

## Before (origin/main 9e59a4967), wall = blocks + pillars + caps
| seed | triangles | draw calls | stone colliders (blocks+pillars+caps) | leash | buildBoundaryWall ms |
|---|---|---|---|---|---|
| 0 | 15420 | 3 (+3 shadow) | 691+27+27 = 745 | 512 | 44 (cold) |
| 2 | 15864 | 3 (+3 shadow) | 706+28+28 = 762 | 512 | 24 |
| 5 | 15132 | 3 (+3 shadow) | 667+27+27 = 721 | 512 | 22 |
| 9 | 15216 | 3 (+3 shadow) | 674+27+27 = 728 | 512 | 15 |

Probe before (leash off, 720 bearings, walk 60 fps and 0.925 m stride): 0 through the wall on
0, 5, 9. Seed 2: 1 at walking stride, bearing 167.5°, feet 1.25 m up before crossing = she
stepped up onto the wall top from something beside it (not a gap). Control (stone+leash off),
seed 0: 647/720 out (632 wall + 15 arch).

Cap: ball radius 0.86 squashed 0.72 (vertical semi-axis 0.619), centre 0.05 m over the
post top: 42% of its volume inside the post. Target 20% -> centre 0.264 m over the top.

## Done (commits on the branch)
- `Garden.ts`: `wallLine` (pier -> return -> edge the long way round -> return -> pier),
  `wallRuns` (cut 0.6 m short of each pillar middle; a section every 4 degrees of turn or
  5 m), `buildWallStone` (one mesh, 2 courses x 0.62 m, 0.35 m half-thick, 0.2 m footing,
  no underside/ends, UV period 1.7 m with upper course +0.5, creased corners at the gate).
  Collider = one convex hull per stretch from its 8 drawn corners
  (`geometry.userData[STONE_SOLID_PIECES]`). Pillars: no bottom face, 0.2 m footing, same
  texture scale. Caps: centre 0.264 m over the post top (`capRise`), 20.0% of volume
  below the top (19.96% inside the post), drawn down to row 7 of 10 (rest inside the post).
- Invariants: `theGateIsAHoleInTheWall` walks the stone's triangle edges;
  `theRailwayFenceStandsClearOfTheWall` boxes its pieces (`drawnStoneBoxes`). Red-proved:
  returns into the doorway -> 888 corners (seed 0) / 906 (seed 14); fence ignoring stone ->
  31 pairs on seed 14, worst 0.405 m in.

## After
| seed | triangles | stone tris | stone colliders | probe (leash off, 2 strides) | footing under grass |
|---|---|---|---|---|---|
| 0 | 6924 | 1740 | 174+27+27 = 228 | 0 through the wall | 0.173-0.220 m |
| 2 | 7036 | 1660 | 166+28+28 = 222 | 0 | 0.171-0.222 |
| 5 | 6734 | 1550 | 155+27+27 = 209 | 0 | 0.173-0.225 |
| 9 | 6814 | 1630 | 163+27+27 = 217 | 0 | 0.173-0.220 |
Controls (stone+leash off): seed 0 633/632 out through the wall, seed 2 669/669.
Draw calls unchanged: 3 (+3 shadow).

Screenshots: scratchpad `shots/{before,after}-{close,wide,posttop,spawn}.png`, cameras
in `/view?seed=0&...` (see report). Dev server for shots: port 5917.

## State, 15 Dec (coordinator: "plausible version + local links, skip the broad proofs")
- validate:parks 16/16 accepted; check:solids OK.
- check:collider-fit RED (open): `placeOne|boundary wall` 1.38 m (seed 1 (88.7,-2.8)) and
  `top|boundary wall` 1.16 m (seed 14 (4.4, 62.0)). Cause of placeOne: the joints between
  stretch hulls have no drawn face, so the instrument's "look outward from inside" probe runs
  along the wall and leaves through the long face a metre away. Cause of top: the return's last
  piece ends at the gate pier's centre. Tried a narrow instrument rule (exit face must face
  within 60 deg of the probe's face) - clears seed 1, seed 8 (19.6,-81.5) still 1.15 m; a
  top-normal rule loosened 13 other kinds, so rejected. Not committed.
- Local dev server: port 5912 (`vite --port 5912 --strictPort --host`).
