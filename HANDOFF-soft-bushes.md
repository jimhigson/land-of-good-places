# Soft bushes

Jim, 26 December 2026: bushes can be pushed through, with only a little solid at the very centre.

- Solid: `Scenery.ts` `bushStem` (thin post, 0.64 m tall so nobody perches on it), thinned by `clearTightStems` where it would shut a gap.
- Leaves: `world/SoftBushes.ts` (springs, drag, rustle, flying leaves), `world/leaves.ts` (shared numbers, what routes ask).
- Moving a bush is a "nudge" (`cullSquares.ts`): neither the culler nor the sun's shadow refiles for it.
- `CharacterBody.standingStill` is false on a narrow top, or she stood on a stem for good.
- Check: `check:soft-bushes`, `MUTATE=solid|ghost` must go red. In shard 20.
- The bushes' planned ground (0.85 m) and every park file are unchanged.
