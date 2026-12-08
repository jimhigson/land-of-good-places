# HANDOFF — #891 phase 1, rooms area (castle, hotel, library, arcade, reptile house, spaces, art models, the sampler's files)

Branch `feat/physics-891-rooms` (reset onto `feat/physics-891-step4` bad89ebe;
the old step-2 `feat/physics-891-rooms` was fully merged), worktree
`.claude/worktrees/physics-891-rooms`. Brief: the coordinator's message +
`HANDOFF-physics-891.md` ("8 Dec evening"). Scratch: `scratchpad/rooms2/`.

## Goal (phase 1)
Every old-engine call gone from my files (registrations, queries, play bounds,
the `WalkSurfaces` sampler), proven by the probes with controls. No Collision.ts,
Physics.ts (except a new question at the end), Player/NPC/park files.

## Decisions
- **Play bounds are positional**: `src/world/spaceBounds.ts` `playBoundsAt(x, z)`
  (the space's edge, from `spaceAt`); nothing sets them. Readers outside my area
  still read `collision.playBounds` (stays the garden's once my setters go):
  Game.ts:2584 (camera leash), NavGrid (player's grid, `pinnedBoundary ??`),
  ParkMap, dismount, Parade, ParkTrain, journey, playerLattice → must switch to
  `playBoundsAt(her x, z)`. Until they do, look-around and the player's route
  lattice indoors use the garden's edge.

## State
- [ ] baseline probes (scratchpad/rooms2/base)
- [ ] spaceBounds + setters removed
- [ ] arcade
- [ ] reptile house
- [ ] library
- [ ] hotel
- [ ] castle
- [ ] checks/tests
