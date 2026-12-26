# Fewer draws

Jim, 26 Dec 2026: join things together so that far fewer are drawn.

- **#1162** `perf/skip-out-of-sight`: whole rides and booths out of sight are not visited. Goes in first.
- **#1176** `perf/fewer-draws`, on top of it, replaces #1143, #1158 and #1166. Once #1162 is in: merge main once, push without `[skip ci]`, give the coordinator the sha.

What is in #1176:
- specks (`ItemCull.isSpeck`), packed instances (`instancePack.ts`: copies from `instanceMatrix.array` and compares the raw version, so pushed bushes follow), coarser far shapes. small balls (`e74be5894`, made whole again after it) are the one change to how anything is drawn from far off that was asked of Jim.
- joined in `parkStatics.ts`: railway, slide legs, finish rainbow, Sky Cruiser cars, train wheels. `keepLevels` carries the parts' cheaper shapes into a joined thing; only for one that is drawn whole.

Left alone, and why:
- the fountain's statue: joined, its parts no longer show through one another when it is glass
- the stone walls: their seams flicker
- the race's eight rails (about 28 draws): coloured by lane as she rides, and `test/procgen/invariants.ts` reads them by name
- the bulbs of the dodgems and the welcome sign: they twinkle one by one

Not started: far-off children, last in the order.

Most of the time on foot goes on three walking the scene's objects, not on drawing: fewer objects saves more than fewer draws.
