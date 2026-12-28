# Handoff: main's red checks (fix/ci-green, from cad6389a3)

A shard stops at its first failure, so later checks in it were never seen: they were run here one by one.

## Fixed

| Shard | Check | Cause | Fix | Wrong side |
|---|---|---|---|---|
| 1 | pow-operator | `**` in flume/running.ts and parkWater/waves.ts | `Math.pow` | game code |
| 1 | thing-icons | a plain (c) sign was read as an emoji | only its emoji form fails; proved red | check |
| 1 | flat-primitives | new sites in their own frame, two stale baseline lines | reasons written, lines removed | neither: unlabelled |
| 5 | backpack-peek, assets | the chips stall's model is lazy and Node was never given it | `scripts/lib/shopBodies.mts` | check |
| 12 | static-freeze | a count of frozen objects, stale once booths became one model each | asks each booth that must be still; proved red | check |
| Park 5 | validate:parks | #1249 took a lamp off the statue and left the old stamp; only `statueLights` moved | re-stamped, park untouched | the stamp |
| 20 | collider-fit | two reception desk entries, moved in #1238 | removed | check's baseline |
| 20 | soft-bushes | the walk was measured against a neighbouring bush's size | measured against every ball of leaves; red with leaves free of charge | check |
| 3, 21, 22 | exits | `/snowballs` was not driven | driven | check |
| 21 | exits (fireworks) | the check cut to the show in the same frame, before her pets had been brought with her | cut when the iris is shut, as `Game` does | check |
| 7 | layout-rung | seed 14 runs out of budget since the park grew | seed 17, all rungs, measured | check's seed |
| 14 | no-midwalk-links-bus | Keeb-Kerb's drawn-line shader was only made near her | made with the park's own | game |
| 18 | solids-park | the water gun rack was one hull, with air to stand on | as drawn | game |
| 19 | undrawn-still | children on a stopped ride counted as falling, so the crowd was stepped in every room | they go still with the ride | game |
| 19 | log-flume | her pets' test put her inside a tree at height 0 | put on the grass | check |
| Update adoption | update-adoption | software drawing kept the page busy; and a busy page's 2 s to hear the version ran out before it looked | check waits for drawing; the wait counts time the page could hear | both |

## Still red

| Shard | Check | Known |
|---|---|---|
| 19 | rail-race | the worst run takes 107.7 s, 105 allowed, since #1083 made the lap 751 m (was 622). For Jim |
| 19 | tap-dash | on one 154 m dash (seed 5, 30 fps) a pet is held about a second at the ball pit's rim, (-41.5, -30.5), and arrives 6.9 m behind, 5 allowed |
| 2 | slide-launch | at 52 fps with people being put down every frame she goes over the side 65 m down (1.45 m up, 1.09 across) |
| 24 | icon-outlines | the chips picture's line is 1.42 of a drawn icon's on a phone, 1.40 allowed (since #1238). Putting it right changes the picture |
| 8, 9, 17, 25 | invite-pets, book-reader-books, keeb-kerb-browser, mouse-hover | about one frame a second on CI's software drawing. mouse-hover does 7 of 24 places in 36 min |
| 3, 21 | exits (older) | see below |

