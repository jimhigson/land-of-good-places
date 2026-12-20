# Handoff: sphere coordinates from day one

Jim, 20 Dec 2026: "We can't work on a plane. It has to be on a sphere from day one, using coordinates suitable
for a sphere." Original plan and stage list: HANDOFF-park-bigger.md on feat/park-bigger ("PLAN — sphere
coordinates from day one"). The arrangement below supersedes its staging.

## Arrangement (coordinator, 20 Dec, late)
- Stage 0 is on main (#1008, b37a30690): `ParkPoint` + its owner, src/world/geo/parkPoint.ts; CHART_FLAT rule.
- NO stage-1 PR to main. Measured: world -> ParkPoint -> world is not bit-exact (worst 1.8e-7 m over 200k
  points to 150 m; ground owner vs terrainHeight agree to ~1e-7), and 1946 of 200k coordinates flip at the
  digest's toFixed(6), so converting checked-in parks moves every digest. Curves (route cubics, capsules,
  radii, lengths/turns) cannot convert between charts at all. So the file format moves to 6 inside stage 2a.
- Integration branch `feat/sphere-coords` (cut from main b37a30690). Stages 2 and 3 land on it, each its own
  PR into it, proved on seed 5. Format-5 files are refused there: only seed 5 loads until stage 4.
- Stage 4: one re-solve of all 16 there (3 lanes, solve lock), then ONE merge to main. Merge origin/main into
  feat/sphere-coords regularly; NEVER force-push it.
- Stage 5: the bigger park (R 198, +50% area) redone on top, from feat/park-bigger's constants.
- PR previews need all 16 parks, so stage PRs do not deploy: prove each with headless screenshots of seed 5
  from a LOCAL PRODUCTION PREVIEW (`pnpm run preview` on my port 5879) and say which.
- Per type, migrate the producer AND its readers in the same sub-stage (the stage 2/3 line is per type, not
  per directory): a type whose field becomes a ParkPoint has every reader converted at the draw/physics
  boundary through `worldOf`.

## Rules in force
lockf scratchpad/check.lock per job, each locked job <= 30 min; no check:exits locally; no full `pnpm run
check`; solves outside the lock at nice 10, max 3 lanes; port 5879; push after every commit.

## Stage 2a (branch feat/sphere-coords-2a, worktree .claude/worktrees/sphere-coords-1)
Layout + boundary + park file format 6.
