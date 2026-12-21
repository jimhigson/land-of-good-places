# HANDOFF: the balloon basket, modelled in Blender

Branch `art/balloon-basket-model`, from `origin/fix/balloon-eye-above-rim` (#1017, unmerged).
Jim, 21 Dec 2026: *"the basket seems to be made from geometric primitives"*.

## Spec (from the Overseer)

- Woven wicker: posts, a padded leather-bound top rail, rope ties where the envelope's lines meet the corners.
- Floor: a woven lattice with real holes, at least as open as #1017.
  - `test/balloonEye.test.ts` measured 49% portrait and 54% landscape through it.
- Same footprint and rail height as #1017. The collider is unchanged: the hull of `basket`.
- Cheap: one or two materials, modest triangles. Lazy-load it if `check:boot-chunk` needs it.

## Baseline (#1017's procedural basket, measured by `scratch/measure.mts`)

- 7184 triangles: weave 3600, frame 3584.
- 4 draw calls (the weave's 2 groups, the frame, the frame's outline).
- Bounds ±1.15 × 0..1.3.

## Plan / state

- [x] `src/art/models/hotAirBalloonDimensions.ts`: a leaf owning the shared numbers. Blender reads it via `ts_const`.
- [x] `art/blend/balloon_basket_{constants,build,export,render}.py`. Run `pnpm run blend:balloon-basket`, then `render:balloon-basket`.
- [x] `scripts/pack-balloon-basket-asset.mts` writes `src/art/assets/balloonBasketGlb.ts`.
- [x] `hotAirBalloon.ts` builds the basket from the GLB.
- [x] Measured:
  - basket 6880 tris, ties 1280;
  - bounds exactly ±1.15 × 0..1.3;
  - through the floor 57.3% portrait, 58.3% landscape;
  - boot set 4863 of 5120 KB.
- [x] In-game screenshots: `/private/tmp/claude-501/s/721454580087/scratchpad/basket-model/*.png`.
- [x] Manifest entry #58.
- [x] Merged origin/main. All six exit 0 under the lock: tsc, typecheck:test, build, `test/balloonEye.test.ts` (11 of 11), check:flat-primitives, check:boot-chunk.
- [x] Draft PR #1029 to main.

## Paused 21 Dec ~15:00 (Jim stopped all work). To resume

1. #1017 was being merged to main at the pause. Run `git fetch origin main && git merge origin/main`, keeping the basket side of any conflict in `hotAirBalloon.ts`.
2. Re-run the six checks under the lock:
   `lockf /private/tmp/claude-501/s/721454580087/scratchpad/check.lock ./scratch/checks.sh`
   - `scratch/` is untracked. Its file list is in `scratch/checks.sh`.
3. Wait for CI on #1029. Take the newest "Deploy PR preview" comment's workers.dev URL, add `/balloon`, and load it yourself.
4. Send the Overseer the preview link, the screenshot paths and the numbers above. The change is visible, so Jim approves the merge.

Screenshot script: `/private/tmp/claude-501/s/721454580087/scratchpad/basket-model/shots.mjs <base> <outDir> portrait|landscape`.
