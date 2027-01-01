# Refining park 5's paths (branch feat/path-refine)

Jim, 1 Jan 2027: walk every attraction to every other, pave the grass walked on, lift the paths nobody uses, repeat; maps before and after with various numbers.

- `scripts/refine-paths.mts <out folder> [set …]` runs it and draws the maps; writes nothing in the park. About 2 min a set.
- `scripts/lib/pathRefine.mts` the refining, `pathRefineSets.mts` the sets of numbers, `pathMap.mts` the drawing (SVG, then `magick`).
- Walks are the game's own `NavGrid`; streets are `layDesireStreet`'s where it will, else plain square ways.
- The ring and the last 20 m to the gate are never lifted. The picnic and the balloon keep off paths by their own rule, so they are walked to as far as the nearest paving.
- Next: Jim picks a map; then write it into `parks/5.json`.

## The network search (1 Jan, afternoon)

- Total = pathCost x metres (up to diagonalCost times that at 45 degrees) + seconds walked over every pair, grass counted 3.2 times. `scripts/path-maps.mts <out> N-5=5:2.5:40:25` makes one layout (`lib/pathNetwork.mts` search and lower bound, `lib/pathCost.mts` tidying), `before` scores today's. Writes nothing in the park. 4 to 5 minutes each with TIDY=150 BOUND=1200.
- At pathCost 30 the count refuses it: a path crosses the railway at (0, 68), off every bridge. Not looked into.
- Jim chooses on the map page; then the layout has to go into `parks/5.json`, with lamps for the new paths.
