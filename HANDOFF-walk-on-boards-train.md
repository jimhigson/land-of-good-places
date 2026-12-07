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

- (nothing done yet)
