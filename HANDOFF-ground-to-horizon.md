# HANDOFF: ground to the horizon (feat/ground-to-horizon)

Jim, 21 Dec 2026, from the balloon: "from this perspective it looks like the
park has an edge - is this so? The ground should be an infinite plane (or a
sphere at least) but culling means that we only render the part of the sphere
viewable from our camera altitude (cached and only recalculated as required,
not every frame, allow a certain amount of movement before re-calculating the
ground)"

## Design (built)
- `src/world/farGround.ts`: one fixed lattice of rings round the park's centre
  (the sphere's pole), from the terrain disc's rim (`terrainEdgeRadius()`) to
  the far pole. Ring 0 is the disc's rim vertex for vertex
  (`terrainDiscColumn`, shared with `Garden.buildTerrain`), with the disc's own
  rim normals copied on. Rings 3 m apart growing x1.1, max 8 m short of 95 deg,
  40 m beyond. 128 round, Uint16 index.
- Per camera, `mesh.onBeforeRender` -> `follow(camera)`: keeps the cap while
  `angle(eye, capMiddle) + groundInSightAngle(eyeRadius) <= capAngle` and the
  spare is under 35 deg; else `choose()` rewrites the index prefix with cells
  within `groundInSightAngle(R + 1.5 h + 30) + 20 deg` of the eye.
  Vertices never move, so a rebuild is invisible.
- Same material instance as the terrain, `grassColour` shared (wobble faded
  out where rings are > 6 m apart to avoid aliasing).
- Not under `Garden.group` (the balloon's `DrawnTops` reads every vertex there);
  it is its own `garden` root, last in `World.parkGroups`.
- `userData.cullsItself` set (PR #991's opt-out key, string for now).
- `GROUND_WAVE_MAX_DIP` added to terrain.ts by applying #991's identical hunk
  (so the merge is clean).
- `/view` camera far 500 -> 6000 (it clipped the horizon).
- `?perf=1`: `__perf.context().farGround` = rebuilds, checks, cells, check ms.

## Scratch
`/private/tmp/claude-501/s/721454580087/scratchpad/ground-to-horizon/`:
`shots.mjs <dist> <out> <port> <scenes> <viewports>`; `before/` = main.

## State (21 Dec, ~13:30)
Scope grew (coordinator, Jim's answers 21 Dec): the road and the trees carry
on round the planet; culling; procgen invariants; tree LOD if over budget;
then (latest) the haze must follow a climbing camera.

Built and pushed (head e3bd3bfa4):
- `farRoadRoute.ts` + `farRoad.ts`: the bus road loops round the planet from
  tail to tail (graph theta(bearing), so it cannot cross itself); end rows are
  the kerb's own corners (`entranceRoadRibbonVertex`), so it is one closed
  loop with no end anywhere. Drawn per far-ground cap.
- `farTrees.ts`: treeline's tree (`TREELINE_TREE` in treeModel.ts) planted
  over the ball, woods/meadow field, backtracks 3 moves then drops; patches on
  a cube-sphere grid (8x8 a face), candidates per cap, horizon + frustum per
  frame, near/far LOD past 90 m (`?treeLod=off|low`). Seed 5: 4456 trees.
- `farScenery.ts`: root + `chooseFarScenery(scene, camera)` (Game.noteView and
  the hotel telly). `?farCull=0` draws the whole planet (the measuring "off").
- Treeline gives way to the far road by footprint (`partOnTheFarRoad`).
- Six invariants (`farSceneryFacts.ts`, invariants.ts "the countryside");
  all green on seed 5 and each proved red by mutation (logs procgen-mut1/2).
  Planting with its bus-sightline check off stayed green: no far tree lands in
  front of the arriving bus on seed 5 (the camera looks out over the bus).
- `heightFog.ts` + `DayNight.fitFogTo(camera, onFoot)`: haze begins 0.85 of
  the horizon distance, full 1.25 of the treetop distance, never nearer than
  the park's own; follow camera exempt (it stands 27-88 m off the planet
  depending on where she is); night not pushed. Unchanged below ~35 m, so the
  balloon's cruise (top 35.8 m on seed 5) is unchanged by it.

Balloon top, re-measured with the fixed bucket choice (dist-fog, seed 5,
M4 Pro, 1280x800 dpr 2, load 35-50, so CPU p95s are noise):
| mode | cpu p50/p95 | gpu p50/p95 | draws | tris | trees drawn |
| default (LOD auto) | 6.2/9.5 | 2.35/3.78 | 718 | 1.44 M | 218 (216 far) |
| treeLod=off | 5.7/10.1 | 2.05/3.62 | 723 | 1.46 M | 218 near |
| farCull=0 | 5.6/8.3 | 2.36/3.81 | 724 | 1.97 M | 4456 near |
Choosing: ~7 us a frame average, slowest 0.7 ms (a pack). No billboards needed.
Fog shots (fogshots.mjs): /view 185 m fog 132/258 -> 310/514, park reads;
on foot and balloon basket unchanged 132/258. Balloon basket: horizon dips 30
deg below level from 35 m, under the rail top -> only sky over the rail.
Coordinator: #1017 (eye above rail, look down to 89 deg) fixes that; do NOT
change the balloon camera here. When #1017 merges: merge main, shots from the
balloon top looking level / 30 deg down / straight down, portrait+landscape.

Earlier (superseded) measurement (seed 5, M4 Pro, load ~20, desktop 1280x800 dpr 2):
- balloon top buckets: treeLod=off cpu p50 5.6 / gpu 2.0 ms, 228 trees drawn;
  farCull=0 (everything) cpu 5.2 / gpu 2.2 ms, 2.48 M tris vs 1.67 M.
  Within budget, so no billboards. The default-mode run picked the landing
  swoop bucket (56.6 m); measure.mjs fixed, needs re-running.

Locked checks (21 Dec, 14:00): coplanar 0, boundary-wall 0. Procgen (all 16)
exit 1, two clauses, both now dealt with:
- "the ground is the sphere it claims to be": its drawn-vertex sweep met the
  far trees past the equator (228.9 m chart). The countryside is drawn to the
  antipode on purpose and laid on the bare sphere there (farGround `groundY`),
  so `drawnReach` now leaves out `world.farScenery.root`, counts its vertices
  and names it in the coverage note (commit after e89b8950c).
- "no bridge parapet can be seen through": timed out at 240 s on 9 seeds,
  load 55-229 at nice 19. It raycasts only the bridge group (untouched here);
  CI ran it in 31 s on 20 Dec. Load, not this branch: watch PR CI.
check:far-ground's new "patch drawn wholly past the horizon" clause went red
clean (5 eyes): the patch cone was the bounding sphere's angle, a tree's
height deep, ~1 deg too wide. Now each patch's cone is from its own trees
(off-axis + canopy reach / trunk radius); the check measures that cone itself
from the planted trees; MUTATE=trees-loose replays the old cone.

To do: render-budget result (locked-checks.sh, port 5997, dist-after -- note
dist-after predates the cone fix), fg-trees2.log (clean green, trees-loose /
trees-all / trees-drop red), procgen-sphere.log (seed 0 + 5), merge origin/main,
PR body, preview link at /balloon to the coordinator; after #1017 merges, the
balloon-top shots.
