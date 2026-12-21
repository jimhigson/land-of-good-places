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

- [ ] `src/art/models/hotAirBalloonDimensions.ts`: a leaf owning the shared numbers. Blender reads it via `ts_const`.
- [ ] `art/blend/balloon_basket_{constants,build,export,render}.py`.
- [ ] `scripts/pack-balloon-basket-asset.mts` writes `src/art/assets/balloonBasketGlb.ts`.
- [ ] `hotAirBalloon.ts` builds the basket from the GLB.
- [ ] Measure the test, the bounds and the triangle count; take screenshots.
- [ ] Manifest entry #58. Open a draft PR.
