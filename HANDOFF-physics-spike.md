# HANDOFF — physics-engine evaluation spike

Branch `spike/physics-engine`, worktree `.claude/worktrees/physics-spike`.
**Evaluation spike, not a migration.** No PR, no merge. Report goes to the
Overseer as the final message.

## Task (from the Overseer, 7 Dec 2026)

Can a real physics library's kinematic character controller (Rapier
`KinematicCharacterController`, Jolt `CharacterVirtual`, …) replace the
hand-made player collision (`Collision.ts`, `standing.ts`, `Player.ts`,
`movement/gravity.ts`) with a few rules?

1. Inventory every special case in today's player collision/standing.
2. Prototype on seed 5 behind a flag: colliders from drawn meshes, up =
   towards planet centre, jumping. Count custom rules.
3. Measure, today vs prototype, with controls proving the instrument can
   fail: squeeze traps (#843 slot near (-27.5, 61.6), #849 train/fence),
   walk-through-solids marches, crack crossing, hotel + castle interiors,
   frame time (desktop + throttle), bundle size, determinism.
4. Migration cost estimate.

## State

- [ ] 1 inventory
- [ ] 2 prototype
- [ ] 3 measurements
- [ ] 4 cost

## Findings (record as found)

