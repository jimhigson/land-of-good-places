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

## State (14 Dec, later)
- #909 merged in (db291b79d). Parks 4, 6, 9 re-solved for upright eyes (435a89208).
- Runtime roll limit (e29867cf0): aimTrackside clamps the lean so the real
  picture turns <= TRACKSIDE_ROLL_LIMIT 24 deg/s; she rides up to 12 m/s vs the
  plan's 6.5 (parks 8, 13 rolled 0.53/0.62 deg/frame before; 0.400 after).
- Seed 4 real ride: 2 frames (646-647, start of beat 5) the near lip grazes the
  ray to her body (she rides 0.27 m across, 0.11 up). Plan torso model margin;
  not CI-gated (CI rides seed 5). To report, not fixed.
- NEW ASK (Jim via coordinator): landing shot. Last shot now = landing's:
  starts LANDING_LEAD 3 m before the mouth (chase before it runs on), plan goes
  past the mouth (ridersLanding: mouth heading, ballistic then lawn, out to
  SLIDE_LANDING_RUN 13 m), extra eye family (LANDING_BEARINGS etc.), eye >=
  LANDING_STANDOFF 12 m from landing points (fault in tracksidePictureFault),
  lean read past the mouth by flown distance (LandingSpan). New invariant
  theSlidesLastShotWatchesHerLand. Commits e646947fe, a88d21b63.
- Judge at 12 m: 14/16; parks 0, 8 re-solving (scratch build-0-8.txt, 2 lanes).
- check:slide-rider (scripts/lib/slideRider.mts, uncommitted at time of
  writing): flight frames recorded into roll/tilt lists, cut-away and sight-line
  clauses, landing pixel samples count for the landing beat.
- Frames: scratch landing/clockride.mjs with ?clock= + __checkClock.extend.
  Dev server on 5893 (kill by PID when done). One browser at a time; <= 3 heavy
  processes (Jim's load rule).

- check:slide-rider landing clauses committed (d8e8c61c5); park 2 exit 0,
  107 flight frames on the landing shot, 0 cut away, nearest 13.5 m.
- Park 8 re-solved (b81cfc5b6). Park 0's re-solve was stopped (restarts kept
  failing for unrelated reasons; re-run under the leg rule below).
- FOUND (coarse frames, park 5 at 16 s): a slide LEG hid her landing. Legs
  were in nobody's occluders (plan, park clause, rider). Measured with
  scripts/_legs.mts (controlled): landing shot behind a leg on parks 0/1/5/6
  (16, 23, 74, 20 of 150 frames). The leg stands IN the 8 m ball pit ~12 m out
  on her line (chute loops over the pit). Legs stand inside the pit on parks
  0/1/5/6 at all (pre-existing on main, #909's bigger pit) - report, design call.
- Fix: 96f341c1b - plan past [chute, legs]; Building.slideSightBlockers (chute,
  legs, castle) is the one list for parkFacts + slideRider; drawSlideSupports.
  5454b4956 - legs.ts refuses a leg that hides her from the chute-only plan's
  eyes (tracksideHiddenBy) => game eyes == judge eyes. Refuses exactly the one
  blocking leg on 0/1/5/6, none elsewhere.
- Red: validate old park 5 exit 1 (beat 7 cannot see her 62/150; scratch
  red-C-legs.txt). Leg-aware rider on old park 5 exit 1 (28 of 352 trackside
  frames hidden; red-D-rider-legs.txt); the same park read 0 hidden before.
- Re-solved + committed: 5 (2381705ad), 1 (acf8e9bb7; same layout, the one
  leg moved ~1 m). 0 and 6 still solving (build-0-1-6.txt).
- Real rides with legs: 5 exit 0 (85 flight frames, nearest 14.3 m), 13 exit 0
  (114, 13.4 m), 2 exit 0 earlier (107, 13.5 m).
- Frames every 0.2 s (scratch landing/): fine2 (6-12 s), fine13 (11.6-16.8),
  fine5 (10.6-16.4, re-solved park), sheets *-sheet.png. Before: coarse5/f-16.0
  (leg hides her, old park 5), coarse2 (old chase close-up of her face).
- Vite 5893 killed. Validating the other 14 (validate-14.txt, 1 lane).

## State (14 Dec, evening)
- Parks 0, 6 re-solved (1a76febe0), tilt-ceiling doc counts (048cf95d7),
  flat-ok markers (63418bda7).
- Park 5 re-solved whole (restart 3) BROKE check:hotel (walk-past probe:
  hotel 56 m out on a slope) and scatterDecoupling-canonical. So 72f35e911
  puts back MAIN's park 5 (restart 7) and re-decides only its slideLegs under
  the leg rule (game's planSlideLegs at the same point in the same build; done
  with a scratch env patch in built.ts, not committed). One leg moves
  (-20.65,-47.93) -> (-22.48,-47.49); rest of the file is main's byte for byte.
  Seed 5's four slide camera clauses pass. Manifest line still main's: re-stamp
  with `LGP_SEEDS=5 pnpm run build:parks` (validates + re-stamps, no solve).
- A wider landing-eye search was tried and DROPPED: with main's legs no eye
  within 30 m sees her past chute + legs (the "found" eye was the fallback).
  Planning past the castle too was tried and dropped: the park clause already
  refuses any chosen eye the castle hides, so it bought nothing. Kept:
  every-frame landing standoff in the plan's try loop (cameras.ts).
- validate:parks all 16: 15 accepted, 5 refused only by the manifest guard
  (file sha). Proven the solver's own: park-file-probe `solve` at restart 7
  under this source == parks/5.json decision for decision; digests
  af168a22bfe9ee84 / 1a236b13c9009940 both. Stamped with stampManifestLine
  (c84a369ad); validate seed 5 accepted 119 s. build:parks can't: it re-solves
  from restart 0 and lands on restart 3.
- measure:slide-upright: only park 5 changed, 0.3 deg / 14.9 deg/s.

## Still to do
rider on 5 (CI seed); red re-run seed 5; frames every 0.2 s on main's park 5
(replace fine5); re-measure table row 5; check + test:procgen + build; PR
(draft ok); preview /slide?seed=2; report to coordinator with frames. Nothing
visible merges until Jim says yes. Don't edit src/procgen/test while a
solve/validate runs.

## Scratch (not committed)
scripts/_*.mts; main comparison worktree .claude/worktrees/slide-upright-main
(remove at end).
