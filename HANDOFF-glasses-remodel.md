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

## State
- (fill in as it goes)
