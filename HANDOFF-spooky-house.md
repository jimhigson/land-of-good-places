# HANDOFF — spooky house modelled in Blender

Branch `feat/spooky-house-model`, worktree `.claude/worktrees/spooky-house`.

Jim, 16 Dec 2026: *"the spooky house should look like it looks on the map,
currently it looks again like a stall, nothing like what it is - model in
blender please"*

## Reference
`drawSpookyHouse` in `src/ui/parkMapArt.ts`: purple body (#4e4480), darker
right wall (#3b3364), steep front-gabled roof (#6a5da0 / deep), two mustard
glowing windows, brown boarded door, white ghost with ink eyes.

## Plan
1. `art/blend/spooky_house_build.py` -> `spooky_house.blend` ->
   `spooky_house_export.py` -> `src/art/assets/spookyHouse.glb` ->
   `scripts/pack-spooky-house-asset.mts` -> `spookyHouseGlb.ts`
   (`pnpm run blend:spooky-house`). Gate-arch pipeline is the precedent.
2. Game: the `spookyHouse` stall builds the house instead of `createStallProp`;
   solids from its drawn meshes; own `BoothBox` in `boothFootprint.ts`; own
   `standDistance`; manifest footprint/boundingRadius grown.
3. Bigger footprint => layout changes => all 16 checked-in parks re-solved
   (`LGP_SOLVE_ALL=1 pnpm run build:parks`). The file stores footprint, so a
   hydrated old park would keep the stall's 2.6 m plot.
4. One invariant in `test/procgen/invariants.ts`.

## State
- (nothing yet)
