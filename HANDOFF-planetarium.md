# Planetarium and the real stars (feat/planetarium)

Jim, 26 Dec 2026: a planetarium that shows and names the constellations, and the
park's own stars Earth-accurate.

- **Compass:** east = +X (the sun rises there), north = -Z: `src/world/stars/compass.ts`. Seen from 52° north.
- **Stars:** `src/world/stars/`. `pnpm run stars` packs the list into `starData.ts` (8 bytes a star). `Sky` draws them as one `Points` (`StarPoints.ts`); the sky quad's own hash is gone. `?date=2027-06-21` dates the sky; checks always see 26 Dec 2026.
- **Where they come from:** `scripts/build-stars.mts` cuts d3-celestial's list (address, commit, checksums at its top) down to 2851 stars, the whole sky (each place needs its own). `art/stars/by-hand.json` is only the check of it (`test/stars`).
- **Follow camera:** looks down, so it is shown the north-west sky as if level (see `StarPoints`). Rides, `/view`, selfie: exact.
- **Building:** `src/world/planetarium/`, on the arcade's pattern (`Planetarium.ts`); model `art/sculta/planetarium.sculta` (`pnpm run sculpt:planetarium`); sizes in `dimensions.ts`. Room at (-600, -1200), code-built (`room.ts`).
- **Show:** `show.ts` (time, camera, dome), `figures.ts` (names, facts, pictures), `sketch.ts` (drawing), `showHud.ts` (words and buttons, one `Screens` entry), `skyline.ts` (round the dome's edge). `Game` takes the view there through `onWatch`.
- **Whose sky:** `whereFrom.ts` (the choice), `skyPlaces.ts` (ten places; her own place only on the press, whole degrees, kept nowhere). Checks always see 23:30 on 26 Dec 2026 there.
- **Audience:** `Audience.ts`: 16 children and 3 pets in 19 of 32 seats (`PLANETARIUM_TAKEN` in `layout.ts`), 3 of them coming and going; not drawn or moved during the show.
- **Links:** `/planetarium`, `/planetarium?at=x,z`, `/star-show`, `/star-show?from=australia`, `/planetarium-door`.
- **Park:** the planetarium was added to the shipped park 5 with nothing else moved (`scripts/add-planetarium.mts`, then `LGP_SEEDS=5 pnpm run build:parks`), and its plot is left out of the park's size (`plotRadii.ts`). A new solve would still move every building; one such park is on the branch `park/planetarium-reshuffled`.
- **Its place in park 5** (whoever changes `parks/5.json` next, keep these clear): plot middle (40, -20.5), radius 7.00 m; door (45.43, -15.07), facing south-east; path 2.6 m wide from the Log Flume's at (53.12, -17.7) by (48.2, -17.7) and (46.4, -14.1) to the door. The climbable tree at (30.13, -20.55) is gone for the map's taps.
- **To put it into another version of park 5** (`fix/station-spacing`, and `feat/keeb-house` at (28, -85)): merge with THEIR `parks/5.json` and manifest line, run `add-planetarium.mts` on that file, then `pnpm run validate:parks`, and only if it passes `LGP_SEEDS=5 pnpm run build:parks` to stamp it (a refused park is solved again and overwritten: keep a copy).
- **PR:** #1141, draft, goes in after `integrate/looks`.
- **Red on `integrate/looks` too, not from here:** `check:nav-frame` (1), `check:map-indoors` (the hotel's 4), `check:exits` (46 there).
- **Still to do:** the rest of `check`, breaking the new checks on purpose, Jim's yes.
