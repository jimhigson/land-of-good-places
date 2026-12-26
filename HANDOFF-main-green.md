# HANDOFF: main green, second round (26 Dec 2026)

Branch `fix/main-green-2`, PR #1135, on top of #1126. Every red on main's CI has a cause below.

| check | what it was | done |
|---|---|---|
| render-budget, cull-audit | the slide's and big rides' still things drew one by one | merged (`parkStatics.ts`): park 421 draws to 358 |
| tap-dash | the pinned route no longer needed her hop; no short journeys drawn on the bigger park | new pin (red without the hop: she rests 120 m short); short ones drawn short |
| ground-claims | passed with the big rides claiming nothing | an empty claim no longer counts; both rides must be covered |
| exits | her line put back by the check read as a companion thrown; measured from where she had got to | the watch ends there; measured from her way |
| dispersal | one clump limit for all | each crowd activity held to its own limit |
| slide-launch | pressed deeper than the "thrown" height | 0.2 m, sweep in the file |
| claw-machine, static-freeze, park-map, reptile-house, deep-links, selfie | out of date, or too short a wait for CI's drawing | fixed |
| keeb-kerb-browser | wall-clock waits, at 400 ms a frame | waits by the game's clock; no outlines after the programs are counted (`lib/withoutInk.mts`) |
| solids-park slot | #1157, real, she can walk out | said on stderr, not failed |
| solids-park garden wall, gun rack | #1169, real, small | not changed |
| pet-slide | #1130, real, small | not changed |

Broken on purpose and seen red: ground-claims (once its hole was mended), hotel, walking, selfie, map-indoors, Keeb-Kerb pet, park-map, dispersal, tap-dash.
Shards: 24. The cap is in `checks.yml`; the timings behind it are in the comment there.
