# HANDOFF: forgiving movement (Jim, 17 Dec 2026)

Ask: more sliding collision + helpful movement round stationary solids; "walking up
the slide shouldn't need such a precise direction"; "player should basically be a
cylinder with low friction".

## Findings
- Flat walls/railings were already pure projection (86% at 30°, 50% at 60°): no stick.
- The stick was in the slide chute: its outer wall leans in over her on banked bends;
  Rapier's KCC zig-zags between floor and leaning wall and loses most of the walk
  (pushed 20° off the chute's line: 17 m in 8 s, under 1 m/s for 5 s).
- Mouth: only -10..+10° from 3 m out got in (3 of 9).

## Done (branch feat/forgiving-movement)
- `CharacterBody.slideAlong` (opt-in `slideAssist`, player only): after the sweep, on
  the floor, slides along `ground x wall` (the crease) at her full walk from 45° off
  head-on (FULL_SLIDE_DEG), projection x sqrt2 nearer; head-on stops; inside corners stop.
  Speed basis is `walkIntent` (the stick), set by Player each frame.
- `CharacterBody.wayIn` + Player.steer: thumb on stick, on her feet: if straight is
  blocked within 2.4 m, the nearest heading <= 30° (10° steps) that is clear AND
  flanked by solids on both sides within 0.75 m is taken. Both sides qualify -> none.
- `scripts/realPlayer.mts`: pushed stick reports `manualMoveActive`.
- `pnpm run measure:forgiving-movement` prints the before/after table.

## Before/after (seed 5)
see PR body. Before measured on an origin/main worktree with the same probe.

## State
- PR #942 open. tsc, typecheck:test, light static checks green; vitest lazy+collision green.
- Heavy checks queued under the shared lockf (runner script in scratchpad fm/run-checks.sh).
- Local /spawn?pos=-21.67,-40.17&facing=1&seed=5 lands in the ball pit facing the mouth.
- Left: heavy check results; preview screenshot; report to Overseer.
