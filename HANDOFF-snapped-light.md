# Snapped light (feat/snapped-light)

- Joins the shading experiment (#1354) with rounded paths (#1361, whose kerb stones come from there), snow on tops (#1358) and snow on the paths (#1367).
- `src/core/oneLight.ts` owns the light: all of it one number, snapped to the ramp. `teachLight()` runs with the first toon material, so the character screen has it too.
- `src/art/style/raggedEdges.ts` owns what an edge of shade looks like: blades, crumbs, stones, leaves, needles, slates.
- `src/world/lampShadows.ts` says who stands near which street lamp; the ground works their shadows out. No shadow maps.
- The old look is gone, with its switches, its textures of grass, path and gravel, the bulbs' shadow maps, and the lamps' real lights and glow sheets.
- The start got smaller by the far-away shapes' file (`src/core/farShapes.ts`: runs of unmoved triangles, eight-letter keys) and by leaving notes and tabs out of shaders (`scripts/lib/smallShader.ts`).
- Next, on `feat/mown-stripes`: mown stripes, solid kerbs (from feat/rounded-paths), planks on ride platforms, fences.
- Any new swap on our own shader text needs a pattern that allows for missing spaces: the build strips them.
