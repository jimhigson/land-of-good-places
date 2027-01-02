# Rail barriers (feat/rail-barriers, on feat/path-refine)

- `src/world/train/barrier.ts`: two striped arms a platform, on its edge; `barrierLine` keeps them clear of the engine where the line bends; `Barriers.trainNear` says up or down.
- `fence.ts` section 4: the fence comes in to the barrier posts, so there is no way round.
- `pnpm run check:rail-barriers` (shard 19), `PROVE=ghost-arms|no-fence-ends|late|early|on-her|tall|long` must each go red. Invariant `everyPlatformHasItsBarriers`.
- `pnpm run build` re-saves `parks/5.json` (lattices, waypoints: new solids) and `farShapes.json`. Not committed: `parks/` is path-refine's. Re-save there when this merges.
