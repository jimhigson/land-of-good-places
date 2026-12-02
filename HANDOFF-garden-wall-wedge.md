# Handoff: garden-wall wedge (issue #816) — PAUSED by the Overseer, resume from here

Branch `fix/garden-wall-wedge` (pushed), worktree `.claude/worktrees/garden-wall-wedge`. No PR yet.
Baseline worktree for before/after measurement: `.claude/worktrees/garden-wall-wedge-base`, detached at
77a31e4d (invariant + sweep hook, NO engine change), pnpm installed. Remove both when #816 is done.
Dev server killed. No background processes left running.
origin/main has moved since the branch point (CI/render-budget only, none of my files): rebase before the PR.

## Diagnosis: a real engine hole, not a census false positive
- Seeds 9 (wooden wall at -8.05,45.03) and 11 (stone wall at 25.33,55.28): she walks off the fence on a
  slant. The column she steps off from is clear, so `dropWedges` lets her go. She keeps walking while she
  falls, and once her feet are a step (0.62 m) below the fence top, the fence starts to hold her, and
  `resolve` shoves her off its face into a pocket: the fence plus 2 bushes, a slot of about 0.86–0.91 m
  against her 1.24 m. The bush tops are above her flight's highest point, so neither `crackFloor` nor
  `liftOutOfSqueeze` lands her on them.
- Real browser (real Player, fake gamepad, full Chromium):
  - seed 9: lands (-9.39,-4.87,45.65) wedged 0.106 m;
  - seed 11: lands (25.73,-9.06,55.90) wedged 0.285 m;
  - tested at 20, 30, 56 and ~110 fps, walking and sprinting, on 3 bearings;
  - every run is held about 0.49 s, then wedgeRescues=1 snaps her 2.3–3.2 m;
  - control: walking off the south face lands clean.

