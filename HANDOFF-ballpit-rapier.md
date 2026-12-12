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

## Done since (11 Dec, evening)
- Pile never slept with anybody standing in it: any write to a collider wakes
  everything touching it (even the same pose). Fixes in `CharacterBody`:
  `standingStill()` (grounded, no walk, settled on a standable floor: no move,
  no write) and `pose()` writes only when the centre moved > SKIN/50 (0.2 mm;
  a crowd child wedged under the slide's mouth on park 4 trembled 0.16 mm a
  frame). `Physics.step` skips writing movers whose matrix did not change.
- Pit floor collider is the slab's hull, not its triangles (awake step
  4.0 -> 2.8 ms at 900).
- 600 balls (was 900): awake step 3.4-4.0 ms at 900, 2.0-2.4 at 600, asleep
  0.2-0.5 ms (whole world, this Mac). Balls 0.06 kg, damping 0.4, bounce 0.7.
- Slide: SLIDE_FRICTION 0.05 -> 0.01, SLIDE_AIR 0.015 -> 0.003. Air was the
  bigger brake. 16 parks: ride 10.2-17.5 -> 8.9-15.4 s to the mouth, top
  6.0-8.0 -> 7.6-10.4 m/s; stays in the chute on all 16.
- check:slide-rider exempts flight frames (SlideBody.out); green.
- (superseded) cull ceiling raise reverted; see below.
- check:flat-primitives: my lines flat-ok; 4 findings left are main's.
- Screenshots: scratchpad shots/s4-landing-3-1000ms.png (balls over the
  rim), s4-landing-5-2500ms.png (balls on the grass), park 4 (`?seed=4`).

## Coordinator's two main-red checks (11 Dec, late)
- check:cull-audit slide: balls drawn as 16 patch InstancedMeshes (2 rings x
  8 sectors, `byPatch` orders balls), each with its own bound. Ceiling back at
  main's 214,076; local 178,006 (CI ~ +12.7k). Commit 8ca4a0301.
- check:tap-open-ground park 0 (-40,-55): the tilted pit's floor sat up to
  14 cm off the lawn hole in plan; pickWalkable's steep ray fell through.
  Floor (drawn + hull) now FOOT_RADIUS + 0.3 (FLOOR_UNDER_LAWN). Park 0 green
  locally (557/557).
- PR 897 = this branch. Preview comes from the `<!-- pr-preview-comment -->`.

## Jim's preview feedback, 11 Dec: rim not solid, and lower (12 Dec)
- Walk-through cause: wall+rim collider was in KEEPS_IN group (balls and
  sliders only). Group deleted from Physics.ts; wall+rim are ordinary solids.
- Rim top 1.4 -> 0.35 m over the floor (0.9 -> 0.2 over the grass): pit depth
  0.5 -> 0.15, WALL_HEIGHT 1.1 -> 0.2, RIM_TUBE 0.3 -> 0.15. She steps over it.
- Pile: one jittered hex layer (`layPile`/`pileLattice`), 340 balls (lattice
  holds 361). Random drops jam at ~half the floor and heap over a low rim.
- Sweep (16 parks, balls on the grass after landing): old 16, rim 0.58 21,
  rim 0.40 60, rim 0.35 81. Seed 4: 10 -> 17.
- Paving invariant exempts 'ball pit wall' (low kerb, like the fountain rim).
- Commits be00e33ee, 6aeca2dfb.

## Left
- Verify: 16-park ride, ball-pit lab, check:exits, test:procgen, tap check
  park 0, then preview /slide?seed=4 headless; report to coordinator.
