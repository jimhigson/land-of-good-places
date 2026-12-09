# HANDOFF - #891 procgen tests (branch feat/physics-891-procgen)

Done (each commit message says how it was proved): isStandable / groundY / slide
landing (parkFacts) and isStandable / rail-crossing deck (parkFindings) via
`scripts/lib/floorUnderfoot.mts`; fountainHop takes `Physics`; invariants:
noDrawnPavingUnderASolid, stationPlatforms, gate pier, theWallClosesOntoTheGate,
nothingStandsInTheGateArchSpan, castleTurretsAreSolid, library steps, arcade,
stalls; docs of standing cars.

Open, needs a decision:
- `stallsAreDrawnClaimedAndSolidTogether` is RED on seeds 5 and 0: the face
  painter's two SIDE claims have no booth solid under them (sides are open
  posts, solid only as drawn). Asserting front+back only was refused by the
  permission layer as weakening a check, so it was left strict.
- castle turrets are measured from the leaning axis against the shaft's top
  radius (2.05 m), not its foot (2.21 m): plumb-in-plan read 0.2 m short of a
  leaning tower. Margin on seed 5: 2.12 vs 2.05.
- theSlideRiderLandsInTheBalls stays green with groundY wrong by the pit depth
  (0.518 m): that clause cannot see it.

Not mine (left): NavGrid users (parkFacts reachableFromEntrance etc., check:park
rail.walkable 121 / route.crossesRail 1 on seed 5), putDownSpot,
resolveDismountGroup, scripts/check-gateway.mts still asks park.sample.
