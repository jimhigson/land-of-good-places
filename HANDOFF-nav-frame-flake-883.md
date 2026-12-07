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

(An earlier draft of this file said the fix added `NAV_FRAME_MUTATE=wait`. It did
not: that mutation was tried by hand and left out, see below. Round 2 adds it
properly.)

## Proofs so far

- Old check with cold phase padded to 336 frames (first tap on 337): CI's exact
  line and trace `near, 3 m (3 m) 3/1`. New check, same padding: green.
- Removing `markArrived` from the new check: the precondition throws.
- A temporary `wait` mutation (navigator stands still while its route is
  pending) went red, but only on `to the castle door 5/5`. Taps made while she
  is still moving count as set off on momentum, so only standstill taps have
  teeth. Not committed; worth filing as a coverage gap.

## CI evidence

52 recent shard-6 CI jobs: cold phase 188-433 frames. The only red is cold=336
(`near, 3 m 3/1`). The single cold=337 run set off on frame 2, one frame inside
the limit. Every other run was 1/1.

## Filed, not fixed (out of scope)

- #884: the instrument subtracts GCProfiler's wall-clock pause from thread CPU.
  Under heavy load the CONTROL goes red (44.46 ms CPU, 41.90 subtracted, counted
  2.56). Happens with and without this fix.
- #885: the set-off clause can't see a waiting navigator on taps made while she
  is still moving, which is 14 of 18. Only "to the castle door" catches it.
- #888: the shelf clause (old 2/62, new 1/104) and nothing-left-waiting (old
  1/62) depend on which frame a crowd or pet ask lands on.

## Rates

- Whole check, cold padded 326-353: old set-off red 6/28 (cold 336-341), new 0/28.
- Natural local runs, new setup: 104 runs, set-off red 0. Old: 62 runs, set-off
  red 0 locally, because the local cold phase (~170-240) never lands in the window.
- No sign that the fix raises frame costs: interleaved ab0 batch, old worst 5.28,
  new worst 5.32.
- Scratch scripts were moved to scratchpad/scratch-scripts before running the gates.

## Round 2: review on #889 (changes requested, 7 Dec)

Review: https://github.com/jimhigson/land-of-good-places/pull/889#issuecomment-7487680902
Head before round 2: 56a1f089 (coordinator merged main server-side).

Asked: (1) announce lost cover on stderr (bus arrival, restarts), better restore
restarts; (2) pad the cold phase to a fixed count and make tap frames
deterministic, say what stays wall-clock and why it cannot flip set-off;
(3) handoff `wait` nit, proved-red transcript for set-off in the header.

Findings so far:
- The lost restarts were ALL one kind: a companion's (pet's) search on HER
  lattice, pre-empted by her first park tap (priority 0 takes the grid's one
  search) and begun again. Old check instrumented, 9 runs in parallel: 9 of 9
  had exactly 1 restart, priority 1, her grid, frame 193-210, phase park taps.
  The pets were following her bus seat, far away, so their search was long.
  Crowd children plan on their own lattices (`journey.ts` gridFor), so a child
  can never take her lattice's search; crowd restarts only happen when a patch
  changes the lattice mid-search, and no collider changes in this session.
- The doorway `2/1` near-miss: she was still decelerating from the previous
  walk when tapped (v0 0.219 m/s, own step on frame 1 only 1.54 mm against the
  1 mm threshold). From rest, frame 1 is always 3.19 mm (46 m/s^2 * dt^2).
  Crowd children also shove her (`NpcSystem.separateFromPlayer` ->
  `Player.nudge`), which moves her position but never her velocity.

Done in round 2 (commits 75cb3229, f4d285e7, 20f6762c):
- Cold padded to ARRIVAL_CONTROL_AT/DT = 1116 frames; fails if her lattice is
  not laid by then (laid in 166-208 here).
- `tapFrom(what, spot, x, z, options)`: teleportTo a fixed spot, 30 settle
  frames, tap between frames, fixed walk window (no early break). Spots: park
  (2, 6); mall = where the front door put her; 4 m short of the way out; the
  way out's put-down. Tap frames now @1147, 1477, ... 12337 in every run.
- Set-off = her own speed * dt > 1 mm (`Player.velocity`, derived from her own
  resolved step; `Player.nudge` never touches it). From rest it is 3.19 mm on
  frame 1. New clause: every tap from a standstill, clear of solids by more
  than 2 first steps.
- Companion flood (`RouteRequest(ROUTE_PRIORITY.companion)`, her grid, goal
  in the castle's back wall) asked one frame before "near, 5 m"; asserted begun
  again and compared. Not asked under `sync`.
- Restarts classified in the advanceRequest wrapper: pre-empted vs relaid.
  stderr: restart counts + NOT covered (relaid restarts; the bus arrival).
- `NAV_FRAME_MUTATE=wait` committed. Proved red: 5 late taps (4 floods).
  sync: 3 failures as before. deadline: 2 (frame limit + restart clause).
- Controls (temp copies) red: companion at player priority; no teleport and
  1 settle frame; cold 100; markArrived removed (throws).
- The crowd child's mall plan is asked from her entry frame (`during` in the
  door walk), so it still lays the mall lattice (asked on ~111 frames).

Evidence sweeps (scratchpad, not committed):
- PR head 56a1f089 with diag prints, cold padded 800-1400 step 5, 121 runs:
  set-off 1 on all 2178 taps, but the doorway tap's frame-1 displacement got
  to 1.10 mm (v0 0.305 m/s). 388 of 2178 taps were from rest. 5 reds, none
  set-off: 3 CONTROL (#884, "sees 0.0 ms"), 2 nothing-left-waiting (#888).

## State (round 1)

Done. PR #889 (closes #883). Local gates on Node 26.14: `check` exit 0,
`test:procgen` exit 0 (71 files, 2418 tests), `build` exit 0. CI was green on
f8fde1f9, and that run's shard 6 put the first tap on frame 339, inside the old
window: `near, 3 m (3 m) 1/1`. The scratch scripts for the sweeps live outside
the repo; they are copies of the check with a pad or a per-frame tap loop added.
