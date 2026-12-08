# HANDOFF — #891, her body: step, touching, the 2 m pen

Branch `feat/physics-891-body` (from `origin/feat/physics-891` at 5c32515a),
worktree `.claude/worktrees/physics-891-body`. Run scripts with Node 26 and
`node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs`.

Three bugs, in order: (1) walking step inconsistent, (2) a body touching
something cannot walk away, + parade spacing, (3) escaping a 2.0 m pen
(check-hotel probe 33 control).

## Findings

- **Bug 1 root cause (traced 8 Dec):** Rapier's own autostep, at 0.72 m,
  frame 54: her move (autostep on) went from x 0.3688 to 0.4242 at the floor,
  i.e. 0.044 m *into* the block's face (autostep's nudge, then snap-to-ground
  dropping her back past the edge). Her ground probe, cast from inside the
  block, hit the block at toi 0, so `support` became the block's corner
  (0.72). `pushOut` put her back. Next frame autostep lifted her 0.61 m and
  the "a step is only a step" check measured from that support: 0.72 - 0.72 =
  0 → accepted, and she rode the edge up. The controller with autostep OFF
  stops her correctly (moved 0.0013 m), so the fix is to own the step.
- Rapier `castShape` hit: `witness1` = world point on the collider hit,
  `normal1` = its outward normal, world space.
- Queries see a static only after `physics.step` (flush is not enough).

## Plan for bug 1

Autostep off. Own step in `CharacterBody.move`: only from the floor (grounded,
not rising), only when a wall-like contact held her back; up by step+margin,
across by the walk, down; accept only a walkable contact whose height over the
floor she stood on is <= step; if the contact is the edge at too steep a lean,
nudge across until it is standable, then re-check.
