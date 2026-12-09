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
