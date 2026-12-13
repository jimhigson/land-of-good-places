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
- Final: pit depth 0.5 -> 0.32, WALL_HEIGHT 1.1 -> 0.25, RIM_TUBE 0.3 -> 0.15.
  Rim top 1.4 -> 0.4 m over the floor (0.9 -> 0.08 over the middle's grass).
  Why not lower: the lawn round the pit slopes against the pit's plane
  (-0.29..+0.08 m, park 2); shallower floors poked out of the lawn (lab
  section 1 caught it on park 0 at depth 0.15).
- Pile: one jittered hex layer (`layPile`/`pileLattice`), 340 balls (lattice
  holds 361).
- Balls on the grass after landing, 16 parks: old 16 (0-9), now 48 (0-16);
  seed 4 10 -> 16. Rim 0.35 gave 81 but its floor poked out; 0.45 gave 16.
- Paving invariant exempts 'ball pit wall' (low kerb, like the fountain rim).
- Lab (ball-pit.mts) walks in round slide legs/poles beside the rim too.
- Verified: 16-park ride all land (put down 0.6-5.3 m from middle); lab 0
  wrong rays on all 16, park 5 24/24 in+out, control fails all 3; tap check
  park 0 557/557; check:exits OK; test:procgen 2401 pass; tsc OK.
- CI on 6c46799 caught two of mine, fixed in 24993c35d: check:coplanar (rim's
  flat top band vs seed 3's path -> 12-facet tube, ridge on top; coplanar OK
  16 seeds) and collider-fit reading a ball as the rim's side (balls- added to
  DRAWN_IGNORE; seed 10 wall shift 0.076). Still open (local run on
  93067503b): collider-fit NEW placeOne|ball pit wall 0.212 m, seed 4. Every
  probe meeting the wall from outside is within 1.3e-6 m of its collider
  (built from the drawn triangles); the 0.21 comes from probes starting
  inside the zero-thickness drawn cone (worstIn 0.14) fitted over a third of
  the ring. Fix: give the wall thickness, or teach the instrument thin hollow
  shells. The other 21 collider-fit entries are main's (#896).
- Seed 4 balls out at 60/90/120/144/240 fps: new 19,14,12,19,17; old
  11,8,10,4,11. 16 parks at 120: new 47, old 16.
- check:solids: 1 fail, hotel pet statue (not the pit; #896's file).
- Seen, not fixed: seed 4, crowd child Uma on a TrainTrip errand (straight-
  line steering) wedges between the rim and the chute's mouth, keeps the
  pile awake (1.0-1.5 ms step) until the errand's 60 s timeout.
- Commits be00e33ee, 6aeca2dfb, 8c9749444, 24993c35d, 93067503b.

- Preview loaded headless (af5d6e3): /slide?seed=4, 200, 0 console errors,
  she lands in one layer of balls, ~7 balls visible on the grass after.

## Coordinator's four, 12 Dec
1. Merged origin/fix/main-green-rapier (42efe1082) -> 6086db38d. Only
   Game.ts and Building.ts touched by both; git merged them clean, both
   sides' hunks present (endRide(put) and ceilings import). package.json:
   mine changed no script; parsed scripts identical to #896's, check chain
   19 steps, same set. tsc OK.
2. Wall thickness (aa8d0c19b): `wallGeometry()` in BallPit.ts, inner cone as
   before, outer face upright at the foot radius, top between; front side
   only; collider still `drawnPieces([wall, rim])`. collider-fit: seed 4
   shift 0.212 -> 0.031, seed 10 0.013, seed 9 none; full check:collider-fit
   exit 0 (no NEW/WORSE). check:coplanar OK 16 seeds. Lab park 5 24/24,
   0 wrong rays. Tap park 0 557/557.
3. Park 2 (pit at 42.98,-15.28): paving visibly runs across the pit floor,
   a sand band through the balls at grass level (0.06-0.13 over the middle,
   floor at -0.32). Screens in scratchpad park2/oblique.png, above.png.
   Not fixed: belongs with the parks PR (generation time).
4. Seed 4 crowd child: still happens after the merge. Uma (TrainTrip)
   5.78 m out, feet on the floor, touching rim/slide/balls; 177 awake at
   20 s, same as before the merge.
- 16-park ride on aa8d0c19b: all land, put down 0.6-5.1 m; balls out
  3 0 1 0 15 0 4 3 0 3 2 0 9 0 2 3 = 45 (47 before); strays 0 on all.
  Seed 15 pile 315 awake at 20 s (was 4 before the merge; same 315 on the
  merge with the thin wall): crowd child Bodhi walks through the pit 4-12 s
  after the ride (#896's crowd changes move the crowd), not a wedge.
- Lab, 16 parks (dd8463c42, sets off beside the slide when it stands on the
  bearing): 0 wrong rays on all; walking 24/24 on 13; parks 3 (23/24 in),
  7 (22/24), 12 (22/24) fail to get in from start spots hemmed in by the
  slide or castle tower. Same bearings fail at 9c62cd676 (pre-merge, thin
  wall), so not the merge or the wall. Not investigated further.

- Second merge of #896 (it moved: fairy poles, check:solids clause 4,
  slide top gate) -> 66ab7f6a6. Conflict in scripts/lib/drawnTops.mts
  DRAWN_IGNORE: kept #896's `fairy-(?:string|bulb)` and my `balls-`
  (checked by parsing the regex: balls-3, fairy-bulb ignored; fairy-lights,
  fairy-pole, ball-pit not). Scripts identical to #896's. tsc OK.

- CI on 66ab7f6a6 (run 49028648542): 49 pass, red only shards 18 and 19,
  both #896's:
  - 18 check:collider-fit: NEW side|fairy light pole 0.621 m, seed 7.
    measure-collider-fit seed 7 gives identical fairy-pole numbers on #896
    alone (515fc1f1d) and on the combination. #896 has since pushed
    e04d811f0/20ad072c4 (side drift against the solid's own up, baseline
    re-taken), not merged here.
  - 19 check:tap-dash: seeds 9, 13 dash 4.40/4.73 s (> 4.35): identical on
    #896 alone. Seed 5 pets 37.43 m on a 191.5 m route that only my branch
    draws (the pit changes NavGrid's random pairs); pinned on #896 alone the
    same route gives 37.43 m (1/60), 13.06 m (1/30). Pet stuck at the
    railway bridge (24.1, -14.4) 0.6 s, leashed to near her, then flung
    29 m back in 0.25 s to (21.4, -21.2) beside the bridge. #896's
    companion code (its 42efe1082 handoff is this bridge).

## Left
- Nothing of mine is red. Head is a handoff-only [skip ci] commit; CI'd
  sha is 66ab7f6a6.
- Remove worktree.
