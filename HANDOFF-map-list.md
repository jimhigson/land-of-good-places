# Map and List tabs (branch feat/map-list)

- `src/ui/ParkMapList.ts` (+ `.css`), fetched at the map's first opening: tabs, rows, glide, controls. `src/ui/parkMapGlide.ts`: the numbers and the A to Z order.
- The map is one canvas. A glide paints it without pictures and names (`ParkMap.lifted`), and the rows' own picture and name start exactly there; the canvas takes them back on landing.
- A list pick is `ParkMap.pickFeature`, which shares `pick` with a tap.
- F or pad X turns it over; the map's pointer can press the tabs too. `/map?list` opens on the list.
- `pnpm run check:served-map-list` drives it in a browser.
- The whole park is fitted clear of the top row by `fitUnderButtons` (`parkMapProjection.ts`): slid first, made smaller only if it must be.
