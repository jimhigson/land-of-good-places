# HANDOFF — glasses remodel (art/glasses-remodel)

Jim, 21 Dec 2026: real sunglasses / star / heart glasses modelled in Blender,
frame and lens colour choosable, transparent lenses. UI pickers are another
agent's (DressUpScene.ts, CharacterCreation.ts) — only state fields here.

## Plan
1. `scripts/export-glasses-fit.mts` measures the built kid → `art/blend/glasses_fit.json`
   (head in the glassesAnchor frame + the colour palettes). Python reads it; never types a head number.
2. `art/blend/glasses_constants.py` (shape numbers) → `glasses_build.py` → `glasses_export.py`
   → `scripts/pack-glasses-asset.mts` → `src/art/assets/glassesGlb.ts` (lazy chunk, `GLASSES_GLB`).
3. `src/art/models/glasses.ts`: `createGlasses(kind, frame, lens)`, named palettes.
4. State: `PlayerState.glassesFrameColour` / `glassesLensColour` (palette names), save migration
   (old saves → the kind's own default colours).
5. Checks: `check:glasses-fit` grows hair/hat poke-through + eye cover; vitest for save migration.
6. Renders under `art/renders/glasses/`; in-game shots in scratchpad `glasses/`.

## Resume here (paused by Jim, 21 Dec ~15:00)
- Draft PR #1027 is open. The models, the state fields, the save migration, the lazy chunk, check:glasses-fit and the vitest are all done and pushed.
- **Not yet run on the final head, under the lock:** `pnpm run build`, `check:boot-chunk`,
  `check:flat-primitives`, `check:assets`, and `pnpm exec vitest run test/store`.
  `tsc` and `typecheck:test` passed after the last code change.
  The batch I started never ran: `lockf` was handed the command as one quoted string.
- **Next command**, from this worktree:
  `L=/private/tmp/claude-501/s/721454580087/scratchpad/check.lock; for c in build check:boot-chunk check:flat-primitives check:assets check:glasses-fit; do lockf $L pnpm run $c || echo "FAIL $c"; done`
- **Then:**
  1. Take the preview URL from #1027's newest workers.dev comment and append `/wardrobe`.
  2. Load it with `scratchpad/glasses/preview.mjs <url>`.
  3. Send the Overseer the link plus these shots: `scratchpad/glasses/{sunglasses,star,heart}-{front,three-quarter}-{landscape,portrait}.png`.
- **The open visual issue** (below) is the one thing left on the art itself.

## State (21 Dec, wound down on the Overseer's call — no new scope)
- Steps 1–6 done and pushed. `pnpm run blend:glasses` rebuilds everything; `pnpm run render:glasses` the renders.
- State fields: `PlayerState.glassesFrameColour` / `glassesLensColour` (names from
  `GLASSES_FRAME_COLOURS` / `GLASSES_LENS_COLOURS`); optional `glassesFrameColour`/`glassesLensColour`
  on `CharacterCreationChoice` and `ClothesChoice` (left out = keep hers if the kind is unchanged, else
  the kind's defaults); `KidLook.glassesFrame`/`glassesLens`; hex in `glasses.ts`' `GLASSES_FRAME_SWATCHES`
  / `GLASSES_LENS_SWATCHES`. Pickers are the UI agent's.
- `check:glasses-fit` red-proved: arm standoff 0.028 → 0.1 m gave 212 poking combinations;
  vitest `glasses-colours` red-proved by not reading the frame colour in save.ts (2 failed | 5 passed).
- **Open visual issue:** the fringe (crop/bob/long/bowl shells, ~9–12 cm proud of the
  skull just above the eyes) is in front of the frame's top rim, so the top of every pair is
  under her fringe: star's top tips and the heart's lobes are hidden from the front. The fix is to
  measure the hair's front surface into `glasses_fit.json` and have the build push the
  lens plane forward, backtracking, until rim + lens clear it (about 0.16 m, against 0.05 m now),
  then retune the lens sizes for the game-view eye cover, and add the matching front-occlusion
  clause to `check:glasses-fit`. Not started: about an hour.
