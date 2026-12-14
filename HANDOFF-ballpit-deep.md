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

## Next
- Commit invariant; landing table (16 parks x 60/120, and 30); validate:parks;
  cull-audit ceilings (more balls on screen); frame time in a browser; kick
  check; screenshots; PR; preview.
