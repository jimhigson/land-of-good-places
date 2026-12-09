# HANDOFF physics-891-pets

Worktree .claude/worktrees/physics-891-pets, branch feat/physics-891-pets,
off origin/feat/physics-891 0868bc6c. Merge into feat/physics-891 by the
coordinator. Previous round's notes: HANDOFF-physics-891-body2.md.

## Brief (coordinator, 10 Dec)
1. Jim: pets hop over the other pet beds to reach theirs (beds 0.44 m
   apart, keep layout/count). check:hotel's 4 pet-bed reds (bunny beds 0/2,
   #602, #605) green.
2. Next day jam: pets all taking her bed's trail point; the route node on
   the suite's lamp-topped bedside table (-598.75, 0.50, 1375.25): the route
   map stands only where a body fits - fix the map. Next day green, three
   identical runs.
3. Then: kitten put inside library cushion 3; park exit (-15.13, -53.99)
   walks 1.48 m; train chamfered rims (48 deg) stop her at carriages 1, 2;
   the four owl-and-child chair hops.
Not mine: clause 2, home one-ways, sofa, 0.034 m nudge (Sonnet agent).

## Log
- NavGrid (committed): (1) a solid with no floor face at all
  (RouteShapes.floored; 41 such, all hotel props: crystals, planters,
  newels, bedside lamps) is cut from just over the level like a closure ->
  the bedside-table node (-598.75, 0.50, 1375.25) is gone (levelsAt was
  [0.500], now []); (2) liftLevels never lifts the band past a floor over
  her own column -> floor under the suite's beds (bed top 0.64-0.70) and
  under station benches/bridge decks gone. Seed 5 nodes garden 79376 ->
  79192, suite 1583 -> 1544; none new. check:nav-routes green.
  Instruments: scripts/zz/node-fit.mts (per-node body fit), node-count.mts
  (before/after node diff, DUMP=... SAVE=1), cell-why.mts, let-go.mts.
- Let-go finding: her body let go on the table node perches on the crystal
  tip at 0.99 (KCC grounds on the vertex); pets (r 0.2/0.3) slide to the
  table corner. So "no body fits" was loose; the map now refuses it anyway.
- Next day jam (a): after waking formUpBehind finds ~1 m; every place past
  the trail's end samples the oldest crumb -> all pets aim at one point.
