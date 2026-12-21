# HANDOFF — dex shelf all-3D (feat/dex-shelf-all-3d)

Ask (Jim, 21 Dec 2026): "the whole shelf rendered with three.js, they wobble
about when scrolling and don't stay in sync with the dom".

## Plan
- `src/ui/DexShelfView.ts` becomes the whole shelf as one three.js scene in its
  own canvas (lazy chunk): wood case, cubbies, models, name plaques (canvas
  textures at minTextPx), headings. No DOM rect is read per frame.
- Scroll in 3D: kinetic drag, wheel, keys (via `CuteODex.steer`), gamepad.
- Picking: ray to the shelf's front plane -> cubby. Drag never taps.
- Highlight: `buildHighlightShell` + `createRainbowOutlineMaterial` (the park's
  own shell), floor-ring fallback for secrets; tap flash = `rainbowRing` pool.
- Cubby builders shared with `DexReveal` move to `dexCubby.ts` (eager);
  `DexReveal.home` becomes a rect from the shelf.
- `check:book-reader` steps 6 + 11 used `.dex-cubby` DOM: rewrite against the
  shelf's test surface.

## State
- worktree: .claude/worktrees/dex-shelf-3d
