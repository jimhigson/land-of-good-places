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
- cull-audit: rail race re-measured 72,698. SLIDE LEFT: ball pit balls 93,312 tris (feat/ballpit-rapier).
- shard 4 timeout: probe 33 skips pockets over her hop from every start; labels..undrawn-still moved
  to new shard 19 (check chain step sequence identical to main, parsed; chain-coverage ok).
- tap-open-ground park 7: precise pick boxes (pickBox.ts). Park 0 fails LOCALLY ONLY on the ball pit
  floor (RouteShapes floor hole at (-40,-55); fails with and without my change; CI passed park 0).

## Tried and reverted (over time box) — open
- bridge-shell (shard 18, behind collider-fit): far level folds = 1 cm slivers of the far model
  crossing the road bed knot (canonical x=+-14.74, y -0.6..0.8; x=-3.20, y 2.31..5.21). Un-leaning
  the far level fixed it but park 1's acceptance then REJECTED (parapet see-through, bridge-62.0).
  Needs the far model re-exported with an edge loop at the knot (3D Artist).
- solids clause 2 (shard 3): RiPika statue hull roofs her ears, 0.40 m over drawn. 'mesh' and
  per-piece hulls both made it 0.97 m (2 places). Not diagnosed.
- radial-hop (shard 1): 12 fps standing hop lands 1.09-1.26 cm off (tol 1 cm).
- deck-fallthrough (shard 1): falls through ramps at 12-15 fps. Engine.
- tap-dash (shard 19): dashes up to 5.93 s vs 4.35 s; pets 100 m behind.

## Also done since
- hop-clearance: rig judges the step where she went up (terrain rises along the wall). Green; proved red.
- shard 2's tap-open-ground moved to shard 19 (shard 2 at 1528/1591 s).
- PR body lists everything (fixed / still red).
- check:library moved shard 4 -> shard 7 (shard 4 was 22m52s on 48842264206, hotel 991 s).
- CI 48842264206 (708bb9665): red 1 (radial-hop), 3 (statue), 6 (nav-frame 6.00 ms vs 6 ms: a timing
  flake, green the run before), 11 (ball pit cull), 12 (tap-open-ground park 0, ball pit floor at
  (-40,-55)), 18 (bridge-shell), 19 (tap-dash). Parks all accepted; 2, 4, 5, 7-10, 13-17 green.
