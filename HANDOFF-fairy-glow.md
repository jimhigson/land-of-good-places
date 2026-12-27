# Handoff: glowing lights (PR 1121, base integrate/looks)

- **Flare** (`src/world/bulbGlow.ts`): Jim's choice of three. One class for pole strings, tree strings and street lamps. `?glow=off`.
- **Coloured light** (`src/core/bulbLightShader.ts`, `src/world/BulbLight.ts`): one source per five bulbs, painted once into a small top-down picture of the park that every lit material reads. `?bulbLight=off|light|shadows`. It replaced three wide warm lights.
- **Coloured shadows**: three nearest sources to her, 256 x 256 maps looking straight down. A bulb's is a pastel, a street lamp's a plain dark one, cast from 1.4 m over its lantern so that it is her own size.
- **Night light** (`DayNight.ts`, `NIGHT_LIGHT`): ambient, fill and moon halved, Jim's third of three.
- **Fireflies** (`Fireflies.ts`): sixteen bushes by the paths, five each. Jim: "just right; no more changes".
- **Moon shadows** (`DayNight.ts`, this branch only): `keyLight` is the one light that casts, the sun by day and the moon by night. They change places at the horizon, where `shadow.intensity` is 0. In the fireworks the moon's strength moves to `otherLight` and the map stops. `check:space-night` section 5 watches the hand-over. Where lamps or bulbs cast, their maps and the moon's are drawn in turn, a frame each (`BulbLight.install`); both at once was 8.5 ms by the strings, over the 8.3 there is.

Found the hard way:
- three deep-copies uniforms, also inside arrays: a shared one must return itself from `clone`.
- The ink pass draws its backdrop **inside** the park's own render, so "off when another scene is drawn" switched the light off before the solids. It goes off in the park's `onAfterRender`.
- `shadow.blurSamples` must stay the sun's 10, or the blur recompiles for every map.
