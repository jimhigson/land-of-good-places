# HANDOFF — ballpit-deep (follow-up to #906/#909)

Branch `feat/ballpit-deep` off main 71a5ec645 (#909 squash-merged). Worktree
`.claude/worktrees/ballpit-deep`. Engineer; coordinator merges. Do not merge.

## The ask (Jim on #909's preview, via the coordinator)

- "the ball pit also needs to be like 4 balls deep. Make the walls twice as
  high and make the ball initial positions start as domed, with more on the top
  than in the middle" — reverses 11 Dec's "walls lower"; Jim's newer word stands.
- "while in the ball pit with balls in front, the action label should be 'kick
  balls' and pressing this should send them flying too"
- Leave cameras.ts alone (sideways camera is another agent's).
- Also: frame time (8.3 ms budget; 30 fps floor must work), re-measure the
  landing table, validate parks (re-solve only rejected, say why), extend
  `test/procgen/invariants.ts`, preview URL with `/slide?seed=N` and a `/spawn`
  in the pit. One PR.

## Reading so far

- Pit sizes: `src/world/building/ballPitSize.ts` (wall 0.25, rim tube 0.15,
  rim top 0.4 over the floor, floor 0.32 under the grass). Ball count
  `BALL_PIT_COUNT` 600 in `core/constants.ts`. Ball radius 0.28 (`BallPit.ts`).
- She wades: the controller ignores balls (LOOSE group), stands on the pit
  floor, steps over the rim (`BUILDING_STEP_UP` 0.62). Jump apex 1.28 m.
- Hop button: `src/ui/ScreenControls.ts` (label 'hop' / 'hold to fly').

## Plan

1. Wall 0.25 -> 0.5; rim tube slimmer (0.1) so the rim top is 0.6 over the
   floor, still under her 0.62 step (she must be able to walk out — prove it).
2. Pile: one full lattice layer, then extras dropped into the lowest spots
   within a shrinking radius -> a dome, 4 deep at the middle. Measure frame
   time with the pile awake (slide-ride.mts) and pick the count.
3. Kick: in the pit with balls in front -> hop button reads 'kick balls';
   pressing jump kicks (impulses on the balls in front), no hop.
4. Landing table, validate:parks, invariant, checks, preview.

## Done (14 Dec, afternoon) — commit 077653e3c + invariant (uncommitted at time of writing)

- Rim top 0.8 over the floor (wall 0.65 + tube 0.15). Inside of the wall is a
  41° slope from `BALL_PIT_WALL_INNER_FOOT_RADIUS` (7.6) to the top (8.35):
  she walks up and out (maxClimbDeg 50); her route map plans no hops, so an
  upright 0.8 m wall would have trapped tap players.
- Floor 0.55 deep (was 0.32): rim 0.25 over the middle grass. The lawn round
  the pit dips 0.29 under the middle on park 2; `BALL_PIT_STEP_IN` (step - 8 cm)
  bounds rim-over-lawn; the manifest's `level.under` = min(depth-0.03,
  STEP_IN - rim over middle) = 0.29, numerically identical to before, so no
  park should be rejected for it.
- ball-pit.mts (walk in/out 24 bearings): parks 2 and 5, 24/24 in, 24/24 out.
  With the floor at 0.32 the rim was 0.48 over grass and 4-6 bearings could
  not get IN (the low-lawn side) — that is why the floor went deeper.
- 1100 balls (`BALL_PIT_COUNT`), dome: lattice layer then `lowestSpot` with
  `domeLift` (DOME_RISE = 3 layers). Park 2: middle top 2.11 m over floor
  (four layers = 1.93), by the slope 1.29.
- `fitToWorld()` (called by World after flush) re-lays the heap leaving out
  spots inside any fixed solid but the bowl. Park 2: one ball would have been
  in a fairy-light pole.
- Kick: `BallPit.ballsInFront/kick`, zone `ball-pit-kick` in
  `Building.ballPitZones` (chip "Kick balls", glyph 🦶, E on a keyboard),
  `Player.kickBalls` leg swing.
- Physics step, 120 fps, slide-ride: awake 3.42 ms (p95 4.2) parks 2 and 5;
  main's 600 was 2.3-2.6 (p95 4.8-5.3). Asleep 0.2 ms.
- Invariant `theBallPitHeapIsDeepDomedAndClear` (test/procgen/invariants.ts):
  four deep, dome, no overlaps, none away, none in a solid + control (fresh
  BallPit laid without the world). Mutations proved red: no fitToWorld,
  DOME_RISE 0, 600 balls.

## Done (14 Dec, evening) — b15a9cb67

- Invariant committed (13874d199).
- `check:ball-pit-kick` (scripts/check-ball-pit-kick.mts), in `check:shard-2`
  (parsed). Park 5: 27 kicked, 21 rose 1 m, furthest 4.8 m; control on the
  lawn 0 rose, leg 0. Red with a dead kick (exit 1). KICK_HIGH 3 = the whole
  column: kicking only what is under her waist sent 2 of 22 up.
- **Ball blast at 30 fps** (park 14, slide-ride --fps=30): balls pinned under
  her 10 kg pieces thrown at 59/93 m/s, 112 out of the bowl. Not her guard, not
  look-ahead: solver mass ratio. 8 solver iterations still 38 m/s. Balls
  0.06 -> 0.15 kg (BALL_MASS): none over 15 m/s. launch-hunt.mts got BALL
  BLAST (>25 m/s) and `--ball-mass=`.
- Landing table land1 (0.06 kg): 60/120 all 32 land in, longest 11.8 m (was
  13.0). 30 fps: parks 0 and 8 thrown out in the chute = #907 (open, predates).
- Hunts at 30 fps (rides=6 rng=3, parks 14 2 1 15 13): every remaining
  failure at 0.15 kg is #907 (thrown out in the chute); 0.06 kg also CLIPped
  once on park 15 (legs 0.112 into the floor).

## Done (14 Dec, night) — 5f34aca17, c5a4a54de

- BALL_MASS back to 0.06: the 0.15 kg "fix" was confounded (mass changed
  without the pull). The 30 fps ball blast does not recur with the at-rest heap.
- **Heap stacked as balls stack** (`layPile`): hex first layer, each layer
  over the hollows, a spot taken only on three present (and, for layer 1,
  firm) balls; dome by `domeLift` (DOME_STEP 1.8): 4 deep in the middle 2 m,
  1.93 m top. Laid at rest: nothing settles at boot.
- **Rapier root cause**: bodies slept before their first step have no
  contacts; woken, balls fall through each other. Now created awake and slept
  after 2 updates (`restAll`, REST_AFTER_UPDATES).
- **Parks 0/5/9 (slide legs in the pit)**: `flush()` steps with the first lay
  (balls inside legs) and fitToWorld kept their speed; let lie, the whole heap
  moved up to 1.5 m. fitToWorld now zeroes linvel/angvel: <= 6 mm on 0/2/5/9.
- `check:ball-pit` (renamed from -kick, in shard 2, parsed, chain-coverage
  exit 0): part 0 heap still + control; red with the speed kept (42.6 mm, park
  5). Kick landing measured at 3 s (mid-air at 1.5 s): 3.2-7.9 m, KICK 5/8 kept.
- Invariant: `restsOnThree` clause + per-ball 2 mm lift control.

## Coordinator's second brief (14 Dec, night): the landing must read as physics

Jim: *"she just appears at the bottom of the slide, not like a real physics
model slowed down by the balls"*. Done = she ploughs in, the balls brake her
visibly, she comes to rest IN the balls and gets up where she lies; no wipe,
no snap. Ride 3+ parks and look at frames every ~0.2 s; kick from a /spawn in
the pit. RULES: one headless browser at a time, close it; at most 3 sims at
once; kill everything by PID. Do not merge; Jim approves the preview.

## Done (14 Dec, late) — abf5bf428 .. aa46dc320

- Hand-back at rest: `SLIDE_LANDED_SPEED` 0.4 for `SLIDE_AT_REST_FOR` 0.3 s
  (was 1 m/s, moving), patience 5 s; no velocity on the put-down.
- `Player.lyingPose()` / `getUpFrom()` (GET_UP_SECONDS 0.8): her drawn self
  rises from the lying pose, walk and jump held. Laid in `settleOnBody`'s
  wake (`holdGettingUp`), parts restored first thing in `update`.
- Game: after a landing in the balls (`onRideChange(false, true)`), no iris:
  `glideHome` swings the view round her from the ride's last shot to her own
  camera over 1.2 s (focus on each camera's line of sight nearest her). Iso
  camera snapped to her first (it lagged: the glide flew out past the pit).
- `check:slide-rider` clause: head step at hand-back and during get-up <=
  0.1 m/frame, upright after 1.5 s. Green 0.000 / 0.056 m; red with
  getUpFrom removed: 1.232 m (exit 1).
- slide-ride.mts: BRAKE ledger (balls' contact impulses along her way vs all
  she lost) + `--control=no-balls` (balls read 0 on parks 2 and 5). 120 fps,
  16 parks: balls take 60-104% (median ~89%); park 4 read 20% because of the
  bug below; 73% after the fix.
- **Bug found and fixed: `BallPit.bringHome` slept a moving pile.** Park 4: a
  crowd child (Vera) waded through the heap while she rode, a ball went over,
  bringHome ran (she was 30 m+ off) and restAll slept the pile mid-tumble;
  0.4 s later 558 balls went through the floor at 26 m/s. Now sleeps the pile
  only if no in-bowl ball was awake. check:ball-pit part 3 (stir the heap at
  2.5 m/s, 5 strays over the wall, her 40 m off): green 1-2 mm / 2.6 m/s; red
  with the old rule 1280 mm / 21.7-26.5 m/s (parks 2 and 4).
- KICK_SPEED 5 -> 6.5: park 4's furthest kicked ball came down 2.89 m (< 3).
- Landing frames (dev server :5877, window.game is DEV only): scratchpad
  bp/deep/landing/{2,5}/, sheets landing/sheet-*.png. Park 9's shoot timed out
  on a screenshot (load?) — retry. The trackside camera is rolled ~70° on the
  last shot (cameras.ts, the other agent's).

## Done (14 Dec, evening 2) — 138ea38d9 and after

- KICK_LIFT 11 (was 8), KICK_SPEED 6.5: all 16 parks kick >= 3.6 m.
- Landing frames, slow motion (0.25x), every 0.2 s, dev server: scratchpad
  bp/deep/landing/sheet2-a.png, sheet2-b.png, sheet5.png, sheet9.png and
  landing/<park>/lab-NN.png. She ploughs in and slows over ~2 s (park 9:
  9.7 -> 0.1 m/s in 1.6 s), handed back at rest, gets up, view swings round.
- Kick in the browser (shoot-kick3.mjs, park 2, 4 m out, heap settled): chip
  "Kick balls"; 15 rose 1 m, 9 rose 2 m, top five 7-8.4 m, fastest 13.8 m/s.
  From the game's camera only the high ones read: kick3-full.png.
- land4 (16 parks x 30/60/120): only park 15 @60 is new: lip launch (as main)
  then slides down the dome's far side to the wall, rest 7.6 m (> 7.38).
  Ball material (bounce 0.2, grip 0.9, spin damping 4) does not fix it.
  30 fps parks 0/4/7/8 and 120 fps park 9 are identical on main. Commented
  on #907; landing.ts doc updated.
- /spawn into the heap on load: ball at 29.7 m/s (long first frames). Node:
  10-15 fps gives 12-16 m/s on branch AND main; walking in is fine. #917.
- Perf (M4 Pro, quiet): node step awake 3.5-4.3 ms (main 1.7); browser prod
  landing window CPU p50 8.9 / p95 10.1 ms (live main 6.6 / 7.4). Heap sleeps
  ~8 s after she stands still with pets. BALL_PIT_COUNT doc rewritten.
- Dev server :5877 killed. Preview :5878 PID in scratchpad preview.pid.

## Done (14 Dec, night 2) — 7a2b83cb6 .. 268b8e3b1 (PR #918)

- 7a2b83cb6: fitToWorld ends with notePlaced + flush. Moving the balls by
  hand after the park's flush left Rapier's query tree stale: collider-fit
  lost 8708 sides park-wide (boundary pillars 0.42 m off).
- e58255dc9: the wall's collider closed underneath (wallUnderside, undrawn:
  drawn it would share the floor's plane, check:coplanar). collider-fit's
  outline slice ran in under the tilted wall's foot and met the back of the
  sloping inside: placeOne 0.172 m on seed 1 though collider == drawing to
  the mm on every line (ray probe). Now 0.078 m, no other key moved;
  MUTATE=shift reads the wall 0.09-0.16 m. An instrument fix (outermost face,
  skip non-side faces) was tried and REJECTED: it moved a dozen other kinds
  both ways (would need a baseline re-take).
- dca92b6f3: the laid heap sleeps at once after two microsecond steps (not two
  frame-length updates). Chrome 6x throttled + swiftshader, park 5: before,
  balls to 16 m/s on the first frames and the whole heap awake ~10 s at full
  cost (CI shard 11 claw frames p99 25.6 ms vs main 10); after, 0 awake from
  frame 1. One pass is not enough: seePlaced's put-back wakes every ball at
  the next step (1057 of 1100). Woken where it lies, <= 3.7 mm in 1 s.
  check:ball-pit green; rides p2/p5/p9 @120 unchanged.
- 268b8e3b1: check:castle-towers' gap: a negative contact distance stands only
  if her body intersects the stone. Trimesh contact read from a triangle's far
  side (+0.0101, -0.0101, +0.0104 m on consecutive frames, normal reversed).
  Main + one extra microstep reproduces the red. Control: body 3 cm nearer
  -> all four turrets fail.
- Local procgen failure (scatterDecoupling-canonical, 24 M steps) was my own
  concurrent source experiments making the shipped park file stale (live
  solve). Isolated: passes on branch, pre-fix and main.
- Probes kept in scratchpad bp/deep: awake-probe.mjs, wake-trace.mjs,
  scratch-bp-copy2/ (wall-line, wake-after-lay).
- CI on 268b8e3b1: all 54 checks green (claw desktop p99 9.0 ms, worst
  10.6; castle-towers 0.000 m; collider-fit OK). Local: test:procgen 71/71
  files green; check chain red only at check:prebuilt-park (probe solve
  killed at 1800 s under load avg ~20 from other agents); alone it passed
  in 167 s. Steps after it in the chain ran on CI only.
- Landing re-shot at head (park 2, dev server): unchanged — scratchpad
  bp/deep/landing-head/2/sheet-head2-small.jpg.

## Coordinator's third brief (14 Dec, late night)
1. KICK must read as a spray from the game camera, prod build, sheet every
   0.1 s: dozens of balls well above her head, arcing out. Real impulses.
2. LANDING VIEW: wait for the coordinator to say fix/slide-cameras-upright is
   finished, merge it in (do NOT edit cameras.ts), then shoot the landing at
   1x and 0.25x from the game camera, prod build, parks 2/5/9: every frame
   upright; leave mouth, hit heap, splash, slow, rest, get up.

## Done (14 Dec, late night) — 1e895a968 .. (PR #918)
- 1e895a968 KICK as a spray. Root cause of the weak kick: 43 balls each at
  its own random speed, nearest hardest, so they rammed each other and the
  heap and stopped 0.5 m on (median). Now a fan 3.5 m long, 0.8 -> 2.5 m
  half-width, every ball given the velocity of where it lay (along 3 -> 7
  with distance, up 7 -> 13 with height, aside +-2.5 at the fan's edge,
  15 % jitter): a field that only spreads, so nothing catches anything.
  Park 2: 144 kicked, 105 over her hat; park 9: 110 / 70.
- 00e573447 check:ball-pit: 24+ balls a metre over the top of her (mesh
  bounds, 2.12 m) at the end of 6+ of the first 10 tenths. Proved red on the
  OLD kick, park 2: tenths 0 5 13 16 21 22 21 20 19 19, FAIL. (At her top
  rather than a metre over, the old kick passed, so the bar is a metre up.)
  New kick, all 16 parks: 8-9 of 10 tenths, peaks 59 (park 9) .. 108.
- d42009f6f heap sleep fix, found by the 16-park run (park 10 part 3 red,
  1280 mm into the floor). bringHome(settle) -> restAll -> sleepAll after two
  full-frame steps left ball 125 (lying on the floor) marked asleep AND
  falling through it; 162 more followed. Now restAll ends in sleepHeap()
  (sleep + microstep, twice — same as fitToWorld). All 16 parks green.
- Prod-build shots: scratchpad bp/deep/spray/shoot-spray.mjs drives a
  VIRTUAL CLOCK (init script owns rAF + performance.now after the park is
  up), so frames are exact 1/60 s steps however slow headless GL is. No
  window.game needed: /spawn?seed=N&pos=x,y,z&facing=deg (from
  scratch-kick/where.mts in bp/deep/spray), wait for "Kick balls", press E.
  Sheets: bp/deep/spray/kick-p2-away-sheet.jpg, kick-p2-across-sheet.jpg,
  kick-p9-away-sheet.jpg (park 9: the slide's ladder hides part of it).
- Scratch probes must NOT live in the worktree's scripts/ during a check
  run: check:flat-primitives scans untracked files too (red, 7 sites).

## Camera change of plan (coordinator, 14 Dec late night) — 7ec006f14, c30fa0e9d
- fix/slide-cameras-upright is CANCELLED: do not merge it, do not re-solve.
- 7ec006f14: trackside aims about upFor(eye) (not shot.up); chase lens
  re-aimed after rideView.update (Building.levelTheChaseLens): same position,
  same look direction, up = upFor at the lens. upFor not +Y: the park is a
  sphere, +Y leans ~14 deg at the slides.
- check:slide-rider went RED: trackside roll 11.57 deg/frame (seed 5, frame
  302, allowed 0.5). c30fa0e9d: panAxisFor now measures spin about upFor(eye)
  so the search refuses spinning eyes -> 1.65 deg/frame (beat 7, frame 854),
  STILL RED. Every trackside beat twists 0.8-1.65 deg/frame in its last
  ~0.3 s: eyes are >= 55 deg up (TRACKSIDE_ELEVATION_FLOOR), and an upright
  head cannot track a fast subject passing under it without turning the
  picture. That judge change also moved every trackside eye; on park 9 the
  landing eye now sits behind a slide leg for ~0.7 s (frames 10.8-11.5 s).
  Waiting on the coordinator's decision.
- Shots (prod build, virtual 120 fps clock, shoot-ride.mjs + sheet.sh in
  scratchpad bp/deep/spray): ride-p{2,5,9}/ (every 0.025 s), sheets
  ride-p2-every-0.5s.jpg, landing-p{2,5,9}-every-0.1s.jpg,
  landing-p{2,5,9}-quarter-speed.jpg.

## Camera, final call (coordinator, 14 Dec night): exactly 7ec006f + the glide fix
- Jim rode the 7ec006f preview: gimbal cameras, world up via upFor, nothing
  else ("who cares if a support blocks the view for a tiny time?").
- 0efc3a900 REVERTS c30fa0e9d (it moved every trackside eye); src/ was then
  byte-identical to 7ec006f14. Of CI's four reds on 2fff669, three were
  c30fa0e9d: Park 4 still accepted + Procgen shard 5 (seed 4 beat 5's moved
  eye lost her behind the castle 80/93 frames; 7ec006f's eye sees all 93),
  and Checks shard 1 (flat-primitives baseline LOOSE: c30fa0e9d deleted
  cameras.ts's UP const). Shard 2 was the old 0.5 deg/frame turn clause.
- 7da80df8e: check:slide-rider's turn clause replaced by a no-roll clause
  (right vector square to upFor(eye) within 0.1 deg, every trackside and chase
  frame). Green 0.0000/0.0000 over 855 frames. Red with cameras.ts@958b1ff40
  (shot.up) + levelTheChaseLens removed: 73.545 deg (frame 626) / 11.892 deg
  (frame 613). No whip clause (coordinator).
- Legs view-test work DROPPED. Survey kept in scratch bp/deep/spray/survey/:
  legs moved no eye on 16 parks; park 9's blocker was a sky cruiser pylon.
- da025c9b5: Jim's "suddenly jumps" after the slide. Game.advanceGlide did
  glideTurn.slerpQuaternions(_still, glideTurn, k): three copies `a` into
  itself first, so the swing was always identity; the glide kept the ride's
  bearing and the normal camera took over 21.18 m / 13.40 deg away (park 2).
  Fixed with a separate glideSwing. Per-frame logs (dev, log-glide.mjs +
  glide-steps.mjs in scratch): handover step now 0.012-0.024 m, under every
  glide step, parks 2/5/9.

## Next
- CI on #918 to all green; newest preview links (/slide?seed=2 and the
  /spawn kick link) loaded, 200, no page errors.
- Prod-build 0.1 s landing+glide sheets, parks 2/5/9 (shoot-ride.mjs with a
  start time; sheet.sh).
- PR #918 waits for Jim's yes on the preview. Do not merge.
- Remove worktree bp-main-control (clean, detached on origin/main).
