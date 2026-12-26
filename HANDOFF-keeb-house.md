# Keeb-Kerb's house

- The house is a **stall** (`keebHouse`, layout id `stall.keebHouse`), like the Spooky House but with no door band: she presses the chip to go in. The dinner is a `MiniGame` with `watched: true` (`src/minigames/keebDinner/`), so the curtain, the close button and B/Escape come from `MiniGameHost`.
- Shape: `art/sculta/keeb_house.sculta`, `pnpm run sculpt:keeb-house`; sizes `src/world/keebHouse/dimensions.ts`; colours `src/art/models/keebHouseStyles.ts`.
- `src/world/keebHouse/host.ts`: Keeb-Kerb comes to the door and asks. If hers is in her line, hers asks instead.
- Site: (28, -85), behind the hotel. A held edit of `parks/5.json` by `scripts/add-keeb-house.mts`, run on main's park file. The planetarium and the train stations edit the same file: on a merge, take theirs and run the script again, then `validate:parks`, then `LGP_SEEDS=5 pnpm run build:parks`.
- Links: `/keeb-house` (doormat), `/keeb-dinner` (the dinner).
- Dinner: `script.ts` is the timetable, `shots.ts` the cameras (upright and sideways), `stage.ts` all that is drawn, `bigMouth.ts` his mouth, `hands.ts` her biscuit. The dev server must be started again after a new `.glb`.
- The held edit also claims the house's ground (the `stalls` section of `claims`); without it `validate:parks` refuses the park.
- Red on main too, not from here: `check:park-map` (`image.painted is not iterable`), `check:flat-primitives` (`hotAirBalloon.ts`), `check:coplanar`'s loose lift lines.
- `check:coplanar` is red for two flowers that touch by 3.7 mm: flowers are strewn anew whenever the park changes, so look again after the refit on the stations and the planetarium.
