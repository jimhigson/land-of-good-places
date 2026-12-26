# Planetarium and the real stars (feat/planetarium)

Jim, 26 Dec 2026: a planetarium that shows and names the constellations, and the
park's own stars Earth-accurate.

- **Compass:** east = +X (the sun rises there), north = -Z: `src/world/stars/compass.ts`. Seen from 52° north.
- **Stars:** `src/world/stars/`. `pnpm run stars` packs the list into `starData.ts` (8 bytes a star). `Sky` draws them as one `Points` (`StarPoints.ts`); the sky quad's own hash is gone. `?date=2027-06-21` dates the sky; checks always see 26 Dec 2026.
- **By hand for now:** `art/stars/by-hand.json` is 87 stars, with the constellations' lines in `figures.json`. The full list (d3-celestial, BSD) waits for Jim's yes. The hand list stays afterwards as the check of it (`test/stars`).
- **Follow camera:** looks down, so it is shown the north-west sky as if level (see `StarPoints`). Rides, `/view`, selfie: exact.
- **Building:** `src/world/planetarium/`, on the arcade's pattern (`Planetarium.ts`); model `art/sculta/planetarium.sculta` (`pnpm run sculpt:planetarium`); sizes in `dimensions.ts`. Room at (-600, -1200), code-built (`room.ts`).
- **Show:** `show.ts` (time, camera, dome), `figures.ts` (names, facts, pictures), `sketch.ts` (drawing), `showHud.ts` (words and buttons, one `Screens` entry). `Game` takes the view there through `onWatch`.
- **Links:** `/planetarium`, `/planetarium?at=x,z`, `/star-show`, `/planetarium-door`.
- **Park:** only seed 5 is solved (`LGP_SEEDS=5 pnpm run build:parks`). A bigger park makes a bigger planet, which is why the ball pit's underside now bends with its wall.
