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
- (update as commits land)
