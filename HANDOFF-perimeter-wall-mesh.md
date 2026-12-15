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
- Probe + cost: now `pnpm run check:boundary-wall` (all 16 parks; `MUTATE=drop-run|shift-collider`).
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

## Collider-fit, 15 Dec afternoon (coordinator: make it mergeable, no visible change)
- Committed 3e7d83a16: one compound collider per run (stretch hulls), end caps inside the
  pillars, gate runs joined with the next run (pier no longer read as the run's own).
  Joint reds gone; full fit run then left ONE red: seed 15 (49.9, 68.5) 0.222 m.
- Root cause of that red: the fit script reads a solid at ONE ankle height (ground at its box
  middle + 0.1). A 20 m run whose ground falls 4.5 m along it is under that line at its high
  end; the line meets the wall's underside, whose normal leans 20 deg with the planet (world
  plan part 0.38 > the 0.3 side filter), and a probe from there crosses the stone slantwise.
- Coordinator approved a fit-script fix. Tried (each a 16-park run, ~12 min):
  1. re-cast at the local ankle when an underside/top is met, local-up side test -> seed 15
     0.000; but NEW seed 8 gate end, WORSE library + wooden garden wall (tops re-cast).
  2. underside only -> NEW seed 7 boundary wall 0.195 (fewer valid hits, pillar [15] counted
     own: 3 of 19 first hits) and NEW place|dodgems tree 0.101 (flat fakeTree base plates
     were only measured through their undersides; trunks honestly read ~0.10).
  3. probe ground excluding the solid itself -> 15 kinds WORSE/NEW. Rejected.
  4. pillars drawn in the stone mesh + in both neighbouring run compounds + PILLAR_FOOTING
     0.6 (stone pokes below a 0.2 pillar footing on slopes) -> NEW seed 7 1.345 (underside
     junk where the re-cast fails along a climbing wall), WORSE top|boundary wall 0.884 seed 11.
  Control `MUTATE=shift-wall` (seed 15 run near (83.8, 49.9), 0.2 m east) reads 0.199 on
  both old and new script.
- WIP of route A saved as scratchpad routeA-wip.patch (not committed). Asked coordinator to
  choose A (keep fixing the script) or B (short ~1.5 m colliders, closed drawn chunks, like
  the old blocks; script untouched).

## Decision, 15 Dec (coordinator): neither A nor B
- Fit-script experiments reverted; compound commit reverted (4697bc9c8): one hull per stretch,
  no hidden caps, no gate-run join.
- The stone's kind ('boundary wall') is exempt from check:collider-fit:
  `NOT_MEASURED_BY_FIT` in scripts/lib/colliderFit.mts (reason in its doc), skipped in
  measure-collider-fit.mts, announced on stderr every run by check-collider-fit.mts.
  Baseline entry `top|boundary wall` deleted (not measured -> loose).
- New `check:boundary-wall` (scripts/check-boundary-wall.mts, in check:shard-20): per park,
  collider vertices on drawn vertices + one collider per stretch, foot under the grass,
  720-bearing walk-out at two strides with the leash off. Controls: MUTATE=drop-run,
  MUTATE=shift-collider. scripts/physics/boundary-wall.mts removed (folded in).
- check:boundary-wall result, 16 parks: plain green (0 through; 5 over-the-top walks on
  seeds 4/7/11, counted apart: feet on the stone, top 1.22-1.27 m over the ground inside —
  as on main, where seed 2 did it to the blocks). drop-run red 16/16 (20-27 out per park),
  shift-collider red 16/16 (0.200000 m). Numbers in the "proved red" commit.
- The fit exemption is in fitWorsts (scripts/lib/colliderFit.mts) + the gate's coverage
  count; measure-collider-fit.mts is byte-for-byte main.
- Wall triangles now 6574-7036 over the 16 parks (main 15132-15864 on 0/2/5/9).
- Next: pnpm run check, test:procgen, build -> PR -> CI green -> preview link. Don't merge.
- #920 CI clause 2 red (705 on seed 5): drawnTops.mts dropped the stone as a 'floor' (covers 908 m2 of plan by length). Fixed fa5179553 with userData[NOT_GROUND] (owner measuredTop.ts). Local: check:solids-park seeds 5 and 0 OK (0 off of 4467/4545), check:boundary-wall OK. Sonnet agent watches CI. Don't merge.
