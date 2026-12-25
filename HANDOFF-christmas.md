# Handoff: Christmas in the park (#1042)

- Slice 1 (#1047) and the snow fix (#1050) are on main. Slice 2 is branch `feat/christmas-2`:
  snowy grass, footprints, the big close-up snowflake.
- `src/core/season.ts` owns "is it Christmas?": local date 1-25 Dec at load, `?season=christmas|none` wins;
  always "none" under Node and `navigator.webdriver` unless the URL asks.
- `world/Snowfall.ts`, `world/Footprints.ts` (ring of 400) and the grass in `Garden.ts` (`grassColour`).
- Anything that places itself in a shader needs `userData[CULLS_ITSELF]`, or `itemCull` files it at the origin.
