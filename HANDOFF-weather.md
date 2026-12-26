# Weather (branch `feat/weather`)

Spec: the GitHub issue "Weather: mist, rain with umbrellas, soft and hard shadows, sun rays".
Look at it: `?weather=clear|sunny|cloudy|misty|rain` on any link (`/spawn?pos=..&weather=rain`, `/view?..&weather=misty`).

- `src/world/weather/weather.ts`: the one owner. Spells drawn from the park seed and the park clock. Always clear under a check. Christmas week: rain becomes cloud, the snow stays.
- `src/world/DayNight.ts`: sky, light, haze and shadow softness/strength follow `Weather.mix` (uniforms only).
- `src/world/weather/show.ts` (own chunk, loaded with the game): rain, splashes, roof map (64x64 floats, physics rays down), umbrellas.
- Draw order wanted by Jim: scene, outlines, then weather on top. The outlines branch leaves the place for it.

Next: slice 3 checks, then mist and rays samples.

After the mist and ray samples (Jim, 26 Dec): steam off wet grass (grass only, strongest when sun follows rain, fades as it dries; owner remembers wetness; link `weather=after-rain`), and faint rainbows in the spray of the fountain and the log flume, only in sun and seen from the sunny side. PR #1110 is changing the fountain: only place the rainbow.
First of those three: a big rainbow in the sky after rain, opposite the sun at the true angle (42 degrees), behind everything in the park, no outline, fading out as the ground dries. Check whether the play camera (looks down) ever sees it; if not, show where it can be seen.

Mist and ray samples: `src/world/weather/mist.ts` (`flow` or `noise`; takes its depth from whoever has it, `InkPass.depth` in the outlines branch, at `WEATHER_ORDER`). Not wired into the game yet.
Rules since: test browsers silent (`quiet.mjs` in the scratchpad); frame and memory timings under `lockf /tmp/lgp-measure.lock`; outline style F, smoothed, is chosen, so a depth picture will come from it: never build one.
Sky rainbow: in `Sky.ts` (`uBow`, `uAntiSun`), strength `sunOnWet(mix)`. Never in the play camera (0 of 222 views); it is in the selfie camera and on rides.
