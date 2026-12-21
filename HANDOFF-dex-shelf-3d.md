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

## State (21 Dec, late)
- worktree: .claude/worktrees/dex-shelf-3d; draft PR #1023. All code committed + pushed.
- Built: DexShelfView (lazy), dexShelfLayout/Scroll/Paint (pure-ish), dexCubby (eager,
  shared with DexReveal). Books' ⭐ is now on the Books heading in 3D (head was cramped).
  Chosen/hover: model shell + the page's rainbow rim round the cell (--lgp-highlight-width).
  reveal() calls measure() first (tray growth shrinks the shelf before ResizeObserver).
- Measured (scratchpad dex-shelf-3d/): main drift max 76 px / mean 17.7 (before/sync.json);
  branch max 1 / mean 0.28 (after/); control +6 px reads mean 6.15, mode 6-7 (control/).
  Instrument draws exact-opening magenta blocks — the real insides hide a shift < frame.
  Perf at 4x CPU: shelf work mean 3.8 ms vs main 6.1; worst gap 92 ms vs 242 (perf-*/).
- Checks green: tsc, typecheck:test, vitest test/ui (18, mutation-proved red),
  check:boot-chunk (98 lazy asserted), check:text, check:brevity, check:seed-coverage.
- Pending: check:book-reader (steps 6/11 rewritten onto shelfProbe), test:procgen,
  PR body, preview link, handback. Dev servers: 5791 main (PID 44545, worktree
  dex-shelf-3d-before), 5792 branch (PID 70007) — kill both + remove that worktree at end.
