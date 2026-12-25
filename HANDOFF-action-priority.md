# Action button priorities (#1058)

- The rule: `ACTION_PRIORITY` in `src/world/interact.ts`, applied in `src/world/Selection.ts`.
- Which pet she is facing: `src/world/PetPrompt.ts`. Putting it away: `Parade.putInBackpack`, also a tap's.
- The hop: `ParadeMember.hopIntoBag`, the only edit to how a pet moves.
- Test: `test/ui/actionPriority.test.ts` (procgen shard list).
- Link: `/spawn?pos=21,-15&facing=0&pets=1&seed=0`. Her back is to the bushes there, so her line forms up in front of her.
