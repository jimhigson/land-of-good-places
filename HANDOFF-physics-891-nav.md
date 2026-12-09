# HANDOFF — physics-891-nav (route map on the physics world)

Branch `feat/physics-891-nav`, worktree `.claude/worktrees/physics-891-nav`.

## Findings so far
- Today's `playerNavGrid(...).layNow()` on seed 5, quiet machine: **50 / 48 / 47 ms**
  (`scripts/physics/nav-lab2.mts`). The crowd agent's 3.9 s was under load.
- Per-cell Rapier queries (~5-7 us x 92k cells) are ~4x too slow -> rejected.
- Park space: 3861 still colliders, 46,842 mesh triangles.

## Formulation (chosen)
- `src/physics/shapes.ts` `RouteShapes`: reads every still collider's own shape once
  (floors = faces within maxClimbDeg of up; pieces = solids/sheets/closures in their
  own frame), 4 m tile index, synced off `Physics.revision` / `forEachChangeSince`.
- NavGrid cell: levels = floors under the cell centre (merged within a step, higher
  speaks); a level is free when no piece cut between feet+step and crown comes within
  radius (closures: feet+0.05 up). Neighbours join when rise along up <= stepHeight.
- No hop band, no bridgeCovers, no sampler parameter. Connectors kept.
- Movers (kinematic/dynamic) and people excluded.

## Formulation additions (since)
- Lift phase: a level's solid band starts a step above the highest neighbouring level
  within a step (so a kerb or stair riser beside her is not a wall). Closures not lifted.
- Patch lays widen by one cell and keep inner cells. Connector ends: nearest node within
  1 m and MAX_LEVEL_GAP (`connectorEnd`). `nearestStandable` skips levels > MAX_LEVEL_GAP off.
- `World.spaceBounds` = `playBoundsAt(her feet)` (nothing calls setPlayBounds any more).
- `PoiGraph` stands a seed on the highest level the flood reaches in its cell (the old
  sampler has no bridge decks: seed 5 had 6 stranded + 1 nospot waypoints on bridges).

## Done
- Physics.revision + change log; shapes.ts; NavGrid rewrite; plumbing (NpcSystem, journey,
  Parade, petRoute); parkLayout on a throwaway Physics (`plotsWorld`); parkFacts.
- Every chain script ported to the new API (no sampler arg; Parade/NpcCharacter/
  JourneyPlanner take world/physics): parkFindings, tap-dash, exits, solids, petSlide,
  npc-hop, npc-sim-lod, hotel, library, pathPreference, stallAccommodate, nav-*.
- check:park seed 5 GREEN (rail 0/156 centre-line points standable; crossesRail 0).
- nav-warm, nav-routes red runs proved earlier (see commits).

## Known not-mine
- nav-frame: 2 fails, she is wedged between the solid Little Kitten and the mall planter
  near the castle door (body/pets). Base commit failed it worse.
- validate:parks (first run ever on the physics port, per park2 handoff): every seed
  rejected. Rail Race trestle clause x50 on every seed (park2's port; suspected
  local-vs-world frame in the clause), slide chute/cameras, castle-towers control march
  "could not be measured" on seeds 2, 3 (body march, castleTowers.mts).
  Diagnostic: scripts/physics/nav-trestle.mts (untracked).

## Left
- validate -> fix/report blockers -> build:parks -> commit parks/ alone; test:procgen;
  nav checks on 3 seeds; A/B timing vs base worktree physics-891-nav-base; fountain reach.
