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

## State (8 Dec, resumed after a usage-limit stop)

Done and pushed: Player on her body (3104 -> 2032 lines), flag.ts deleted,
put-down on physics (`dismount.putDown`), dismountGroup on
`standingSpot`, fountainHop on her body (16/16 seeds, control red),
Game.ts boot checks gone, teleport(x, z) lands on the space's floor,
check:labels steps the world (red without: owl 0/2, C/E fail), RealPlayer
steps the world and has `layTerrainGround` for bare worlds.

Checks being converted in parallel, one worktree each, merged back here:
- **solids**: check-solids (core+park), lib/solidReach.mts
- **exits**: check-exits, check-nav-frame, check-tap-dash,
  test/procgen/standingCars.ts, test/lazy castleDoor/lazyRooms
- **hops**: measure-hop-clearance, check-radial-hop, check-walk-metric,
  check-npc-hop, measure-deck-fallthrough, measure-wall-tunnelling,
  measure-walk-reach, measure-cart-off-rails, test/collision hop/drop tests,
  test/entities/gravity.test.ts
- **me**: player parts of check-hotel/library/reptile-house, lib/standable;
  then delete playerSim.mts, cut standing.ts to feetSampler/
  solidStepCeiling/STEP_DOWN_ASKED (NavGrid, hotel/place.ts), constants.

Already green unchanged: check:exhibit-camera, check:rail-race,
check:undrawn-still (player never walks in them, or rides).

## Findings

- A bare `CollisionWorld`'s physics has no ground: a check that builds one
  must lay it (`layTerrainGround` in scripts/realPlayer.mts).
- `teleport(x, z)` with only the terrain sent her 220 m under the planet in
  every interior (spaces sit 600 m off across the planet); now
  `floorOfSpaceAt` (spaceOrigins' floor plates).

## Behaviour changes (game terms)

## Left for other areas / phase 2
