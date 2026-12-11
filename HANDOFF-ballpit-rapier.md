# HANDOFF: ball pit on Rapier (+ faster slide)

Branch `feat/ballpit-rapier`, worktree `.claude/worktrees/ballpit-rapier`.

## Task
Balls become real Rapier dynamic spheres in the shared world; delete
`ballPhysics.ts` and its test; no invisible walls; her slide body's arrival
throws them; strays go home unseen; measure step cost. Addendum: make the
slide faster (less friction/air), check she stays in the chute on 16 parks.

## Decisions so far
- World has zero gravity (characters do their own). Each ball gets a
  persistent `addForce` = m g along the pit's down, set once (Rapier forces
  persist across steps and do not keep a body awake).
- New collision groups in `Physics.ts`: LOOSE (balls; meet everything) and
  KEEPS_IN (the pit's wall+rim: stops balls and sliders, not walkers, since a
  child wades in over it; from the pit floor the rim is 1.4 m and her jump is
  1.28 m, so a solid wall would trap her). Every question (queries, the
  character controller) asks with groups that skip both: a ball is never in
  anybody's way, she wades through and her collider shoves them in the step.
- Spawn: random sequential deposition (each ball dropped onto the floor or
  the balls below, lowest of k tries), created asleep: no warm-up.
- Baseline slide (origin/main, scripts/physics/slide-ride.mts, 16 parks):
  ride 10.2-17.5 s, top speed 6.0-8.0 m/s, speed at the mouth 4.0-5.8 m/s.

## Prototype numbers (node, this Mac, standalone Rapier world)
- 900 balls all awake: ~2.2 ms/step at 4 solver iterations, ~1.7 at 2,
  ~1.35 at 1. Asleep: ~0.1 ms. 600 balls @2: ~1.0 ms; 450 @2: ~0.75 ms.
