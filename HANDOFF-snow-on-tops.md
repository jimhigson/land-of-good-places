# Snow on the tops of things

- Shader: `src/art/style/snowTops.ts` (in every toon material from the start; no define). What takes snow says so in the second channel of its light ramp (`holdSnow` in `materials.ts`).
- What takes it: `World.letSnowSettle()` before batching, `src/world/snowOnTops.ts`.
- How much: `Weather.mix.lying`, 0 while she is indoors.
- What has none, or a thin coat: the lists in `src/world/snowOnTops.ts`, by name; `check:snow-on-tops` (shard 20) holds them to the built park.
- The wheel's cars say it corner by corner (a fourth number in their colours), as each child is part of its car's mesh.
- Joining experiment/cel-ground: call `holdSnow(material, 0)` in its outdoor `groundMaterial()`, or the lawn is snowed on twice; and use its `snowCrumb(vec2 metres)` in place of `snowLump`.

31 Dec, Jim: the statue's snow must turn with it. What turns or tips takes its snow from its own space (`HOLDS` in `snowTops.ts`); `check:snow-stays` (shard 22) looks at it in a browser, seen red on c91ae9df9 (statue 13-35% elsewhere, engine 100%, wheel's car 104%), 0% now.