## Decision (Overseer): option B, fix the engine, no park changes. Invariant first.
- Coordinate on Player:
  - a029698ced061c369 (train physics, #817/#818) does not touch my spots;
  - a949256f305b678e5 (#807) adds `refusesStepDown` inside `walkingOntoStep`. Do NOT route Player's edge rule
    through it; it is a different predicate.
  - a44b39a2ce66c340a (#814) edits `riseUnder`, its two call sites, and Collision `contactWith`,
    `deepestSolidOverlap` and `resolveAmong`. No overlap with mine.

## The invariant (committed a9fc7994, 77a31e4d, 8d4388fb)
- What it is:
  - `test/procgen/invariants.ts` `walkingOffAnythingLowNeverWedgesHer`, via `ParkFacts.walkOffs`
    → `scripts/lib/walkOffSweep.mts` (SimPlayer).
  - It walks her off every low solid in the garden (top within jump plus grace), every 0.8 m round the
    outline, using the census's walk-off.
  - It fails on a wedge rescue (WEDGE_DEPTH held for WEDGE_SECONDS) or a wedged landing.
- Proved at main, quoting vitest:
  - seed 9 RED: `1 failed`. The message: "walking off the wooden garden wall from (-7.97, -3.94, 44.98),
    bearing (-0.84, 0.54), she is held 0.106 m inside something at (-9.39, -4.87, 45.65) for the wedge
    rescue's whole wait — it fires 0.85 s after she set off".
  - seed 11 RED: 0.285 m.
  - seed 6 GREEN, the control.
- The sweep skips outline points where she is already wedged standing (`unfitStarts`). Before that filter,
  seeds 0, 4, 7 and 8 "failed" on stall-booth counters: she is wedged 0.8–1.0 m between the booth's own side
  panels at frame 0, so it is not a walk-off. Whether she can reach those counters is a census question;
  report it to main as a smell.
- Cost: about 13–23 s per seed under load.

## Engine fix (committed dfdc67ff, 8d4388fb)
- `standing.ts` `fallCarriesIntoCrack`, at a walk-off edge (drop > FALL_THRESHOLD, stick pushed):
  - carries her body down the fall she would take: accelerating to the stick, `resolveMovement` at the
    falling height, `carryReference`, slowed when blocked;
  - lands her by `crackFloor` / `liftOutOfSqueeze`, then asks `settlesWedged`;
  - if she would be wedged, the edge holds her.
- It is wired into Player's edge rule (~line 1790) and playerSim `fallIfOff`, in step, through `EdgeFallJudge`.
  `EdgeFallJudge` keeps one memo per walker: a refusal stands for 8 frames at the same step-off and push.
- Results, all 16 seeds, about 69k walk-offs, base vs fix, matched by start and bearing:
  - wedge rescues fall from 2 (seeds 9 and 11) to 0;
  - wedged landings: 0;
  - 18 walk-offs change;
  - in the base engine, 12 of the changed falls already needed a backstop (lift, snap or squeeze);
  - **6 were CLEAN** and are now stickier: 5 on seed 13 (stone wall at 46.25,-8.3,39.6, going east, now held
    at the edge) and 1 on seed 14 (32.30,-1.46,10.76). They landed 0.044–0.050 m deep, under WEDGE_DEPTH.
- **Root cause of the seed-13 regression (found):** the real fall is moved out by `nearestFit` in the air
  (frame 14, +0.12 m in z, wedge 0.045). The probe no longer asks `nearestFit`: it was dropped in 8d4388fb on
  evidence from seeds 6, 9 and 11 only. Without it the probe went 0.217 m into the wedge and refused.
- **NEXT:** put `nearestFit(collision, fallProbe, fallProbe.y)` back at the end of the probe's air step,
  after the landing check (as dfdc67ff had it), and keep EdgeFallJudge for the cost. Fix the doc comment that
  says nearestFit "changed no walk-off". Re-run the 16-seed diff and require 0 CLEAN changes.
- Cost of pressing the stick at the seed-9 pocket, per frame, at load average ~20:
  - base: 372 us mean;
  - fix: 480 us mean, 56 us p50, 1.65 ms p95 (a recompute every 9th frame).
  - Clean edge p50 is unchanged at 30 us.
  - Re-measure with nearestFit restored.

## Measurement rig (session scratchpad; it may be gone, so this is how to rebuild it)
- outcomes: run `sweepWalkOffs(collision, sample, 60, onWalk)` in each worktree per seed and dump the
  WalkOffOutcome rows to JSON. Diff by key (from x,y,z + bearing): changed = cameDown, rescued or end
  differing by more than 0.05 m.
- classify: replay each changed walk in the BASE engine, frame by frame, and flag it ROUGH on any of:
  - an upward lift on landing > 0.05;
  - a squeeze in the air > 0.05;
  - a ground wedge > 0.05 after landing.
  Otherwise it is CLEAN. A CLEAN change is a regression.
- Browser rig: a fake gamepad (navigator.getGamepads override, axes from game.camera.right/forward) and
  `/spawn?pos=...&seed=...`.
  - Dev server: `pnpm exec vite --port 5895 --strictPort --host 127.0.0.1`.
  - Playwright `channel:'chromium'`; the headless shell hangs on SwiftShader.
  - Read `window.game.player.wedgeRescues` before and after.

## Still to do after the nearestFit fix
1. Measure jump-offs. A scratch jump variant of the sweep sets `verticalVelocity=JUMP_SPEED, airborne=true`
   on frame 0. The rule is gated on `!airborne`, so they should be identical. Slide and stairs are untouched
   by construction: riding returns before the edge rule, and stair steps are under FALL_THRESHOLD. Still,
   run check:slide-rider, check:hotel and check:castle via `pnpm run check`.
2. Browser after-runs: re-run the seed 9 and 11 runs above. Expect rescues 0, and the south-face control
   still falls.
3. Take before and after screenshots and push them to the `qa-screenshots` branch under `garden-wall-wedge/`.
   Before is at shotAt ≈ 0.55 s.
4. Rebase. Run `pnpm run check`, `pnpm run test:procgen` and `pnpm run build` under nice -n 15, checking
   exit codes. **None of the three has been run on this branch yet.**
5. Open the PR, with the preview deep link `/spawn?pos=-7.97,-3.94,44.98&facing=-57&seed=9`, loaded and
   walked yourself. One reviewer. Report the rescue counts and the booth smell to main.
