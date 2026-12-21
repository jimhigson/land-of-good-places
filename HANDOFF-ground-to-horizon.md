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

## State
- (update at checkpoints)
