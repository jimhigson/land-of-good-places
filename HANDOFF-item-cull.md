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

## Grid squares, 21 Dec (rework of this PR; see the brief in the coordinator's message)

Scratch: `/private/tmp/claude-501/s/721454580087/scratchpad/grid-cull/` (prof.mjs,
uploads.mjs, inventory.mjs, sim.mjs and their outputs). main merged in at fb9d3c072.

### What the 1.8 ms `last.ms` really is (CPU profile, 50 us sampling, 400 frames)
Unminified build, `/spawn?pos=0,0&facing=225&perf=1`, M4 Pro headless Metal.
Shares of `ItemCull.apply` (908 ms over 399 frames standing; walking the same):
- **53% `scene.updateMatrixWorld()`** -- three's own work, moved out of `render`
  (the culler sets `matrixWorldAutoUpdate = false` for the pass). Not added work.
- **25% the culler's walk and bookkeeping** over 841 meshes: the stack walk,
  `records` WeakMap lookups, `fits()`, `ownsItsDraw`, layer masks.
- **21% per-item tests and copies**: instanced 8%, pieces 7%, plain-mesh
  horizon 3.5%, compact copies (`write`) 1.3%.
- So of 1.8 ms: ~0.95 ms matrices (three's), ~0.45 ms walk, ~0.38 ms tests+copies.
- Uploads are not in `last.ms` (they happen in `render`). Walking, the culler
  marks ~32 buffers/frame, ~73 KB/frame of piece index buffers (60 KB) and
  compact instance matrices (11 KB). Perf probe walking: on 104 KB / 100
  uploads per frame; off 219 KB / 49 uploads (the rest is the game's own:
  living flowers 2x25 KB, crowd, rail-race colours, confetti, fairy colours).

### Square size and draw technique (simulation on the live scene, 8 spots, seed 5)
`sim.mjs`: files the scene's static content into squares, tests against the
real main and shadow cameras. Mean main-pass tris / draws:
- off 685k / 137; #991-style per item 93k / 112.
- squares only (one bound per square): 8 m 202k-213k, 16 m 303k. Most visible
  squares are only partly in view, and one square's bound is inflated by
  everything filed in it (a big mesh beside a bush makes the bush draw).
- **squares + one bound per kind within a square ("cells"), tested only in
  partly visible squares**: 6 m 109k/117, **8 m 115k/117**, 12 m 124k/119,
  16 m 131k/120 (gap merge 500 tris, Hilbert order). Chosen: **8 m** (838
  non-empty squares vs 1457 at 6 m, nearly as tight).
- The horizon hides ~0 whole squares in view at R=220 at these spots.
- Clipping a big mesh's box to square columns is wrong on a sphere: a
  park-wide mesh's box is ~30 m tall. Big meshes are filed per triangle.

Draw technique:
- TiledInstances sorts its instances by square once, in its constructor
  (callers cache `locate()` rows: physics, foliage hiding). Each frame three
  sets up program + VAO with a zero-instance call (`renderInstances` returns on
  primcount 0), then one `drawElementsInstanced` per run with the instance
  attribute pointers offset to the run's start: base instance without any
  extension (Safari has no base-instance extension).
- Big static meshes: a second index sorted by square, uploaded once, swapped in
  for the pass. Three draws run 0; the rest in one `multiDrawElementsWEBGL`
  (WEBGL_multi_draw: iOS Safari 15+, Chrome; not Firefox), else a loop.
- All of it inside a `renderBufferDirect` wrapper; nothing re-uploaded.

### Built (21 Dec): what is on the branch now
- `src/world/cullSquares.ts` (boot-safe leaf): 8 m squares over +-2048 m
  (512x512, interiors included), Hilbert rank. `TiledInstances` sorts by it.
- `src/world/horizon.ts`: `HorizonCap` (a square's cap: angle + top); the
  sphere record is now built on the same `writeCap`.
- `src/world/itemCull.ts` rewritten. Key pieces:
  - `FiledTriangles` (plain mesh, per triangle; opaque+indexed get a sorted
    index swapped in only for the draw), `FiledInstances` (per instance).
  - Wrap round `renderer.renderBufferDirect`, armed between apply/restore.
    First run drawn by three via drawRange (or `count`), rest by multi-draw /
    loop; instanced runs by offsetting attribute pointers, then put back.
  - Views: main (frustum + horizon) and any other camera (shadow: frustum
    only). Square verdicts and runs cached until the camera's PV or the
    content changes.
  - Registry: one walk at adopt, then `childadded`/`childremoved` listeners on
    every node. Filing is budgeted (8 ms/frame first build, then 1 ms).
  - **Movement (coordinator condition 1)**: watched at *hinges* = lowest node
    above a filed mesh that three recomposes each frame; ~300-400 hinges vs
    ~600 filed meshes in the park, compared 12 floats each, inside
    `last.watchMs`/`last.ms`. Instanced: `instanceMatrix.version`/count.
    A moved mesh -> `moving:` (three draws it), refiled instanced > 3 times
    -> `moving:changes`.
  - `itemCullRoots(world, game)`: sweeps / roamers / leftToThree, found like
    `parkStatics.ts` finds things (names can repeat: two `train-smoke`s!).
  - `census(root)`, `plannedDraw(object)` for the audit.
- `Game.draw` calls `scene.updateMatrixWorld()` before `apply` when culling.
- `itemDeclarations.ts` deleted (per-triangle filing needs no declared items).

### Verified so far
- Pixel identity, ONE page, world held (`?clock=2`), `enabled` toggled in
  place (`pixels.mjs` in scratch): centre, edge-45, mid-225: on-vs-off 0 px;
  controls on-vs-on 0, off-vs-off 0; **positive control** (every 7th square
  forced OUT) 48,539 px / 32,436 px -- the instrument can see a wrong cull.
- renderer.info at centre: on 450 draws / 666k tris, off 469 / 1.57M
  (main + shadow passes of one frame).
- Census at every audit scene: no `undecided` after declarations; movers found
  moving indoors (hotel/library kids, pets, reptiles) are `moving:`.

### Load
- A macOS VM (`com.apple.Virtualization.VirtualMachine`, up 2 days 22 h,
  ~1000% CPU) keeps `uptime` load at ~19-21. Not ours.

### Opt-out for a mesh that culls itself (coordinator, 21 Dec)
- `CULLS_ITSELF` (`src/world/cullSquares.ts`, boot-safe, key `'cullsItself'`):
  `mesh.userData[CULLS_ITSELF] = '<reason>'` on the mesh or any node above it,
  **before** it is added to the scene. The culler never files it or anything
  under it; three draws it as with no culler; the audit's registry shows it as
  `three:<reason>`. For feat/ground-to-horizon's far-ground cap (rebuilt round
  the camera, always drawn).
- Proved in node on a bare scene: unmarked mesh -> `grid` (control), marked
  mesh, child of a marked group, and a marked mesh added later -> `three:<reason>`.

### Results so far (21 Dec, afternoon)
- **Pixel identity, 14 spots** (`pixels.mjs`, minified build, `?clock=2`):
  - 12 spots are 0 px. **mid-60 is 521 px** (max channel delta 26) and **ferris is 1 px**.
  - Positive control: forcing every 7th square out changes 4.4k-149k px at every spot.
  - Cause: the sorted index re-orders coplanar overlapping triangles inside one mesh, so a depth tie (LessEqual) picks the other face. Proven at mid-60:
    - with every sorted mesh drawn whole, the difference is 0 px;
    - with each mesh re-ordered alone, `path-surface` gives 520 px and `path-kerb` 1 px.
  - Coordinator ruled: keep (a), the sorted index. Issue #1021 filed: `check:coplanar` never compares a mesh with itself.
- **check:cull-audit**: all 12 scenes pass both controls. Three audit bugs were fixed on the way:
  - offenders were counted from the whole mesh, not from what the culler submits;
  - control 2 now holds the walk's matrices;
  - control 2 now draws meshes that share a geometry apart (the slide lit 1,276 px that no single mesh lit alone).
  - Budgets re-measured and committed.
- **check:render-budget**: MEASURE=1 re-measured and committed. It now waits for the culler to finish filing before it settles.
- **check:boot-chunk**: passes, boot set 4,785 KB of 5,120 KB.
- **Timing, first pass**: measured at load 16.5-19.5 (a macOS VM holds about 10; other agents' jobs add the rest), so not reportable as quiet.
  - culler `last.ms` mean 0.12-0.23 ms, p99 0.4-0.6 (0.1 ms timer);
  - hinge watch microbenchmark 7-8 us per frame;
  - per-frame buffer KB is the same on and off;
  - CPU p50 is the same within noise, and the interval is 8.3 ms (120 Hz) both ways.
  - GPU timing failed (no `window.game` in production). Fixed by catching the renderer through `__THREE_DEVTOOLS__`, and each page now gets a fresh profile.

### Final numbers and the CI determinism fix (21 Dec, 13:30)
- **Timing, final** (`measure-main2.json`, minified build of f3694e102, whose culler is the head's; two rounds per number, on and off alternated, a fresh profile per page). Load 14.7-24.0 throughout: the lock never saw <15.
  - Averaged over 8 spots, culling on vs off: CPU p50 5.79 vs 5.55 ms, p99 7.01 vs 6.71, interval 8.30 / 9.29 vs 8.30 / 9.24 (vsync-bound both ways), GPU 2.79 vs 3.19 ms, triangles 441k vs 1,369k, draws 289 vs 307, upload 167.3 vs 167.1 KB/frame.
  - Culler `last.ms` mean 0.17 ms (0.13-0.21 per spot), p99 0.5 at every spot but one round at centre (0.6, load 19.6); the timer is 0.1 ms.
  - Hinge watch 0.038 ms a frame in place; 6.6-7.7 us in the microbenchmark.
- **CI on db9d1c3c7 found two of ours** (the rest of the reds were main's: shards 3, 6, 17, 19 and "An update keeps her place" fail identically on other branches):
  - `check:flat-primitives` flagged the `Sweep` box's `min.y`/`max.y`. They are a world-axis box for a world-axis frustum test, so they are marked `flat-ok`.
  - `check:cull-audit` hotel: 6,647 off-screen tris on CI against 4,007 here. **Cause: the filing budget is wall-clock**, so on a slow machine the lobby was filed after the clock had stopped, and the turning statue was filed into the grid instead of found moving (the reptile house's snakes the same way, still under its ceiling). **Fix:** under `?clock=` the culler files everything queued at the next draw, no budget (`fileAllAtOnce`, fdfc07a91). The proof is CI's numbers matching local ones on the next run.
- Main merged in at d98647d44 (no conflicts; the scripts object is identical to main's).
