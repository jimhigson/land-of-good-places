# Paths under the ground (Water Fight lawn)

- Cause: the Water Fight's lawn was a flat slab, up to 133 mm over the path beside it and up to 116 mm under the grass elsewhere. The park's own grass never reaches a path: least gap 44 mm (paving), 29 mm (kerb), and none lost on screen out to 250 m.
- Fix: the lawn is painted on the ground (`src/world/mownLawn.ts`); pools lean with the ground, hedges and rack legs are rooted in it. Paths were not raised.
- Check: `noPathGoesUnderTheGround` in `test/procgen/invariants.ts`, measured by `scripts/lib/groundGap.mts`.
