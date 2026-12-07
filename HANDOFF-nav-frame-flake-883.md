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

## Proofs so far

- Old check with cold phase padded to 336 frames (first tap on 337): CI's exact
  line and trace `near, 3 m (3 m) 3/1`. New check, same padding: green.
- Removing `markArrived` from the new check: the precondition throws.
- A temporary `wait` mutation (navigator stands still while its route is
  pending) went red, but only on `to the castle door 5/5`. Taps made while she
  is still moving count as set off on momentum, so only standstill taps have
  teeth. Not committed; worth filing as a coverage gap.

## Other flakes seen under heavy local contention (16 burners + 8 runs, 14 cores)

- CONTROL clause: first control tap counted 0.00 or 4.18 ms instead of ~32 ms.
  Suspect: the instrument subtracts `GCProfiler` cost (wall clock) from thread
  CPU time, and under contention a GC's wall cost swamps the call. Is it worse
  with the fix? Batch `scratchpad/ab16` compares old and new under the same load.
- Old setup once failed "came off the shelf (0 time(s))". Not yet seen on new.

## State

- [x] fix committed (b6ea1e06)
- [ ] before/after rates
- [ ] mutation red
- [ ] check / test:procgen / build
- [ ] PR
