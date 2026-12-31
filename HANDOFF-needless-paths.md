# The generator lifts needless paths (branch fix/needless-paths, on fix/dead-paths)

- `procgen/world/needlessPaths.ts`: once the whole network is laid, before anything is planted, every paved plan and desire path is asked whether a wanted place or a walk would miss it. The ones that would not are lifted, saved as `built.desirePaths.lifted`. Approaches are never asked: the paving under a door hangs on them.
- `procgen/world/pathSpikes.ts`: cuts the stubs the street search leaves inside one route.
- `procgen/world/lawnScraps.ts`: up to six discs a scrap.
- No plan is refused for a needless path any more; it is lifted.
- `everyPathLeadsToSomething` also counts the Log Flume's and Rollercoaster's stairs, where the paving runs on under the platform.

A path that another one branches off is never lifted (`spurJoins.ts`). The first version did, and attempts 5, 6 and 8 of seed 5 were refused with a spur starting 0.73, 1.52 and 7.55 m off any path.

Trial, 29 Dec 2026, on the six parks seed 5's fresh solve was refused for (restarts 0, 5 to 9), asking 14 path rules (`LGP_ONLY`): 0 and 7 pass them all. 5 (the Library's door paving 0.7 m in, not 1), 8 (a notch at the gate) and 9 (the dodgems' doormat 1.33 m from the paving) break one each, as before lifting. 6 breaks `everyPathEarnsItsPaving`: spur-reptileHouse is needless, but spur-logFlume branches off it, so it stays and the park is refused.

Fresh solve of seed 5 with the three rules refusing: restart 0 is accepted (570 s), as it is on main b0fe337d9, which accepts one of its first ten. Restarts 1 to 8 were refused with the first version; none is accepted on main either. 9 is not run. `REPORTED_WHEN_SOLVED` is gone: the rules refuse a park being solved, too.

Seen on this branch and not on main, not from the lifting as far as is known: her walk in from the ferris wheel's doormat stopped short (restarts 2, 4, 5, 6), and 0.02 m² of paving under the ferris booth (restart 1). Both are the ferris wheel's new way in (`fix/ferris-booth-2`); a solve of restart 1 on that branch alone would tell.
