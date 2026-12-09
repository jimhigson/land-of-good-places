# HANDOFF — #891 body, round 2 of reds (feat/physics-891-body2)

Worktree `.claude/worktrees/physics-891-body2`, off origin/feat/physics-891
c00e9ca8. Brief: coordinator's 5 items (pushOut through walls; parade
form-up on her + train step-off; walk-reach honest-climb; doorframes from
take-off; check:solids core clause 2 / 7 / sofa / lift-start one-ways).
Do not touch Physics.clearAt, slide cameras, parks/. Merge
origin/feat/physics-891 hourly. Seed 5. Logs: session scratchpad `b2/`.

## Findings
- Item 1: a bare bench (scripts/physics/shove-wall.mts: wall 0.1/0.4 m,
  her 0-5 cm off it, pet 0.55-0.86 m overlapping 5-60 cm, slant 0-50°, at
  the origin and at (-588, 860)) does NOT reproduce: 0 of 720 into the wall;
  control 0 of 720 left in the pet. castAlong does stop at a wall within its
  skin. Baseline check:exits running to find the real mechanism.
  Bench extended to gaps 0 / -3 / -8 mm (her already in the wall's skin): 0 of
  1260. The real one (check:exits trace, `EXITS_TRACE=x,z`): hotel.garden walk
  from (-588.50, 1646.75), heading 135°: still for 0.8 s, then ONE afterStep
  pushOut moves her (0.027, 0.001, 0.276) into the "hotel wall" with the
  Keeb-Kerb round her. Next: that wall's collider shape (trimesh/compound?).
- Item 3 (walk-reach) ROOT CAUSE = the instrument: the ground under her was
  cast from 2 m up WORLD y at her (x, z); on the planet that ray comes down
  2 sin(lean) m off her middle (0.35 m at the bridge) and reads the step
  beside her. Cast down her own column: 52,238 -> 32, and those 32 are her
  feet ABOVE the tread under her middle (by <= 0.330 m: her round bottom on
  the nose of the next stair, castle entrance steps). Clause restated: refused
  = UNDER the surface by > ON_IT; "past it" counted + said. Plain run exit 0.
  Proofs: MEASURE_WALK_REACH_COLUMN=world-y (old ray), MUTATE=no-step.
- Item 4 (doorframes) DONE 239c4bfc: clause measured from take-off; castle 0
  changed (6 excused, take-off 0.21-0.38 m); DOORFRAMES_PROVE=takeoff-from-floor
  -> 6 of 156, exit 1.
- Item 5 clause 7 ROOT CAUSE = the instrument: her body is held 0.629-0.630 m
  off the leash's face (measured, every one of the 83), but the gap was read
  on the grass IN PLAN, where the ground leans 23-26° (x cos) and her height
  projects in (x R/(R+h)): 0.54-0.57. Restated: her bottom sphere's middle
  against the edge's own face (the plane through the planet's middle and the
  edge tangent). SOLIDS_EDGE=plan asks the old way (red).
- Item 2 plan (patch at scratchpad b2/parade-room.py, not yet applied):
  CrowdBody.putDownIfRoom (never stands it inside anyone); a member with no
  room waits in her backpack (body off, popped away), asks every 0.25 s at
  its place in the line, pops out when there is room.
