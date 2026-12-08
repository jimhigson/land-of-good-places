# HANDOFF — #891 phase 1, the Library (fork of the rooms agent)

Branch `feat/physics-891-rooms-library` (from `origin/feat/physics-891-rooms`
b1a0c40d), worktree `.claude/worktrees/physics-891-rooms-library`. Brief: the
rooms agent's fork message (one building: the Library). Report goes back to
the rooms agent via SubagentHandback. Scratch: `scratchpad/lib/`.

Scope: `src/world/library/**` except `LibraryKids.ts`/`libraryKidDriver.ts`,
`src/art/models/library*.ts`, `scripts/check-library.mts` non-player parts,
new `scripts/lib/libraryProbe.mts` if needed. Not bodyProbe, physics, Player,
NPC, park, invariants.ts.

## Baseline
`pnpm run check:library` before any change: exit 0, 468 ✓, 80 s
(`scratchpad/lib/base.txt`).

## State
- [x] src port (1e962472): props = footprints + physics handles; shell.ts's
      collision gone (`LIBRARY_SHELL_SOLIDS` plain data for invariants:
      edges[0].halfThickness = END_HALF 0.1); roomShell walls/floor/den/
      lintel/lanterns = drawn solids; owl = moving capsule only; leaf = one
      mover (`SecretLeaf.solid`, `.standable`); cat/den `*Solid` handles;
      Library: `exteriorSolid`, `skirtSolid`, `footprints`, groundUnder at
      runtime, no setPlayBounds, kids' predicate = standsClear column.
      tsc 0, typecheck:test 0.
- [ ] check-library non-player instruments → bodyProbe
- [ ] probes rooms-doorways --only=library, rooms-marches --owner=library

## Decisions
- Secret shelf: the old shut box held the doorway for the whole swing; now
  the drawn leaf is the only solid, so the doorway opens as it swings (away
  from her, into the den). Player-noticeable; clause restated.
- `LIBRARY_CHECK_OPEN_CORNERS` / `OPEN_EDGE`: no such solids now.
