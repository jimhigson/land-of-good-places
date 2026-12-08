# HANDOFF — #891 step 2, rooms slice (reptile house, library, arcade)

Branch `feat/physics-891-rooms`, worktree `.claude/worktrees/physics-891-rooms`.
Spec: `HANDOFF-physics-891.md`, "Brief: making every solid from its drawing".
Scope: `src/world/reptileHouse/`, `src/world/library/`, `src/world/arcade/`.
Not `src/art/models/doorFrames.ts` (the castle agent's) nor `src/physics/*`.

## Before (seed 5, `marches.mts --per-kind=1000`)

- reptile: 457 solids, 290 kinds; stopped 2, onto 0, through 1265, no floor 2389
- library: 209 solids, 9 kinds; stopped 119, onto 0, through 156, no floor 1392, no clear start 5
- arcade: 23 solids, 7 kinds; stopped 16, onto 0, through 48, no floor 120

## Findings

- **Static batching detaches drawn meshes before the first flush** (for the
  coordinator): `Game` runs `batchParkStatics` right after `new World`, and
  it takes merged source meshes off their parents (`staticBatch.ts`
  `detached`). Pending solids are built at the first `physics.step()`, after
  that, so `drawnPieces` would read a detached mesh's local matrix as its
  world one. The library, arcade and reptile-house *outsides* are batched
  areas (`parkStatics.ts`), as are stalls, scenery, entrance, train. Fix
  belongs in `Game.ts`: `world.physics.flush()` before `freezeParkStatics`.
  The headless park does not batch, so marches cannot see it.
- The arcade room's south and east walls are **not drawn at all** (camera
  side): they can only be explicit invisible blockers (`physics.addStatic`).

## Progress

- [ ] reptile hall shell (floor, walls, ribs)
- [ ] reptile exterior, forecourt
- [ ] reptile props (cases, enclosures, beds, planting, stall)
- [ ] library room shell + den
- [ ] library furniture
- [ ] library exterior
- [ ] arcade room, cabinets, claw machine
- [ ] arcade exterior
- [ ] doorway / stand-spot probes
