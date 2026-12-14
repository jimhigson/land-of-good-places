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
  (minimax lean schedule, roll <= TRACKSIDE_ROLL_CEILING 20 deg/s per plan
  step); `aimTrackside` is the one aiming function (director + reading);
  `readTracksidePicture` + `tracksidePictureFault` are the one reading/statement
  (judge + invariant). Ceilings: tilt 10 deg, roll 20 deg/s, nadir guard 15 deg.
- Eye search widened: APPROACH_ANCHORS 4 past beat end, SWINGS +-60 deg,
  ranked by LEAN_BANDS then share; `clearsNearWall` analytic prefilter;
  last-hiding moment asked first. Planning 0.36-0.71 s/park (main 0.25-0.70).
- `cameraJudge.ts` refuses chutes whose pictures fail; new invariant
  `everySlideTracksidePictureStaysUpright` in invariants.ts (stderr note).
- `slideRider.mts`: which-way-up clause (TRACKSIDE_TILT_CEILING) + roll message.

## State
- Judge on all 16 parks: only park 8 refused (beat 7 hidden 49/91 frames) ->
  needs `LGP_SEEDS=8 pnpm run build:parks`.
- After-table (plan aim ~ her middle): scratch `upright-after2.txt`, worst
  tilt 10.0, worst roll 27 deg/s (measure script aims at an approximate middle;
  the plan aims at the trough centre).

## Still to do
prove invariant red (paste geometry), validate:parks, re-solve 8, checks,
ride /slide?seed=2 + 2 others headless, PR, preview URL.

## Scratch (not committed)
scripts/_*.mts
