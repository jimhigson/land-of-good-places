# Handoff: slide trackside cameras keep the park upright

Branch `fix/slide-cameras-upright`, worktree `.claude/worktrees/slide-upright`.

## The ask
Jim on park 2: "why does the camera go on its side at the end of that run?"
Every trackside picture must keep the planet's up (at the eye) near the top of
the picture, without #680's flip or a spinning picture.

## Cause (measured)
`SlideShotDirector.update` set `camera.up = shot.up`, and `shot.up` was
`panAxisFor`'s normal to the fan of sight lines. When she moves down/away
across the frame (a vertical fan) that normal is horizontal, so the picture's
up is horizontal: on its side. `pnpm run measure:slide-upright` on main
(director's own camera, 60 Hz, all 16 checked-in parks): worst tilt 50-180
degrees on EVERY park (park 2: 178.5 deg on beat 7, the ball-pit shot), worst
roll 8.5-12.7 deg/s. Before-table: scratch `upright-before.txt`.

## Fix (committed, pushed)
- `slide/cameras.ts`: pan about `upAt(eye)`; `uprightTwists` + `leanFor`
  (minimax lean schedule holding roll <= 20 deg/s for her ANYWHERE across the
  trough: middle and +-RIDES_ACROSS); `aimTrackside` is the one aiming function
  (director + reading); `readTracksidePicture` + `tracksidePictureFault` are the
  one reading/statement (judge + invariant). Ceilings: tilt 10, roll 20 deg/s,
  nadir guard 15 (all over every place across the trough).
- Eye search widened: APPROACH_ANCHORS 4 past beat end, SWINGS +-60 deg,
  ranked by LEAN_BANDS then share; `clearsNearWall` analytic prefilter;
  every-frame lean/nadir before rays; last-hiding moment asked first.
- Lens 30 -> 20 deg (steady upright eyes stand further off; at 30 she was half
  the size: median worst share 0.58% vs main 1.12%; at 20: 1.30%). Share score
  scaled by `lensGain`, not re-measured.
- `cameraJudge.ts` refuses chutes whose pictures fail; new invariant
  `everySlideTracksidePictureStaysUpright` (stderr note). Proved red twice:
  scratch `red-A.txt` (up = world X, seed 2: tilt 93.6) and `red-B.txt` (lean
  dropped, seed 5: roll 84.2 deg/s); geometry in `red-geometry.txt`.
- `slideRider.mts`: which-way-up clause (TRACKSIDE_TILT_CEILING) + roll message.

## Real rides (check:slide-rider, LGP_SEED=N) with 20 deg lens
0, 2, 5, 12 pass: body >= 0.65-1.32%, roll 0.27-0.39 deg/frame (gate 0.5),
tilt <= 7.9. Seed 13: one frame (628, t=0.988) the near lip grazes the line to
her body origin (she rides 0.76 m up the outside wall at the mouth); main is
clean there. Not CI-gated (CI rides seed 5). Reported, not fixed.

## State (after #909 merged, 14 Dec)
- origin/main 71a5ec645 (#909, all 16 parks re-solved) MERGED into the branch
  (merge commit db291b79d, no conflicts; check chain parsed equal + my one
  added script).
- Before/after tables on #909's parks: scratch `upright-before-909.txt`
  (main: worst tilt 85-180 on every park) and `upright-after-909.txt`
  (branch: worst tilt <= 7.0, roll <= 18.3 deg/s).
- Nadir: 10 deg floor, 15 preferred (ranking tier). Judge: 13/16 filmed; 4, 6,
  9 need re-solve. validate:parks running (scratch validate-909.txt); then
  `LGP_SEEDS=4,6,9 pnpm run build:parks`.
- Old-parks re-solve of 8/11 was abandoned (superseded by #909).

## Still to do
re-solve rejected; fix lean counts in TRACKSIDE_TILT_CEILING doc; final
after-table; checks + test:procgen + build; PR; preview URL /slide?seed=2.

## Scratch (not committed)
scripts/_*.mts; main comparison worktree .claude/worktrees/slide-upright-main
(remove at end).
