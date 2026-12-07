# Handoff: check:nav-frame flake (#883)

Branch `fix/nav-frame-flake-883`, worktree `.claude/worktrees/flake-883`.

## Root cause (found and reproduced, 7 Dec)

The check never actually got her off the cat bus. It called `player.endRide(...)`
directly, which clears her riding flag but never tells the holder. The
`ArrivalSequence` still believed she was aboard, so every frame until its
9.3 s hand-over it re-posed her in her seat (`reassertPlayerPose` at the end of
`World.update`). Her own stride then ran from the seat. The first taps of the
session were made from a bus seat that moved under her.

How far into the arrival the first tap fell depended on how many frames her
lattice took to lay. The scheduler slices that work by wall clock: 169 frames on
an idle Mac, 336 on the CI runner, 389-509 on a loaded Mac. A near tap landing
on frames 334-346 (the last 0.1 s of the bus braking to its stop) sets off late.
Frame 337 gives setOff 3, which is exactly CI's `near, 3 m 3` after 336 cold frames.

Diagnostic sweep (`scripts/_diag-nav-frame.mts`, scratch, not committed): a near 3 m
tap on every frame from 1 to 1300.
- endRide (old): late on frames 334-346 only, all in `rolling-in`.
- letGo / no bus: 0 late of 217 samples.

## Fix

`saveFlags.markArrived()` before `buildHeadlessPark()`, so there is no bus. This is
the returning-player boot, as `/spawn` and `check:library` and
`check:undrawn-still` do it. The endRide bypass becomes a hard precondition: throw
if anything holds her, or if an arrival exists.

Plus `NAV_FRAME_MUTATE=wait` (the navigator waits for its route before moving).
It must go red on the set-off clause, which neither existing mutation exercised.

## State

- [ ] fix committed
- [ ] before/after rates
- [ ] mutation red
- [ ] check / test:procgen / build
- [ ] PR
