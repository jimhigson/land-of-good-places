# HANDOFF: item culling (perf/item-cull)

Jim's ruling (Dec 2026): "throw batches in the bin completely and treat
everything as an individual item, all the time."

## What is on the branch
- `src/world/horizon.ts`: the one owner of the horizon maths (sphere vs the
  curve of the ball). The occluder is `PLANET_RADIUS - GROUND_WAVE_MAX_DIP`,
  and the test applies outdoors only.
- `src/world/itemCull.ts`: `ItemCull.apply` runs before the main pass and
  `restore` runs straight after it (see `Game.draw`).
  - Instances are culled one by one into a compact instance buffer.
  - Big meshes are cut into roughly 6 m pieces, and static batches into their
    declared props; the survivors go into a compact index.
  - The shadow pass draws the longer prefix (main set + shadow-camera set) via
    `onBeforeShadow`. `SHADOW_ONLY_LAYER` (29) is for meshes with no main
    items.
  - `?itemCull=0` turns it off.
- Tiles are retired: `TiledInstances` builds one mesh per kind, and
  `parkStatics` batches are park-wide (`ONE_TILE`).
  `staticBatch` calls `declareItems`.
- The crowd's own cull also asks the horizon (`InstancedCrowd.cullTo`).
- `check:cull-audit` applies the culler before its walk. Pieced meshes are
  audited per drawn triangle.
- `scripts/horizon-measure.mts` measures inside the main pass. It adds
  `?perf=1` CPU, draws and triangles, plus GPU time via
  `EXT_disjoint_timer_query_webgl2`.

## Measuring (radius 198 is a LOCAL patch, never committed)
Before each build, run
`sed -i '' 's/^export const GROUND_SPHERE_RADIUS = 220;/export const GROUND_SPHERE_RADIUS = 198;/' src/core/constants.ts`.
Build with `vite build --outDir <dir>`, then `git checkout src/core/constants.ts`.
Run `node scripts/horizon-measure.mts --url ... --radius 198 --sample-ms 4000 --spots '<8 spots JSON>'`.

## Findings so far
- The culler costs about 1.7 ms of CPU a frame on this Mac (headless, nice 19).
  `scene.updateMatrixWorld` is moved, not added.
- edge-45, main pass: 398k tris / 171 draws before, 57k / 104 after.
- GPU time is unchanged on the M-series (about 3.3 ms), which is not
  triangle-bound.

## Still to do
Re-measure the budgets for `check:cull-audit` and `check:render-budget` and
lower them. Then run the full `check` and `test:procgen`, and open a draft PR.
