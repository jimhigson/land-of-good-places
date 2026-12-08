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

- **Her pets hold her up after a teleport.** The parade forms up behind her
  1.13 m off her middle (old-engine MEMBER_RADIUS 0.22) while its capsules
  are 0.53 m round: her 0.62 + 0.53 = 1.15 m, so the first companion starts
  touching her, and her body cannot walk out of a touch it starts in (the
  controller blocks even motion away). Library front-door sprint: 4.6 m in
  4 s with the pets, straight in without them. Crowd's Parade + shared
  CharacterBody — reported, not mine. check:library takes companions out for
  that one door clause, and says so.
- scripts/lib/standable.mts stays on the old engine: it is the rooms' fill
  instruments' picture (their controls build old walls on a bare
  CollisionWorld). Asked of physics, the controls measured nothing (0 cells).
- check:hotel probe 33's control pen was 2.4 m: a hop clears it, so it trapped
  her 0 times in 287 tries and "passed" on a trap elsewhere. Now 6 m, built in
  physics too, and must trap her inside it: 36 of 168 did.

## Behaviour changes (game terms)

- She walks on her own body everywhere: walls stop her, she steps up
  anything knee-high, she is carried by what she stands on and pushed by what
  walks into her. No auto-hop: a low wall is a jump, like any game.
- Everyone is solid to her, pets too: they can get in her way.
- She can stand on anything she can get up onto, creatures included (the
  library cat's pile, 14 of 30 jumps; the old "nobody stands on the cat" rule
  is gone with the old engine, per the 8 Dec ruling).
- No more rescues: nothing lifts her out of a squeeze or a wedge, because her
  body never gets into one; a put-down (getting off a ride) asks the physics
  world where her body fits.

## Left for other areas / phase 2

- **standing.ts** is 58 lines: feetSampler/standingHeight/solidStepCeiling for
  NavGrid's lattice (crowd), STEP_DOWN_ASKED for hotel/place.ts and
  lib/colliderFit (rooms). Deleted with CollisionWorld in phase 2.
- **gravity.ts** stays whole for NpcCharacter (crowd); nothing of hers uses it.
- **Game.ts** still hands `world.collision` to constructors other areas own
  (Player, StoryCamera, Parade), to `layHerLatticeNow` and `routes.keepWarm`
  (crowd lattice), and reads `collision.playBounds` for the camera. No
  CollisionWorld method is called from my files.
- **Player.groundSampler** is a mailbox the spaces fill for the lattice and
  the parade; her body never reads it.
- **Parade formUpBehind** uses MEMBER_RADIUS 0.22 against 0.53 m capsules:
  companions start touching her (crowd). And CharacterBody cannot walk out of
  a touch it starts in (shared physics).
- **check:library** clauses still red that are not the player's: the owl and
  the story chair (LibraryOwl), the kids' summon, the dragon walk-up distance
  and the dragon's jumps (wedged/in the air), the 0.031 m aisle pop (0.03
  allowed). Numbers in the final report.
- **scripts/lib/standable.mts** and the rooms' fill instruments stay on the
  old engine until CollisionWorld is the physics world.
