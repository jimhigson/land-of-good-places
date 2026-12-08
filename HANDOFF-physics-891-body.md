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

## Done (8 Dec)

- Bug 1 fixed (626e9fab): own stepUp, Rapier autostep off. step-walk.mts
  20/342 wrong before, 0 after (mutant 108).
- Merged origin/feat/physics-891 (fc575120); dc453871's up copy kept, its
  gate on Rapier's snap replaced by an own snapDown (0dbfbb1d) because
  Rapier's snap jittered a standing body 1.8 mm into the ground..+1 cm
  (stand-still.mts). Rapier on the bench's planet ball also: footing cast
  misses at exact poses (groundHit retries 1 mm short), controller refuses a
  rise (retaken by own sweep), calls her grounded 7 cm up (grounded now =
  footing within 2 skins + 3 cm; controller-grounded bodies are put down).
- Stairs/slopes (31a5647c): stairs-slopes.mts 16/126 on fc575120 -> 6/126,
  all on a 55deg 0.5 m-riser stair. Ledge rule: edge over a floor within a
  step = grounded.
- test/collision: 48 pass + plumbBesideRadialHop `it.fails` still fails.

## Next

check:solids seed 5 clause 9; bug 2 (repro in game: library get-up/door
sprint; parade spacing from real body radii, minimal Parade.ts edit); bug 3
(check-hotel probe 33 control); the seed-5 check list; tsc + typecheck:test.
