# HANDOFF — #891 step 4/7 phase 1, the park outside

Branch `feat/physics-891-park` (reset onto `feat/physics-891-step4` bad89ebe;
the old step-2 `park` branch was already merged into it), worktree
`.claude/worktrees/physics-891-park`. Spec: the coordinator's brief (phase 1:
every old-engine call gone from the park's files) and `HANDOFF-physics-891.md`.
Coordinator merges; no PR from here. Do NOT run `build:parks` or edit `parks/`.

## Plan

1. Baseline: every probe + control on the untouched branch (the per-site proof
   that a physics solid covers what each old registration covered).
2. Builders: drop every old registration (`kinded`/`add*`/`toppedNarrow`/
   moving boxes), keep the physics solid; fix comments.
3. Queries: `isClearCircle`/`clearOfBoundary`/`playBounds`/`forEach*`/
   `resolve` → `physics.standsClear` / `groundBelow` / the boundary itself.
4. Probes that picked targets from `forEachSolid` march at physics solids.
5. test/procgen + check scripts in this area on physics.
6. tsc, typecheck:test, test:procgen, validate:parks (report per seed).

## Findings

## State
