# HANDOFF: main-green (PR #896)

Branch `fix/main-green-rapier` (the older `fix/main-green` is someone's earlier, unrelated effort).
Task: main red since #891 (Rapier) admin-merged; fix 9 red shards. Main's failed log: scratchpad `mainfail.log`.

Push policy: the PR branch is pushed deliberately (each push cancels CI); WIP backup goes to
`origin/fix/main-green-rapier-wip`.

## Done
- flat-primitives: 4 port sites flat-ok'd (shard 1)
- layout-rung: loadPhysics() in script + child (shard 7)
- boot-chunk: `import './world/ceilings'` in src/Game.ts pins it into the boot (shard 6)

## Open
- shard 2 tap-open-ground-4: park 7 one tap selects reptile-tail from 4.2 m (limit 4)
- shard 3 solids core: hotel.petStatue.ripika top 0.40 m over drawn (hotel corridor)
- shard 4: check-hotel probe 33 takes ~20 min on CI → shard timeout (labels killed after 35 s)
- shard 11 cull-audit: slide over by ball-pit balls (feat/ballpit-rapier's) ; rail race 72698 vs 71186
- shard 12 map-indoors: hotel.lobby 0 of 3 companions out
- shard 18 collider-fit: railway bridge top 1.53 m, wooden garden wall top 1.40 m, + several WORSE/NEW
