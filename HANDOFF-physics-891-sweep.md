# HANDOFF — #891 sweep: delete the old collision engine

Branch `feat/physics-891-sweep` (worktree `.claude/worktrees/physics-891-sweep`), off `feat/physics-891` @ d87cfdbf.
Job: every signature that took a `CollisionWorld` takes the `Physics`; delete `Collision.ts`, `surfaces.ts`,
`stepReach.ts`, `standing.ts`, `movement/gravity.ts`.

## Baseline (feat/physics-891 @ d87cfdbf, before any edit)
- `tsc --noEmit -p .` exit 0; `pnpm run typecheck:test` exit 0.
- `vitest run test/collision`: 8 files, 48 passed + 1 expected fail. `test/lazy test/arcade`: 8 files, 35 passed.
- `check:flat-primitives`: exit 1 (22 NEW hits in files nobody owns + one stale baseline line).
- Scripts are not type-checked by any tsconfig; `tsconfig.scripts-tmp.json` (git-excluded, mine) covers them: 278
  non-TS2591 errors at base, 269 after (9 fewer: stale `world.collision` -> NavGrid calls fixed by the rename).
- Targeted checks, seed 5, base vs after: `scratchpad/base-runs/summary.txt` vs `after-runs/summary.txt` (see report).

## Done
- `CollisionWorld` -> `Physics` in every signature (src, procgen, scripts, tests); `World.collision` gone, `World.physics = new Physics()`.
- Deleted: `world/Collision.ts` (4216), `building/surfaces.ts`, `building/stepReach.ts`, `world/standing.ts`,
  `entities/movement/gravity.ts` (+ `test/entities/gravity.test.ts`), dead `hotel/place.ts` `Plate`, `scripts/lib/standable.mts`,
  and six labs that read old footprints (rooms-marches, rooms-walk, rooms-platform-at, nav-lab, nav-lab2, probe-leg-lean).
- The one thing `WalkSurfaces` still held for the game, the declared ways between levels, is `world/levelConnectors.ts`
  (`Building.connectors`); `RouteConnector` (NavGrid's) is the type. Hotel/HotelInterior take `LevelConnectors`.
- Ground sampler: `building/ground.ts` `groundNear(physics, x, z, y)` is the one sampler, used by the player (`Building.groundNear`)
  and by the crowd (`NpcSystem`). Measured on all 16 checked-in parks: 17 of the 18 attraction/portal asks agree with the
  old sampler to a millimetre; the 18th (the castle landing's step) is within 41 mm of the drawn step.
- Old calls with no physics equivalent, retired: `check:park`'s `boot.asserts` (checkHoppableColliders / checkSubstepBudget
  described the old resolver: hop demotion and a sub-step budget; tunnelling is `check:wall-tunnelling`).
- `measure-hop-clearance` / `measure-wall-tunnelling` carry the numbers they took from Collision.ts as their own
  (jump ceiling 1.0 m / line 1.574 - 0.3 x crossing; apex tolerance 0.001; depenetration 3 m/s) — values unchanged.
- `measure-collider-fit.mts` asks each Rapier collider (owner/kind from `Physics.infoOf`) by rays for top, underside and
  outline; `scripts/collider-fit-baseline.mts` must be re-taken from it (see below).
- Docs: ARCHITECTURE.md, CLAUDE.md, ART_DIRECTION.md describe the physics world; the dated decision/review/design records
  call the old engine "the old collision engine" etc.

## Blocked: the bridge files (another agent's; not touched)
`src/world/train/bridgeFootprint.ts` (`RealWorldQuery.collision: CollisionWorld`) and
`procgen/world/train/bridgeSearch.ts` (`collision.physics.groundClear...`) still name the old type, and `bridges.ts:226`
has one comment. `ParkTrain.ts` already passes `{ physics, ... }`. tsc's only 3 errors are these. The whole patch:
- bridgeFootprint.ts: `import type { Physics } from '../../physics/Physics';` in place of the `CollisionWorld` import (line 7);
  `readonly physics: Physics;` for `readonly collision: CollisionWorld;` (line ~417); `real.collision` -> `real.physics` (lines 50, 316);
  "the shared `CollisionWorld`" -> "the shared physics world" (line 36).
- bridgeSearch.ts: `const { physics, clearTreesNear, hasFellableTreeNear, railCorridorDistance } = real;` (line 166) and
  `collision.physics.` -> `physics.` (lines 175, 251, 419, 420).
- bridges.ts:226 comment: `WalkSurfaces.sample`'s -> the ground sampler's.
Runtime is unaffected on the checked-in parks (the bridge search does not run when a park's `built` decisions hydrate).

## Left as history, on purpose
`HANDOFF-*.md` (45 files), `docs/library-build/*` (archived agent prompts and chapter-book drafts) still contain the old names.

## Targeted checks, seed 5 (`LGP_SEED=5`), base d87cfdbf vs this branch (exit codes; verdict lines)
Identical exit and clause counts: hop-clearance 1/1, radial-hop 1/1, walk-metric 0/0, deck-fallthrough 1/1,
wall-tunnelling 0/0, walk-reach 1/1, exhibit-camera 0/0, rail-race 0/0, exits 1/1 (12 problems both), solids 1/1 (14 clauses),
solids-park 1/1 (13), reptile-house 1/1 (10), library 1/1 (49), labels 0/0, tap-dash 1/1, nav-routes 0/0, nav-frame 1/1
(see below), undrawn-still 0/0, park 0/0, map-indoors 1/1 (needs a served game on :5173; not run, as at base).
Differences, each explained:
- collider-fit 1 -> 0. At base the gate measured **0 solids on all 16 parks** and failed on 51 loose entries; it now
  measures ~3,400 a park and holds a baseline re-taken from them (142 keys). Controls on seed 5 (single park, so its
  unmutated 5 are median-vs-16-park-baseline noise): MUTATE=shift 106, tilt 72, lift 11, shift-one sees the crate 0.150 m.
- hotel 1/1, 15 -> 14 problems. At base probe 31's CONTROL FAILED in 6 rooms (it read the castle's sampler, which has never held
  the hotel); with `groundNear` the control passes and the probe reports 5 rooms with floor the router cannot reach from the
  door (breakfast 28 cells, corridor 106, garden 173, ocean 58, suite 75). A finding for the nav agent, not a regression.
- exits 12/12 but a different set (e.g. base: lobby chair, garden painting; now: library next-day pets, train get-off 1.16 m,
  suite arrival 1.07 m). Deterministic (two runs identical modulo timing). Cause: the crowd's ground sampler is now the
  physics world's, a few mm off the old analytic ramp at the castle landing; the crowd matches base for 66 s of play and
  then diverges, and the check is chaotic downstream. solids-park's train clause moves the same way (0.03 -> 0.01 m).
- walk-reach 1/1: base crashed building a NavGrid from a `CollisionWorld`; now it gets further and crashes in the
  nav-vs-physics clause, which reads NavGrid fields (`blocked`, `hopBand`, `stepAdmits`) that no longer exist. Nav agent's.
- nav-frame is load-sensitive (it times a scheduler in wall-clock): 1 red line in 6 quiet runs on base and here alike,
  3 red lines in one run beside other heavy processes.
- hop-clearance / radial-hop / deck-fallthrough: same output line for line except wording and a timing.
- Not run: `test:procgen`, `check` (yours).
