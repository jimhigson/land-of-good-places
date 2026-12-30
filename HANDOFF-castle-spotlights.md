# Castle hall: dark, spotlights only

- Shader half: `src/core/hallLightShader.ts` (in every lit material from the start, one question while the hall is not drawn; no three.js light, no shadow map).
- Drawn half: `src/world/building/castleShow/SpotLights.ts`: lamps, beams, the knights' turns (`knightLight`, by place along the hall, not a clock).
- Knights stand alternately, 3 m apart, each across from a suit (`ALONG` in `CastleShow.ts`). Torches and all glow are gone.
- Daylight comes in as far as a door is open (`hallDay`).
- `check:castle-show` part 8; `MUTATE=lamps` and `MUTATE=clock` turn it red.
- Banners are shorter (`BANNER_LONG`): over the new gaps between the front rows they caught her head and held her in.
