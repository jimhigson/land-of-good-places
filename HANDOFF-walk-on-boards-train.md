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
- **Proofs and gates:**
  - seed 5's clause 13 is green: 3 of 3 boardings at each station;
  - the proof `walk-on-never-boards` is red on exactly those two lines;
  - on 794c373f, `check`, `test:procgen` (72/72 files, 2422 tests) and `build` all exit 0, and CI is green.
- **Screenshots** (headless Chromium with `--use-angle=metal`; swiftshader ran at about 1 fps, so game time crawled) are on the `qa-screenshots` branch under `walk-on-boards-train/`. The script is scratchpad `walkon-shots.mjs`, not committed.
- **PR #887 is open.** It was opened before the stop; it is not merged and not closed.

## STOPPED, 7 Dec 2026

Jim stopped all physics work while a third-party physics engine is investigated. Walk-on boarding is collision-driven, so on a new engine it would be done differently.

Where it stopped:
- Head 90c90c78; the only change after 794c373f is the handoff.
- CI on 794c373f was all green (51 passed, 1 skipped).
- CI on 90c90c78: 49 passed. "Checks parts / Checks build" was cancelled after 10 min, in the "Set up Node" step, so the "Checks" aggregate failed. That step runs before any of this branch's code, so this looks like CI infrastructure (setup-node hanging), not the change. It was not root-caused, and it was not re-run.
- The preview for 90c90c7 deployed (https://pr-887-90c90c7-land-of-good-places.blockstack.workers.dev). I never loaded it: the `/spawn?pos=40.09,-42.75&facing=7&train=held&seed=5` check on the preview was not done.

Proven (seed 5): the unit test and its three red proofs, clause 13 and its proof mode, all three local gates, and the screenshots. All are listed above.

To resume:
- re-run CI and root-cause the Set up Node cancel;
- load the preview link headless (scratchpad `walkon-shots.mjs`, `KEYS=KeyS`, no `dev` argument);
- report.

## Not in scope (file only)

- #882, from the closed #879 work.
