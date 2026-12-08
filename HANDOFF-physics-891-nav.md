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

## Done
- Physics.revision + change log (Physics.ts); shapes.ts; nav-lab2; merged fc575120.
- `heightAlongUp` in src/world/up.ts.

## Left
- NavGrid rewrite (backup of original: scratchpad NavGrid.orig.ts), plumbing, parkLayout
  throwaway Physics, scripts, parks re-solve, checks, A/B timing, trains decision.
