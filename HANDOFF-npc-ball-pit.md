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
- Draft PR #928. Activity, laugh, kick pose, registration all pushed.
- Laugh rendered offline: peak 0.070 at volume 1 (gain 0.15), = the shop
  chime's loudest note. Fades linearly to 0 at 30 m.
- Probe `scripts/physics/npc-ball-pit.mts` (BASE, SEED, SECONDS, SHOT):
  seed 5, she 13 m from the pit: first child in at 21.1 s of world time;
  120 s: 2 turns, 5 kicks, 283 balls; longest inside 8.4 s; nobody stranded.
  Control (walk-out removed): children left in the pit with no turn are
  seen (1.7 s idle inside — the wander core walks them out on its own).
- check:ball-pit on the default seed: ok, and no child plays during it
  (measured with a temporary stderr line, reverted).
- Probe, 240 s each: seed 5 first child in at 21 s (2 turns), seed 0 at
  49 s (4 turns, three at once), seed 9 at 60 s (4 turns; 14 visits to the
  lawn round it). Nobody inside with no turn under way, on any seed.
- Children only play while she is within 40 m (a kick wakes the heap).
- test:procgen exit 0 (72 files, 2551 passed, 1 expected fail).
- CI green on c4b4515, preview posted.
- Dev server on 6183 stopped (by PID) once the probes were done.
- Preview 8e69ce5 checked: /spawn?seed=5&pos=-16.4,-31.4&facing=-152 lands
  her beside the pit facing it; on the check clock at 24.4 s a child (Kiko)
  is in the pit kicking. Screenshot (and the dev one) in
  scratchpad/npc-ball-pit/. In dev, first child in at 21.1 s.
- Local full check: the first run sat 7 h in check:slide-rider (machine
  asleep, load 100+); killed by PID on the coordinator's word and rerun
  under `lockf scratchpad/check.lock`, procgen after it under the same lock.
  Locked `pnpm run check` on 8e69ce5: exit 0 (log
  scratchpad/npc-ball-pit/check.log). Locked procgen queued behind five
  other agents' jobs (lockf PID 42352, log scratchpad/npc-ball-pit/procgen.log).
  CI on 8e69ce5 fully green, incl. Procgen invariants.
- The scratchpad dir is SHARED with other agents (welcome-sign wrote
  check.log, vite.pid there). Mine are under scratchpad/npc-ball-pit/.

## Round 2 — Jim, 17 Dec: sound on kicks/hits; run around while kicking
Quote posted on #928.
- `world/building/ballPitSound.ts`: kick "boff" + hit "pok", synthesised.
  Kick peak 0.060, hit 0.039 at volume 1 (laugh/chime 0.070), fade to 0 at
  25 m. Played from `BallPit` itself, so hers and the crowd's alike.
  A hit = a ball whose velocity jumps > 1.2 m/s in one update (gravity adds
  at most 0.49 in a MAX_STEP). <= 2 per frame (the hardest), none within
  60 ms of the last. Kick/home set `lastVelocity` so neither counts as a hit.
- `ballPitPlay.ts`: play = 3-5 dashes spot to spot (1.5-5.5 m from middle,
  0.7-2 rad round), RUN_INTENT, 4 s timeout each; kick every 0.6-1.1 s the
  way she runs; laugh at most every 2.5 s. Then out as before.
- Tried holding kicks while running at the wall: 222 -> 241 balls out after
  two turns (park 5, 60 s), i.e. no help; reverted. A kick throws 4-18 m.
  Reported to the coordinator, not reworked.
- Probe gotcha: after an HMR edit the game imports `ballPitSound.ts?t=...`,
  the probe a fresh copy, so counters read 0 — restart vite before measuring.
- Dev server 6183 restarted: pnpm PID 62141, node 62154.
