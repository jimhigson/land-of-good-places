# Handoff: headlight shadows (`feat/headlight-shadows`)

The Rollercoaster's headlights throw the shadow of its track (Jim, 2 January 2027).

- The beams were already a cone worked out in the shared lamp shader (`src/core/bulbLightShader.ts`), not a three.js light.
- The nearest train's beam now has a 512 px shadow map of the four track meshes only (`BulbLight.castBeam`, `fastCoaster/headlights.ts`), read only inside that beam. No light is ever added, so nothing recompiles.
- The Skyride has no headlights.
- See it: `/rollercoaster?timeOfDay=21:30`.
