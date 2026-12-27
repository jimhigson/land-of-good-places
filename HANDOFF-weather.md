# Weather (branch `feat/weather`, issue #1114, draft PR #1115)

**Owner**: `src/world/weather/weather.ts` (`Weather.mix`: sun, cloud, mist, rain, wet; a function of the park clock and seed). `?weather=clear|sunny|cloudy|misty|rainy|after-rain` holds one, on any link; `/spawn` and `/selfie` take `timeOfDay=HH:MM`. Always clear under a check. Christmas: snow instead of rain.
`DayNight.setWeather` does sky, light, haze and shadow softness (uniforms only, no new shader).
All else is the lazy chunk `weather/show.ts`: `rain`, `roofMap` (what rain stops at), `umbrellas`, `steam`, `sprayBow`, `skyBow`, `mist`, `parting` (who parts it); `Snowfall` lives in it too, for the boot budget (over by 10 KB since the outlines came in; draft PR 1120 takes 580 KB off and merges first). Hide meshes, never a group: a hidden park group leaves the scene and misses the boot's shader warm-up.
The big rainbow: `bow.ts` says where and how much, `skyBow.ts` draws it in the sky. Its place is chosen as it appears and kept until it has gone, before the sun sets. Never in the play camera (0 of 222 views); it is on rides and in selfies.

**Mist (A, Jim's pick) and sun rays**: `weather/mist.ts`. A small flow on the ground, stepped 30 times a second, and quarter-size rays through the sun's own shadow map, both made in `World.beforeAir` once the outlines' depth picture exists. Never build a second depth picture. No rays on the sky (they made a pale edge round roofs), and fewer in a strong light, for the golden hour (`feat/golden-hour`, built on this branch).
**Order**: scene, lines, weather (`WEATHER_ORDER`), glow (`feat/fairy-glow`). **Merge order**: binary models, all-toon, outlines, then this and the glow.

Small rainbows: only after rain for now; Jim has been asked whether he wants them all day.

**Rules**: test browsers silent; frame and memory timings under `lockf /tmp/lgp-measure.lock`; other heavy checks under the scratchpad's `check.lock`. Draft only: Jim decides.

**Not done**: `test:procgen`, a real phone, WebKit.

**Snow (feat/natural-snow)**: `mix.snow` falls, `mix.lying` lies; `snowy` is about one spell in ten, off at Christmas (always 1 there). `lyingSnow.ts` whitens the lawn in its one shader, and plain ground by colour. `?weather=snow` and `?weather=after-snow` hold it.
