# Handoff: check:keeb-kerb-browser "portrait: holding Inhale near a Mumble did not swallow it"

Main went red on 6423d6d2 (#860): run 47604680713, Checks shard 9. Branch `fix/keeb-kerb-inhale-flake`,
worktree `.claude/worktrees/kk-inhale-flake`, off 6423d6d2.

## Root cause (found, reproduced)

The check is wrong, not the game. It walks right "until `firstWalkerX - x < 2.6`", and a Mumble
**behind** her (negative distance) also passes that. Level 1's Mumble walks its beat whatever she
does, so where it is when the touch run starts depends on how long the level has been running
(runner speed). About 10.7-11.5 s of level time at the first touch, the Mumble has walked past her
start (it can pass her while she blinks after a bump). The predicate is then true at once, she
"walks" 0 m, holds Inhale facing right with the Mumble 1-1.6 m behind her, and correctly
swallows nothing. The Spit clause after it passes vacuously because she was never full.

- Browser: pin the first touch at sim time 10.69-11.46 s -> 6 of 6 fail (Mumble -1.07..-1.61 m).
  10.25-10.55 and 11.58 pass. Normal local timing (first touch about 1.4 s) never fails: 0 of 40+.
- Pure sim, the check's sequence over start phases 0-40 s, frames 1/120-1/10 s, latency 0-3 frames:
  about 4-7 % of start phases fail (`scratchpad/kk-inhale/simsweep.mts`).
- A second shape in the sim only (latency 0): the Mumble already within 2.6 m in front, but the
  pad is lifted before any frame reads it, so she never turns to face it. In the browser a frame
  always falls between CDP touchStart and touchEnd (20 of 20), but the new predicate rules it out too.
- The keyboard clauses ("X held near Bubbo", "X held near a Mumble") use the same predicate.

## Fix (committed: 56709c9c, 15f03c54)

One helper, `walkUpTo`: walk towards the creature on whichever side it is, turning if it gets
behind her, until it is **in front of her** (facing * (cx - x)) between 0.5 and 2.6 m **and she has
stopped** (vx === 0, added to GameState), so press latency on a slow runner cannot carry her past it.
Used by the touch clause and both keyboard clauses. Failure messages carry x, facing and the
creature's x. The Spit clauses no longer say ok when Inhale never filled her.

## Proof

- Red before (real check, portrait only, first touch pinned by a scratch mutation
  `scratchpad/kk-inhale/mutate.py`, KK_PHASE = level time at first touch): 10.8, 11.2, 11.4 -> the
  exact CI line, Mumble -1.51 / -1.35 / -0.96 m "in front" at the press. Control (no pin, 1.29 s)
  and 10.3 green; 11.0 green by luck (she never turned, the Mumble happened to be on her left).
- Green after, same pins: 6 of 6, she turns and faces it (0.87-1.32 m in front, facing left).
- A/B on 15f03c54 (with the stop), 12 pins 10.5-11.6 s: old 8 of 12 fail, new 0 of 12.
- Full served check on 15f03c54: exit 0, 43 ok.
- Sim model (`scratchpad/kk-inhale/simsweep.mts`, MODE=old/new): old 719 of 16020 fail; new 0 of
  19224 (frames 1/120-1/10 s, 0-3 frames latency).

## Not a game bug

Inhale only reaches in front of her, by design. There is no frame-time dependence in the hold or
the reach: fixed 1/120 s steps, the action press is latched. The ▶/◀ pad has no latch, so a tap
shorter than one frame is not seen; not realistic for a child's thumb, noted, not changed.
