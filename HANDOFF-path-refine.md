# Refining park 5's paths (branch feat/path-refine)

Jim, 1 Jan 2027: walk every attraction to every other, pave the grass walked on, lift the paths nobody uses, repeat; maps before and after with various numbers.

- `scripts/refine-paths.mts <out folder> [set …]` runs it and draws the maps; writes nothing in the park. About 2 min a set.
- `scripts/lib/pathRefine.mts` the refining, `pathRefineSets.mts` the sets of numbers, `pathMap.mts` the drawing (SVG, then `magick`).
- Walks are the game's own `NavGrid`; streets are `layDesireStreet`'s where it will, else plain square ways.
- The ring and the last 20 m to the gate are never lifted. The picnic and the balloon keep off paths by their own rule, so they are walked to as far as the nearest paving.
- Next: Jim picks a map; then write it into `parks/5.json`.
