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
