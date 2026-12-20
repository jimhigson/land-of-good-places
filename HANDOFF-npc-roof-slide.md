# HANDOFF — NPCs walk the castle roof and go down the slide

- Branch `feat/npc-roof-slide`, worktree `.claude/worktrees/npc-roof-slide`.
- Model: Opus 5.5, Engineer, dispatched by the Overseer.
- Ticket (Jim, 19 Dec 2026): *"NPCs should slide down the slide from the top of
  the castle from time to time, and also be seen walking around the roof of the
  castle from outside (and then sliding down)"*.

## Findings (geometry, canonical seed 5)

- Facade roof deck = castle-local y `CASTLE_WALL_HEIGHT` (8.8), inside the wall
  faces, with the pavilion + planters + merlons. No stair outside.
- The chute's top (`SLIDE_PLAN.points[0]`) sits just *south* of the south wall
  (castle-local z ≈ 10.2–11.3, x ≈ 7–9) and 3.3–5 m *above* the deck (seeds 5,
  2, 9). Players board only from the interior roof garden.
- `SlideBody` (the player's ragdoll) builds hulls from drawn meshes; crowd kids
  are instanced proxies, so the crowd needs a drawn-parts enumerator.
- Sliders meet sliders (`SLIDER_GROUPS`): an NPC slider must not meet hers.

## Design

- Child's half: `entities/npc/activities/roofSlideTrip.ts` (like `cruiserTrip`):
  near the front door + player watching -> ticket -> walk to the door -> the
  ride has her -> handed back in the balls -> plays in the pit (`BallPitPlay.startInPit`).
- Ride's half: `world/slide/roofRiders.ts` (like `coaster/cruiserRiders.ts`),
  owned by `Building`, carried from `World.update`: in at the door (vanish at
  the band centre, where the portal already vanishes kids) -> parked in the
  roofed courtyard "climbing" -> appears on the deck when that spot is off
  screen (`npcView`) -> scripted walk about the deck (BFS over clear cells
  probed with `physics.standsClear`) -> hop up into the chute -> `SlideBody`
  (the same physics she rides) -> balls -> `endScripted`.

## State

- Implemented and pushed: `roofSlideTrip.ts`, `slide/roofRiders.ts`,
  `slide/roofService.ts` (+ `ROOF_SLIDE_OFTEN` = `?roofSlide=often`),
  `slide/rideEnds.ts` (ride numbers moved out of Building, one owner),
  `Player.lowestUnderside` (shared underside binning), `NpcView.eye`,
  `BallPitPlay.startInPit`, NpcCharacter reclined scripted seat,
  crowd `drawnParts`, SlideBody `drawnParts`/`bends`/groups,
  `CROWD_SLIDER_GROUPS`, Building owns + `carryRoofRiders`, World calls it.
- Emerge onto the roof only when no camera has a line of sight to the
  arrival cell (`npcView.onScreen` + `physics.sweepClear` from the eye).
- PR #976 open. tsc 0, typecheck:test 0, crowd trace identical to main.
- Boot 1 (seed 5, `/spawn` 24 m before the door, `?roofSlide=often`): in at
  the door ~35 s, climb 8 s, up on the roof, look-outs, hop at 100 s, sliding
  ~4 m/s. The follow camera does not show the roof: boot2.mjs uses a free
  `game.cameraOverride` on the ground instead.
- Force-push is refused here: main is merged in instead of rebased.
- Wheelchair users (#974): the hop is a tucked 'seated' posture, so the chair
  folds away as for any ride; hidden parts are skipped by `forEachDrawnPart`.
