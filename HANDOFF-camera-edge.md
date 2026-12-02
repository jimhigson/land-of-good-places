# HANDOFF — camera bottom edge (#790)

Branch `fix/camera-bottom-edge-790`, worktree `.claude/worktrees/camera-edge`,
draft PR #793. Dev server for this task: port **5821** `--strictPort`
(kill by PID when done).

## Status

- [x] Measure framing before any change (`scripts/measure-camera-framing.mts`,
      `MEASURE_SCEN=keys,taps,drag,zoom,tour MEASURE_ONLY=desktop|iphone`)
- [x] Root cause
- [x] First fix pushed (93fe745f)
- [ ] Preview link to main (Overseer) with numbers
- [ ] Framing check `check:camera-framing` in the `check` chain, proved red on main
- [ ] Other cameras unaffected (rides, /view, keychain, interiors, castle)
- [ ] Frame strip on `qa-screenshots` under `camera-edge-790/`

## Findings (feet/head = fraction of screen height from the top; 1 = bottom edge)

Before (main a38f4e7d), seed 5, headless Chromium at 120 fps:

- Zoom 1, every direction, keys (walk + sprint) and taps (half and 0.9 of the
  screen out): feet 0.53-0.61, head >= 0.41. Desktop 1280x800 and iPhone
  390x844@3. **The follow itself is fine at zoom 1.**
- Random 40-tap wander, iPhone: feet max 0.664 — inside an interior at
  (-600, 636), where the focus settles 5 m above her (not walking-related).
- **Zoom** (key S, toward camera): desktop z2 0.698, z3.5 0.848, **z5.5 1.045**
  (rest 0.80-0.93); iPhone z5.5 0.843.
  Cause: lift 1.25 m and walking lag 0.071*v m are fixed lengths; the frame
  shrinks with zoom. Also the lift was applied in world-Y column, not along her
  own up, which on the sphere moves her ~0.17 m of screen at 80 m out.
- **Drag to look** (#419), drag down then tap to walk: quarter-screen 0.82/0.81,
  **half-screen 1.18 desktop / 1.17 iPhone** (18 m leash = off the bottom),
  held for 3 s while she walks.

## Fix (first cut, 93fe745f)

- `cameraLead(speed, dt, zoom)`: residual lag scaled 1/zoom (zoom > 1 only).
- `cameraFocusLift(zoom)`: 1.25 m at zoom <= 1, easing to body middle.
  exhibitCamera's `rigPose` uses it (one owner).
- Lift applied up her own `upFor` (sphere).
- `holdInBand` — perspective-correct; follow held in `CAMERA_FOLLOW_BAND`
  (feet 0.80, head 0.12, side 0.80); look offset held in `CAMERA_LOOK_BAND`
  (0.90 / 0.06 / 0.90).

After: zoom 5.5 walk desktop 0.80 (guard holds), iPhone 0.718; half-screen
drag 0.90 / 0.901.

## Open questions for Jim

- Should walking after a drag bring the view home at once (his 3 s rule says
  "3 s of not dragging")?
