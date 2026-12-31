# Snow on the tops of things

- Shader: `src/art/style/snowTops.ts` (in every toon material from the start; no define). What takes snow says so in the second channel of its light ramp (`holdSnow` in `materials.ts`).
- What takes it: `World.letSnowSettle()` before batching, `src/world/snowOnTops.ts`.
- How much: `Weather.mix.lying`, 0 while she is indoors.
- To do: opt out the living in the park's groups, moving ride cars `holds` under 1, under-cover floors, costs, check.
