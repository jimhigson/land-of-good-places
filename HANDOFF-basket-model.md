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
- [ ] Merge origin/main, which fixes `check:flat-primitives` (#1025). Re-run tsc, typecheck:test, the eye test, flat-primitives and boot-chunk under the lock.
- [ ] Draft PR to main, saying it builds on #1017. Load the preview at `/balloon`, then hand back.
