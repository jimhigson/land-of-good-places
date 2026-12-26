# Handoff: glowing lights (PR 1121, base feat/better-outlines)

- **Flare** (`src/world/bulbGlow.ts`): Jim's choice of three. One class for pole strings, tree strings and street lamps. `?glow=off`.
- **Coloured light** (`src/core/bulbLightShader.ts`, `src/world/BulbLight.ts`): one source per five bulbs, painted once into a small top-down picture of the park that every lit material reads. `?bulbLight=off|light|shadows`. It replaced three wide warm lights.
- **Coloured shadows**: three nearest sources to her, 256 x 256 maps looking straight down.

Found the hard way:
- three deep-copies uniforms, also inside arrays: a shared one must return itself from `clone`.
- The ink pass draws its backdrop **inside** the park's own render, so "off when another scene is drawn" switched the light off before the solids. It goes off in the park's `onAfterRender`.
- `shadow.blurSamples` must stay the sun's 10, or the blur recompiles for every map.

Merging with feat/all-toon (tried, works): take its materials in `FairyLights`/`TreeLights`, keep `depthWrite: false` on the wires. `check:all-toon` then wants `notToon('light', …)` round the ShaderMaterial in `bulbGlow.ts`, `bulbGlow.ts` on its list and `TreeLights.ts` off it.
