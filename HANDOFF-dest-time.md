# HANDOFF: destination highlight + time speed-up (branch feat/dest-highlight-time-speed)

Ticket (Jim, 19 Dec 2026): "the current destination should be highlighted" and
"instead of running super-fast, time should speed up when travelling a long way."

## Design (decided)
- **Time warp replaces the dash.** `tapDash.ts` keeps the curve (same numbers:
  speed-up = `dashBoost(route)`, eased down by `dashBoostNow` near the end), but
  it is now a *world time scale*, not her speed. She always moves at the walk
  (or sprint on double-tap).
- New owner `src/entities/timeWarp.ts` (`TimeWarp`): eases the scale in (rises at
  a steady rate in log space), drops at once when the journey asks for less
  (arrival brake is already smooth; a cancel must stop at once), and does not
  fast-forward a hitch frame (moved here from `FrameStrides`).
- `Game.tick`: `frameContext.dt = warp.advance(tick.dt, tapNavigator.timeScale)`;
  `frameContext.timeScale` (new optional field) carries the scale; physics is
  sub-stepped (`Physics.step(dt, substeps)`) so no step exceeds `MAX_STEP`.
- `FrameStrides` still cuts a warped frame into <= 0.5 m strides for her.
- Player: `travelBoost`/`setTravelBoost` removed. Walk cycle capped in *real*
  time (`DASH_CADENCE_SPEED / timeScale`) so the legs do not strobe.
- Navigator: `recovering` / `DASH_CLEAR_AHEAD` / `DASH_RECOVER_SECONDS` removed —
  at a walk there is no 60 m/s slide to recover from.
- Marker: `TapMarker` becomes a rainbow beacon (rainbow ring + tall beam + star),
  shown on tap/map pick, fades on arrive/cancel (existing behaviour).

## State
- 8bd92d218 warp in Game/Navigator/Player/Physics/FrameStrides (tsc 0).
- b21632ae9 rainbow beacon marker; root now leaned on local up (faceOnGround);
  its 2 flat-primitives baseline entries deleted (check:flat-primitives 0).
- 2f007516a check:tap-dash reworked: runs TimeWarp like Game.tick, wall-clock
  seconds, asserts she never passes the walk + long ones warp; pure warp
  clauses; hitch now mid-journey at full warp.
- check:nav-frame mirrors the warp (it called the removed FrameStrides.settleAt).
- DASH_CRUISE_SECONDS 3.5 -> 3.2 to absorb the ease-in; verify ARRIVE_BY 4.5
  with check:tap-dash.
- First full check:tap-dash run (before stride-time bound): all clauses green
  on seeds 5/9/13, door-to-door 3.93-4.23 s; ONE red: seed 0's pinned off-map
  journey (231.8 m) gave up 4 m from its start under the warp while the walk
  control arrived. Hypothesis: warped strides were up to 0.068 s (15 fps).
  Fix tried: DASH_STRIDE_SECONDS = 1/30 bound in dashSubsteps (aaaac2607).
  Re-test: scratchpad dest-seed.sh 0 <out> (runs the child for one seed).
- aaaac2607 also: park map draws destination ring (ParkMap deps.destination,
  TapNavigator.destination). Needs tsc.
- Seed 0 rerun with the 1/30 s stride bound: pinned journey arrives 4.13 s.
  Full check:tap-dash then: exit 0 (all clear), tsc 0, vite build 0.
- f5c63bda2 fast-forward overlay (Jim, via coordinator): src/ui/FastForward.ts,
  .fast-forward CSS at end of style.css, wired in Game.tick. tsc 0.
- PR #967 open. TODO: headless boot (dev server :5872, window.game is DEV-only)
  with scratchpad dest-boot.mjs -> beacon + blur/⏩ screenshots + warp samples;
  attach to PR; kill dev server by PID (scratchpad dest-dev.pid + listener).
