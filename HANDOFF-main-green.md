# HANDOFF: main-green (PR #896)

Branch `fix/main-green-rapier` (the older `fix/main-green` is someone's earlier, unrelated effort).
Task: main red since #891 (Rapier) admin-merged; fix the red shards. Main's failed log: scratchpad `mainfail.log`.

Push policy: the PR branch is pushed deliberately (each push cancels CI); WIP backup goes to
`origin/fix/main-green-rapier-wip`.

## Done (each verified by running the one script locally)
- flat-primitives: 4 port sites flat-ok'd (shard 1)
- layout-rung: loadPhysics() in script + child (shard 7)
- boot-chunk: `import './world/ceilings'` in src/Game.ts pins it into the boot (shard 6)
- map-indoors lobby: companions put down but still popping (pop 0) at the iris's first frame after
  waiting in her backpack; clause now counts `!member.waiting` as out. They are visible 2 s later.
- collider-fit: baseline re-taken. Wall/bridge 1.4/1.5 m checked by rays: collider == drawn top.
- bridge-shell (behind collider-fit): far bridge level folded 4 faces since #891's up-lean; far level
  now bent without the lean (`bendGeometry(..., false)`).
- cull-audit: rail race re-measured 72,698. SLIDE LEFT: ball pit balls 93,312 tris (feat/ballpit-rapier).
- shard 4 timeout: probe 33 skips pockets over her hop from every start; labels..undrawn-still moved
  to new shard 19 (check chain step sequence identical to main, parsed).
- tap-open-ground park 7: precise pick boxes (pickBox.ts). Park 0 fails on the BALL PIT floor
  (RouteShapes floor hole at (-40,-55) under 'ball pit floor'; fails with and without my change).
- solids core: statue pet solid as 'mesh' (interior.ts) — verifying (check:solids + check:hotel running).

## Open / for the coordinator
- shard 1 hop-clearance (revealed): at 40° she walks onto 0.645/0.665 m walls without a jump (step 0.62
  + 0.02 allowance), all frame rates. Engine-level; not diagnosed within the time box.
- ball pit: slide cull budget + park 0 tap at the ball pit floor → feat/ballpit-rapier.
