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

## State (20 Dec)
- Draft PR #991 is open. Its preview was checked headless at
  `/spawn?seed=5&pos=58.7,58.7&facing=225`: it boots, and the culler is live
  there (288 of 16,021 items drawn, 49 hidden by the horizon).
- The 8-spot before/after (2 rounds each, radius 198 local patch) is in the
  PR body. Main pass: 363.5k -> 88.4k tris, 175 -> 127 draws.
  Frame: 775k -> 315k tris. GPU 3.50 -> 3.28 ms on the M4 Pro.
- Controls:
  - The walk equals `renderer.info` everywhere, and R = 1e7 hides nothing.
  - After culling, the instrument finds 0 residual per-item horizon-hidden
    items.
  - Fixed-clock pixels: culler on vs off is 0 px at 3 spots.
- The `check:cull-audit` and `check:render-budget` budgets were re-measured
  and lowered; all controls pass.
- The full `check` and `test:procgen` run under
  `lockf <scratchpad>/check.lock` (coordinator: load 50-60, every check:*
  goes through the lock).

## Arcade triangles (coordinator, 20 Dec): main red at 110,048 vs 106,836
- Found: the per-mesh span instrument (`ic-arcade-span.mjs` in the scratchpad;
  the same 33 clock moments the check reads, Metal and SwiftShader agree)
  shows two changes since a47569242. #994 (Catch it!) draws the rainbow
  outline on the wild Keeb-Kerb at t = 1-2.75 s: +3,214 tris, and its
  2-triangle speech bubble went, so 106,836 + 3,214 - 2 = 110,048.
  #1000 (RiPika modelled; she walks in the parade) is 10,600 lighter.
- So main at 7aa66beff/c62e93208 is already back under: 106 / 99,448. CI agrees:
  PR #1001's shard 10 on a merge with 7aa66beff printed 99,448 and passed.
- On this branch, rebased onto c62e93208: 106 / 99,244 culled and 99,448 with
  `?itemCull=0`. The arcade ceiling is now 106 / 99,244 (held exact).
- check:boot-chunk: an earlier main measured 5107 KB of 5120 KB, and this
  branch's CI merge was 5122 KB. Fixed by making the culler a lazy chunk
  (`ITEM_CULL` in Game.ts, `chunkPart`, 15.6 KB). `declareItems` moved to
  `world/itemDeclarations.ts` so staticBatch does not pull it back in.
  `itemCull` is null until it lands, and those frames are drawn whole.
  CI on 5868a53fe: boot set 5114 KB of 5120 KB, passing.
- Bug caught by CI (check:cull-audit, shard 11) and fixed in 313e45cc6: the
  declareItems move turned `!declared.has(g)` into `!declaredItems(g) !==
  undefined`, which is always true. The fairy lights (transparent, declared)
  were then drawn whole, 10,560 tris off screen everywhere.
- CI reds that are main's, not this branch's: shard 6 check:nav-frame ("she
  walked into the castle mall"; fix/main-ci-reds has it) and shard 11
  check:served-claw-machine (#994's Catch it! selects the wild Keeb-Kerb). It
  runs after cull-audit in the same shard.
- PR #991's body was another PR's text: it was created from a shared
  scratchpad file. It has been rewritten from `ic-pr991-body.md`. Never use
  `pr-body.md` there.

## CI on 2935c3e73 (merge with main 88defff69's predecessor)
- Shard 10 render-budget passes. The arcade is 106 / 99,244 against its
  ceiling of 99,244, on SwiftShader. Park is 311 / 394,990.
- Shard 11 cull-audit passes every budget (ferris 871, park 6,559).
  claw-machine fails: main's red, as above.
- Shards 6 (nav-frame) and 17 (map-indoors: the Reptile House walk ends
  66.5 m short) fail the same way on other PRs. They are main's.
- Deploy PR preview: the upload worked (pr-991-2935c3e, checked headless:
  the culler is live as a lazy chunk, 15,997 items, 225 drawn, 62 hidden
  by the horizon, no page errors). The comment step crashed on a backtick
  in wrangler's output; PR #1007 fixes the workflow.

## Still to do
- Nothing on this branch beyond main's reds clearing. Do not merge; the
  coordinator merges.
