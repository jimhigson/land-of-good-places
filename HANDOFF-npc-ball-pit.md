# Handoff: NPCs play in the ball pit

Jim, 16 Dec 2026: *"NPCs should also kick the balls and run into the ball pit
when near it, and laugh when they do"*.

Branch `feat/npc-ball-pit`, worktree `.claude/worktrees/npc-ball-pit`.

## Plan
- New activity `src/entities/npc/activities/ballPitPlay.ts`, last in
  `WanderDriver.activities`. Near the pit (outside its wall), a child may run
  in (hop over the rim, laugh), kick the heap with `BallPit.kick` (the
  player's kick, laugh, leg swing), then walk back out to the spot she left
  from and rejoin the graph.
- Whole-park cap via `ActivityBudget` (NpcSystem), like the climb.
- Pit registered module-level from `Building` (house style, like
  `registerFacePaintStall`).
- Laugh: synthesized on the one `AudioContext` (`core/audio.ts`), volume by
  distance to her. No laugh existed before.
- Kick leg swing: `CharacterIntent.kick` (0..1), applied in
  `NpcCharacter.animate` to the right leg.

## Not stuck
Balls never block a walker (`Physics.ts` UNASKED = LOOSE). The bowl's inside
is 41°, under `maxClimbDeg` 50. The way out is the line she ran in on.
Errand has timeout + unstick.

## State
- (fill in as it goes)
