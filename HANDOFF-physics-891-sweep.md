# HANDOFF — #891 sweep: delete the old collision engine

Branch `feat/physics-891-sweep` (worktree `.claude/worktrees/physics-891-sweep`), off `feat/physics-891`.
Job: every signature that took a `CollisionWorld` takes the `Physics`; delete
`Collision.ts`, `surfaces.ts`, `stepReach.ts`, `standing.ts`, `movement/gravity.ts`.

## Baseline (feat/physics-891 @ d87cfdbf, before any edit)
- `tsc --noEmit -p .` exit 0; `pnpm run typecheck:test` exit 0.
- `vitest run test/collision`: 8 files, 48 passed + 1 expected fail.
- `check:flat-primitives`: exit 1 (22 NEW hits in files nobody owns + one stale baseline line
  `src/world/railRace/track.ts::Y_DIFFERENCE`).
- Scripts are not type-checked by any tsconfig; `tsconfig.scripts-tmp.json` (git-excluded) covers them: 1744 errors at base,
  1466 of them TS2591 (no @types/node).

## Done
- Codemod (`CollisionWorld` -> `Physics`, `collision.physics` -> `physics`, `this.collision` -> `this.physics`) over 42 src/procgen files.
- `World.collision` removed; `World.physics = new Physics()`.
- Deleted `world/standing.ts`, `entities/movement/gravity.ts`, `test/entities/gravity.test.ts` (no src importers).

## Blocked (needs the bridge agent or the Overseer)
`src/world/train/bridgeFootprint.ts` (`RealWorldQuery.collision: CollisionWorld`) and
`procgen/world/train/bridgeSearch.ts` (`collision.physics.groundClear...`) are the bridge agent's files, so untouched.
`ParkTrain.ts` passes `{ physics, ... }` to `buildBridges`; the two bridge files need:
- bridgeFootprint.ts: `import type { Physics } from '../../physics/Physics'` in place of the `CollisionWorld` import; `readonly physics: Physics;`
- bridgeSearch.ts: `const { physics, clearTreesNear, ... } = real;` and `collision.physics.` -> `physics.` (4 places)
