# Fewer draws

Jim, 26 Dec 2026: join things together so that far fewer are drawn. One small PR for each step, each from main.

1. `feat/skip-specks`: nothing three pixels across or less is drawn (`ItemCull.isSpeck`). Rail Race 16 to 109 draws fewer, on foot none: walking, a metre is over a hundred pixels.
2. Pack the bushes, trees, lamps and fairy lights. Soft bushes (`feat/soft-bushes`) write a touched bush's matrix into the original mesh and do not bump `placedVersion`: copy from `instanceMatrix.array`, compare the raw version, and keep `nudgeReachOf` round the cells.
3. Each moving machine one shape: park train, dodgems, fountain, race rails.
4. Still things: railway track and fence, stalls, castle, arcade and hotel outsides, slide legs. Not the stone walls: joined, their seams flickered.
5. Far children.

A joined thing must still light up one at a time (`src/world/highlight`: it draws a lit item's own parts).

Where the time goes (dev build, busy M4, `game.render()`): on foot at noon 6.2 ms, of which 3.9 ms is three walking every object in the scene three times (`updateMatrixWorld`, `projectObject`, the shadow pass), not drawing. Fewer objects in the scene saves more than fewer draws.
