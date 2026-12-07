# Handoff: walking into the stopped train boards it

Branch `feat/walk-on-boards-train`, worktree `.claude/worktrees/walk-on-boards-train`, off main 676cba47.

## The ask

Jim, 7 Dec 2026: *"I'd say walking onto the stopped train should board it."*

While the train stands at a station, if she walks into a carriage, or jumps or lands on one, she gets on, exactly as pressing "Get on" does (`ParkTrain.requestBoard`).
- If she can't board (her seat is taken, boarding is locked, or she is riding something else), the carriage is solid and she bumps.
- A moving train is unchanged.
- From the track side: board her too, if that is simple and safe. Report which was chosen.
- Developer link: `/spawn?...&train=held` holds the train at the nearest station until she boards.
- Proof: a unit test (red without the change); `check`, `test:procgen` and `build`; headless screenshots.

## Plan

- Detection lives in `ParkTrain.updateRider`'s not-riding branch. It runs after `Player.update`, in Game's order: her, the world, her line.
- Walked into a carriage means both of these:
  - her body is against one of the carriage's own collision boxes (`bodies`, not the engine's), level with it;
  - her stick's wish (`Player.desiredVelocity`, exposed read-only) points into that box.
- Landed on a carriage means her middle is over one of its boxes, with her feet at its top.
- Either one calls `requestBoard()`, which keeps every gate. Its `station.covers` gate becomes "on the platform, or against or on a carriage".
- `check:solids` clause 13 walks a real Player into the standing train. Its solidity cases need boarding unavailable (a scaffold), plus a new case: walking in with her seat free boards her.

## State

- **Built:**
  - `ParkTrain.walkedOn` and the `requestBoard` gate (track side boards too, chosen);
  - `holdForHer`, with `/spawn?…&train=held` (main.ts, `Game.enterDebugSpawn`);
  - `CollisionWorld.boxContact`;
  - `Player.walkIntent`;
  - GAME_DESIGN.md note.
- **Unit test `test/train/walkOnBoards.test.ts` (shard 6), 4 tests, green on seed 5.** Proved red three ways:
  - walkedOn always false: 3 failed | 1 passed;
  - `INTO_CARRIAGE` = -2: the walk-along control is red;
  - the into-test as `return true`: the standing-against control is red.
- **check:solids clause 13** walks the real player into the standing train, so it boarded her and every case after it cascaded red (seed 5: 11 ✗). The fix:
  - walk-on is held off in clause 13 (a `walkedOn` override) except for a new line, "walking into it standing at X, her seat free: she gets on at every carriage";
  - proof mode `walk-on-never-boards`.
- **Still to do:**
  - seed 5 green and the proof run;
  - full `check`, `test:procgen` and `build`;
  - screenshots (scratchpad `walkon-shots.mjs`, a dev server on its own port);
  - PR, CI, preview.

## Not in scope (file only)

- #882, from the closed #879 work.
