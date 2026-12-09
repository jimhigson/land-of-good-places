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
