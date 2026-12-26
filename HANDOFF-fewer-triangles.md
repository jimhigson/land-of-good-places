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

- A solid made from a drawn shape moves when the shape gets fewer sides: the
  bush is drawn at 1.025 so it keeps its old volume (`check:collider-fit`).

- integrate/looks (#1136) is merged in: this goes in after it. A bulb is 80 triangles beside her so the drawn line is a circle.
- Rail Race on an M4 Mac with the lines: no measurable gain in time from fewer triangles; the time follows the number of draws (about 880 a frame).
- Red and the same on main: slide-launch, dom-churn (one run in two), render-budget's draw calls. pet-personality is #1139.

- `ItemCull.plannedDraw` now says how many corners each draw takes, so check:cull-audit counts the level drawn.
- The pets missing in the morning (check:exits): main's bug in `Parade.ts`, fixed here (`lineOutAheadOf`).
- The big slide throws her out of its last bend on main too: #1142, not this branch's.

## Second branch (feat/fewer-triangles-2, on top of #1123)
- From the Rail Race a metre is about 4 pixels, so a child is 5 pixels tall.
  Children have a third level (`LOD_FAR`), sleepers are a top alone, bushes and
  modelled things go coarser sooner.
- **The last code commit is Jim's call**: pit balls under 80 triangles and bulbs
  under 20 once they are specks. Leave it out by reverting that one commit.
  With the drawn lines, Rail Race is 652,264 a frame without it and 613,533 with it
  (#1123 alone 752,279; before all this 1,709,569).
- On the Rail Race the pit was wholly hidden in 86 of 108 sampled frames that
  drew it.

## Left
The merged props (`staticBatch.ts`) are about 75k a frame there and have no
cheaper drawing. The crowd's dark outline shells are about half of a far child
and go with the outlines branch. Not measured: memory, any real phone.

26 Dec, evening: #1123 is on main (b985f2502). This branch (#1143) has main merged in and goes to main by itself. What comes next, fewer draws, is on branches of its own from main, starting with `feat/skip-specks`.
