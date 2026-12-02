# Handoff: garden-wall wedge (issue #816)

Branch `fix/garden-wall-wedge`, worktree `.claude/worktrees/garden-wall-wedge`.
Scratch: `$SCRATCH/garden-wall-wedge/` (probe.mts = sim replay, walkoff.mjs = real-browser walk-off via a fake gamepad).
Dev server: port 5895 (`vite --port 5895 --strictPort`), kill by PID only.

## The defect
`check:solids-park` clause 4, seeds 9 and 11 only (CI censuses seed 5 only):
- seed 9: walking off wooden garden wall at (-8.05, 45.03) -> wedged at (-9.4, 45.7)
- seed 11: walking off stone garden wall at (25.33, 55.28) -> wedged at (25.7, 55.9)

## Findings so far (sim replay, `probe.mts`)
- Seed 9: census walk-off starts on the wall top (-7.965, -3.939, 44.978), walks bearing (-0.841, 0.541)
  — diagonally off the wall's north face near its west post. Step-off column is clear (dropWedges false),
  she keeps walking while falling; once her feet are a step (0.62) below the wall top the wall holds her and
  `resolve` pushes her off its face into a closed pocket: wall to the south, bushes (-10.48, 46.50) and
  (-8.56, 46.74) to the north. Slot wall-face to bush ~0.86 m < her 1.24 m. Lands 0.106 m into both bushes.
- Seed 11: same shape. Stone wall c=(25.24,54.94) hw 0.34; bushes (25.41,57.04), (26.94,56.60); slot ~0.91 m.
  Lands 0.285 m into a bush.
- The bushes' solid tops stand higher than the wall's top, so crackFloor (which only catches a fall past a top)
  never fires; liftOutOfSqueeze only lifts to tops <= the flight's highest + grace, so not onto the bushes.
- In the game, Player's wedge rescue would teleport her after 0.5 s (WEDGE_SECONDS) — a snap, not a permanent
  trap — but clause 4 counts any wedged landing a failure (QA on PR #722).

## Next
- Real-browser reproduction (walkoff.mjs), with controls.
- Diagnosis to "main", then fix.
