# Weather (branch `feat/weather`, issue #1114, draft PR #1115)

**Owner**: `src/world/weather/weather.ts` (`Weather.mix`: sun, cloud, mist, rain, wet; a function of the park clock and seed). `?weather=clear|sunny|cloudy|misty|rainy|after-rain` holds one, on any link; `/spawn` and `/selfie` take `timeOfDay=HH:MM`. Always clear under a check. Christmas: snow instead of rain.
`DayNight.setWeather` does sky, light, haze and shadow softness (uniforms only, no new shader).
All else is the lazy chunk `weather/show.ts`: `rain`, `roofMap` (what rain stops at), `umbrellas`, `steam`, `sprayBow`; `Snowfall` lives in it too, for the boot budget (5115 of 5120 KB). Hide meshes, never a group: a hidden park group leaves the scene and misses the boot's shader warm-up.
The big rainbow is in `Sky.ts` (`uBow`). Never in the play camera (0 of 222 views); it is on rides and in selfies.

**Mist and sun rays**: `weather/mist.ts`, written, NOT wired in. Waiting for Jim to pick `flow` (A) or `noise` (B), and for the outline pass (style F, smoothed): give `Mist.before()` its depth picture, put the mesh at `WEATHER_ORDER`. Never build a second depth picture. When wired: take `MIST_HAZE` out of `DayNight` (the plain haze hides it), call `before()` from the draw, add it to the warm-up, move rain over the lines too.

**Rules**: test browsers silent; frame and memory timings under `lockf /tmp/lgp-measure.lock`; other heavy checks under the scratchpad's `check.lock`. Draft only: Jim decides.

**Not done**: `check:no-midwalk-links`, `test:procgen` and a real phone; umbrellas have their own ink hull until style F lands.
