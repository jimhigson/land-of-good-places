# The generator lifts needless paths (branch fix/needless-paths, on fix/dead-paths)

- `procgen/world/needlessPaths.ts`: once the whole network is laid, before anything is planted, every paved plan and desire path is asked whether a wanted place or a walk would miss it. The ones that would not are lifted, saved as `built.desirePaths.lifted`. Approaches are never asked: the paving under a door hangs on them.
- `procgen/world/pathSpikes.ts`: cuts the stubs the street search leaves inside one route.
- `procgen/world/lawnScraps.ts`: up to six discs a scrap.
- No plan is refused for a needless path any more; it is lifted.
- `everyPathLeadsToSomething` also counts the Log Flume's and Rollercoaster's stairs, where the paving runs on under the platform.

Trial, 29 Dec 2026, on the six parks seed 5's fresh solve was refused for (restarts 0, 5 to 9): all three path rules pass on all six. Three still break other rules, and did before lifting: 5 (the Library's door paving 0.8 m in, not 1), 8 (a notch at the gate), 9 (the dodgems' doormat 1.3 m from the paving).

Fresh solve of seed 5 with the three rules refusing: restart 0 is accepted (375 s), as it is on main b0fe337d9, which accepts one of its first ten. `REPORTED_WHEN_SOLVED` is gone: the rules refuse a park being solved, too.
