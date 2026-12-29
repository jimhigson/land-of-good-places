# Picture fireworks: falling, and by night only

Branch `feat/falling-pictures`.

- `sparks.ts` `pictureOf` works each spark's throw out backwards so the drawing is whole at `FORMED`; weight and air act from the first moment. Nothing has a hang time.
- The train's wheels are Catherine wheels (`SPIN`, `JETS`); puffs rise and go with the wind.
- Keeb-Kerb's colours are one function, `check(x, y)` in `pictures.ts` `keeb()`: PR #1278's quarters go there.
- Night is `isNightAt` in `DayNight.ts` (18:58 to 05:40). `holdClock` stops the time of day only.
- In rain `WatchingCrowd.umbrellas` shares them out; the shoulder cameras go up to `OVER_UMBRELLAS`.
- Links: `/fireworks?timeOfDay=14:00` is the refusal; `&weather=rain|snow`; `?show=keeb|ripika|train`.
- PR #1280 (one round leave button) changes the same check and drops `endLabel`: whoever is second merges.

Check: `pnpm run check:fireworks`.
