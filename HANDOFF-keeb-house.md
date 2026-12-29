# Keeb-Kerb's house

- The house is a **stall** (`keebHouse`, layout id `stall.keebHouse`), like the Spooky House but with no door band: she presses the chip to go in. Behind the curtain is one of his stories (`src/minigames/keebStories/`, `HANDOFF-keeb-stories.md`), a `MiniGame` with `watched: true`, so the curtain, the close button and B/Escape come from `MiniGameHost`.
- Shape: `art/sculta/keeb_house.sculta`, `pnpm run sculpt:keeb-house`; sizes `src/world/keebHouse/dimensions.ts`; colours `src/art/models/keebHouseStyles.ts`.
- `src/world/keebHouse/host.ts`: Keeb-Kerb comes to the door and asks. If hers is in her line, hers asks instead.
- Site: (28, -85), behind the hotel. A held edit of `parks/5.json` by `scripts/add-keeb-house.mts`, run on main's park file. The planetarium and the train stations edit the same file: on a merge, take theirs and run the script again, then `validate:parks`, then `LGP_SEEDS=5 pnpm run build:parks`.
- Links: `/keeb-house` (doormat), `/keeb-dinner` (the dinner).
- Dinner is `keebStories/dinner/`: `script.ts` is the timetable, `shots.ts` the cameras (upright and sideways), `stage.ts` all that is drawn, `hands.ts` her biscuit; `keebKerb/mouth.ts` is his mouth (the shape key `mouthOpen`). The dev server must be started again after a new `.glb`.
- The held edit also claims the house's ground (the `stalls` section of `claims`); without it `validate:parks` refuses the park.
- Red on main too, not from here: `check:park-map` (`image.painted is not iterable`), `check:flat-primitives` (`hotAirBalloon.ts`), `check:coplanar`'s loose lift lines.
