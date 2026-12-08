# HANDOFF — #891 step 2, the castle's solids from its drawings

Branch `feat/physics-891-castle`, worktree `.claude/worktrees/physics-891-castle`.
Spec: `HANDOFF-physics-891.md`, "Brief: making every solid from its drawing".

## Approach

- **Mark where drawn, register in one place.** `src/world/building/solidMarks.ts`:
  a builder calls `markSolid(mesh, shape, what)` (or `markSolidInstances`) on
  the drawn object as it builds it; `Building` (and `furnishCastle` for the
  lazy interior) calls `registerMarkedSolids(collision.physics, root)` once the
  tree is built. Why marks and not `collision.physics.solid` inline:
  `BuildingShell`, `dressDeck`, `dressCastle`, `buildKiosk` are built by check
  scripts with no collision world at all, and `Shell` is a field initialiser
  that runs before `Building` has its `collision`. Registration is idempotent
  (a mark remembers its `Solid`), so re-walking a floor group after the lazy
  furnish adds only the new marks.
- `doorFrames.ts` is shared (hotel, library, reptile house): it registers its
  own physics solid inside `registerDoorFrameSolids`, so every room gets it.
- Old registrations untouched (step 7 deletes them).

## Measurements (seed 5)

- Before: `--owner=castle`: 245 solids, 24 kinds; stopped 0, onto 0,
  through 92, no floor 644.

## State

- [ ] shell (floors, walls, roof), facade, lift car floor, porch
- [ ] dressing (benches, planters), decor + banquet, kiosks, door frame, ball pit
- [ ] castle probe (doorways) + control
