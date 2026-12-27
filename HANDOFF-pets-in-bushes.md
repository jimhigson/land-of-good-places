# Handoff: pets play in the bushes

Now and then, while she stands or potters near a bush, one of her pets runs over, jumps in, peeps out and jumps out on another side, a few times; a second may join in.

- `src/entities/parade/bushPlay.ts` owns the game. `Parade` asks it once a frame; `ParadeMember.jumpTo` is the real jump; `SoftBushes` answers "which bushes are near" and shakes the leaves.
- Who plays: `jumpsInBushes` in `personality.ts`.
- Whatever else wants a pet drops the game and it walks away: every place it stands in a bush is proven to have a straight walk out.
- `pnpm run check:pets-in-bushes`; `MUTATE=stay` must go red.
- Not done: other children's pets (they have no wandering of their own).
- `scripts/pet-rig.mts` also changes on `fix/map-walk-anywhere` (`hopForNavigation`); whichever merges second takes both.
