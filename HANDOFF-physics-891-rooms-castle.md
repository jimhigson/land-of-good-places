# HANDOFF — #891 phase 1, the castle (fork of the rooms agent)

Branch `feat/physics-891-rooms-castle` (from `origin/feat/physics-891-rooms`
b1a0c40d), worktree `.claude/worktrees/physics-891-rooms-castle`. Brief: the
rooms agent's fork directive (castle only; report via SubagentHandback).

## Goal
Every old-engine call gone from the castle's files (registrations, queries,
play bounds, `WalkSurfaces` sampling), the castle checks ported to physics
with `scripts/lib/bodyProbe.mts`, controls first, red runs kept.

## Decisions
- Physics never asked during construction except the slide-leg predicate,
  which only runs when a park is *solved* (`decideBuilt`; parks are files).
- `player.groundSampler` → `groundUnder(physics, x, z, y + BUILDING_STEP_UP)`
  (Player, Game, TapNavigator, Parade still read it).
- Trampoline: rim + skirt static, pad a moving solid (`markMoving`).

## State
- [ ] Building.ts registrations / sampler / bounds
- [ ] castleInterior.ts, ShopUnits.ts
- [ ] stale comments
- [ ] checks: castle.mts §3, castleTowers, check-castle*, hall-solid, benches, castleDoor test

## Findings
(none yet)
