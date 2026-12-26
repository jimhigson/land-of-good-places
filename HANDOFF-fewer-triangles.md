# Fewer triangles (feat/fewer-triangles)

Jim, 26 Dec 2026: LOD, and far fewer triangles; target a quarter of the count.
Rulings: a ball is 80 (10x5) to 224 (16x8) triangles, never outside that; only
roughly round things (bulbs, knobs, bushes) may go to 20; too small to see, not
drawn; tubes 10 to 16 sides where they should look round.

## What is here
- `src/core/detail.ts`: the one mechanism. `withLevels`, `ballLevels`,
  `farLevels` (a model's own cheaper drawings), `tubeLevels` (per stretch),
  `roundFor` (sides from size), `NOT_IN_SHADOW_MAP`.
- `src/world/itemCull.ts` picks the level at each draw, by size on screen, and
  packs flowers (`LivePack`).
- `blob()` / `stub()` take their sides from their size.

## Found
- three's VSM shadows draw every *receiver* into the shadow map. Taking the
  near ground out hardens every shadow edge; the far ground and small things
  can go (0.00% of pixels at two spots by the gate).
- The .glb models are already lean: 4 mm of tolerance saves under 15% of most.
- Hiding buried pit balls would save only about a fifth of them (228 of 1100).

## Left
- Checks, the triangle budget check, the modelling skill's numbers, frame
  times, memory, a look with the drawn outlines on. Not seen on a real phone.
