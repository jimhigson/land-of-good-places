# HANDOFF — #891 phase 1, the player area

Branch `feat/physics-891-player` (from `feat/physics-891-step4`), worktree
`.claude/worktrees/physics-891-player`. Read `HANDOFF-physics-891.md` first.

## Scope (mine)

`src/entities/Player.ts`, `src/entities/movement/**`, `src/world/standing.ts`,
`dismount.ts`, `dismountGroup.ts`, `fountainHop.ts`, `tapSpacing.ts`,
`src/physics/flag.ts`, `src/Game.ts`, `src/main.ts`, `src/core/IsoCamera.ts`,
old-engine-only constants, `scripts/playerSim.mts`, `scripts/realPlayer.mts`,
and every check/test that drives a player.

## Plan

1. Player always on `CharacterBody`; old path, auto-hop, squeeze/wedge/hover
   rescues, old ground sampling and the flag deleted.
2. Put-down (`dismount.ts`) on physics questions; tap walk, fountain hop.
3. `standing.ts` and `gravity.ts` cut to what other areas still import.
4. Checks drive the real `Player`, stepping `physics.step(dt)`.

## State

- (nothing yet)

## Findings

## Behaviour changes (game terms)

## Left for other areas / phase 2
