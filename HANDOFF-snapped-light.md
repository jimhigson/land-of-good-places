# Snapped light (feat/snapped-light)

- Joins the shading experiment (#1354) with rounded paths (#1361, whose kerb stones come from there), snow on tops (#1358) and snow on the paths (#1367).
- `src/core/oneLight.ts` owns the light: all of it one number, snapped to the ramp. `teachLight()` runs with the first toon material, so the character screen has it too.
- `src/art/style/raggedEdges.ts` owns what an edge of shade looks like: blades, crumbs, stones, leaves, needles, slates.
- `src/world/lampShadows.ts` says who stands near which street lamp; the ground works their shadows out. No shadow maps.
- `?ground=blended` is the old look, to compare. Once Jim approves: drop it with `grassTexture`, `snowyGrassTexture`, `pathTexture`, `ballastTexture` if nothing else uses them ("Start size" must pass).
- Any new swap on our own shader text needs a pattern that allows for missing spaces: the build strips them.
