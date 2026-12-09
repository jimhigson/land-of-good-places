# HANDOFF: physics-891 reds, round 2 (branch feat/physics-891-reds2)

Round 1 is merged (139882c1). Round 2 brief: pet beds, two escapes, suite beds, check:library remainder, check:reptile-house, check:map-indoors. No git stash used.

## Done (all pushed)
- Reptile SW pocket (577,-617): snakeGrove disc centre (-20.6,-15.2) -> (-20.85,-15.35) in `src/world/reptileHouse/layout.ts`. Visible: that enclosure moves 0.25 m W / 0.15 m S.
- Garden bathroom privacy roof: crystalPlanter at (9.2, -0.6) -> (9.2, 2.6) in `src/world/hotel/interior.ts` (it was the first stair planter -> partition -> roof -> 3.2 m wall top). Visible: planter 3.2 m south.
- Hotel suite bed ends: `SUITE_BED_SPOTS` z -5.2 -> -4.85 and `SUITE_BEDSIDE_Z` in `src/world/hotel/layout.ts` (probe 31: 5 cells -> 0). Visible: the three beds 0.35 m north. DO NOT narrow the lane below 1.85 m (it wedges).
- check:reptile-house (10 -> 0 red): five enclosures Jim let her into (noodle, lagoon, nursery, iguanaRocks, snakeGrove) are stderr notes, the rest must stay shut (`REPTILE_CHECK_SHUT=1` turns the allowance off: noodle 28, lagoon 6/120 red).
- check:map-indoors: in-page node import fixed, attraction asked at `ParkMap.floorAt`: 16 of 16 pass (own server port 5983, killed by PID).
- check:library seed 5: 56 -> 8 red lines. Creatures marched on their drawn meshes (`bodyTriangles` + `capsuleDepth`, 2 skins); `LibraryCat.catRestTop`; facade/plinth/portico on `library.exterior` triangles with the capsule along `upFor`; LANDING only where a ray hits the drawing; owl desk spot asked both ways; open leaf controls (lintel, aimed doorway march); NAV REBUILDS proves patching on a still disc; story pets put away at STORY's end.

## Still red on seed 5 (check:library) and why
1. aisle 'north' blocked at (1.50,-7.40): waits for Physics.clearAt (nav agent).
2. Summons at the central aisle's end: she is nudged 0.034 m (> 0.01) by passing children (crowd push, not mine).
3. Juno and Lark never reach cushions 4 and 2: her three pets, left standing in the central aisle by the cushion's `'not a ride'` (Jim 19 Oct), have solid radii 0.53/0.55/0.40 at (1.37,-6.80), (0.62,-5.59), (-0.13,-4.37); the children stop behind them and give up. No pets: all three sit by 16 s. Needs Parade or a ruling.
4. Four owl-with-child hops at the chair (`upOnTheChair` false after 4 holds; owl drawn inside her 155 of 864 frames): CharacterBody against the owl's moving solid.
Pet beds (check:hotel): still red, see the options below.

## Pet beds (to Jim)
Gap between beds = pitch 2.312 - bolster 1.872 = 0.44 m, narrower than any pet (diameters bunny 0.80, kitten 1.09, mouse 1.06, puff 1.28, snake 1.71). Run-up is from between rows; all four sides of a row-0 bed are blocked (north wall 0.10 m, west 0.48 m, east lane 0.80 m, south gap 0.46 m). Slots per bedroom [west, middle, east] by pitch: 2.352 -> 2/8/2; 2.712 -> 2/7/2; 3.012 -> 2/5/2; 3.192 -> 2/5/1; 3.632 -> 1/2/1.

## Instrument notes
- `tsc -p .` does not typecheck scripts: use `tsc --noEmit -p tsconfig.test.json` (`typecheck:test`).
- zz-*.mts scratch labs live in the scratchpad (`.../reds2/zzmove/`), never in the repo.
