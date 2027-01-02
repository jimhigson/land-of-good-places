# Rail barriers (feat/rail-barriers, on feat/path-refine)

- Jim, 2 Jan 2027: "the barriers are for the trains, not for people, they don't block crossing the track". So the arms lie ACROSS THE RAILS, one before and one after each station, in the hole the fence's caps leave (`fence.ts` `cap`, `CAP_OPEN`). Platform edges stay open. A first version along the platforms' edges was wrong and is gone.
- `src/world/train/barrier.ts`: `Barriers.trainNear` says up or down.
- `pnpm run check:rail-barriers` (shard 19); `PROVE=ghost-arms|late|early|always-up|on-her|tall|edges|paused` must each go red. Invariant `everyHoleOverTheRailsHasItsBarrier`.
- `pnpm run build` re-saves `parks/` and `farShapes.json`; not committed here, `parks/` is path-refine's.
