# Statue light spill (28 Dec 2026)

- Two spotlights (`SPOTS` 2), at -60 and +60 degrees from the camera's bearing, 120 apart; both exact places are free in park 5.
- The spill on ground, people and the fountain's wall is painted into the fairy lights' picture (`BulbLight.paint`, `Spill`); the colour half's spare `w` says how much of a texel is a spotlight's, so the shader lights no backs with it. No new uniform, sampler or light.
- Shadows in the pool: each spotlight is one more source for the fairy lights' three shadow maps.
- `/statue?timeOfDay=22:00` stands her before a lamp.
- Jim approved the look at d64b8bf; nothing about it has changed since. How bright: `SPILL` in `core/bulbLightShader.ts`; its shape: the constants of `falls` in `world/StatueLights.ts`.
- Held by two invariants in `test/procgen/invariants.ts` (120 degrees; who the light falls on), both seen red.
