# HANDOFF — #832 every collider matches its drawn mesh, tilt included

Branch `fix/colliders-match-meshes-832` off origin/main 893e23ca. Worktree
`.claude/worktrees/colliders-match-meshes`. Engineer: the #807 agent (a949256f).
Coordinator: main. Related: #807 (station platform one-off, to be closed when
this subsumes it; branch fix/station-leaned-platform), #826 riders
(a029698ced061c369), #820 bridges (a44b39a2ce66c340a).

## Phase 1 (now): measure, report to the coordinator before any refactor
- Instrument: every collider (CollisionWorld.forEachSolid) and walk surface
  (WalkSurfaces platforms, garden ramps) on all 16 checked-in parks against
  the drawn scene: tops raycast across the footprint, sides by horizontal rays
  at her heights. Control first: #807's platform mismatch on #792's seed-5
  park flags; a known-good does not.
- Deliver: worst-first list by kind, worst error per kind, a proposed general
  mechanism, its frame cost (8.3 ms budget), what it means for CollisionWorld
  (sub-stepping, hollow boxes, keepOutsFor).

## Phase 2 (after the coordinator's go)
- Mechanism: the mesh's placing transform owns its collider, tilt included.
- Move every collider; re-express #807's platform fix; salvage B (standing.ts).
- All-seeds invariant in test/procgen/invariants.ts; ARCHITECTURE-DECISIONS entry.

## Rules
nice -n 15, one heavy job at a time, Node 26 first on PATH
(`$HOME/.local/share/fnm/node-versions/v26.5.0/installation/bin`).

## Findings
