# Planetarium and the real stars (feat/planetarium)

Jim, 26 Dec 2026: a planetarium that shows and names the constellations, and the
park's own stars Earth-accurate.

- **Compass:** east = +X (the sun rises there), north = -Z: `src/world/stars/compass.ts`. Seen from 52° north.
- **Stars:** `src/world/stars/`. `pnpm run stars` packs the list into `starData.ts` (8 bytes a star). `Sky` draws them as one `Points` (`StarPoints.ts`); the sky quad's own hash is gone. `?date=2027-06-21` dates the sky; checks always see 26 Dec 2026.
- **By hand for now:** `art/stars/by-hand.json` is 28 stars. The full list (d3-celestial, BSD) waits for Jim's yes. The hand list stays afterwards as the check of it (`test/stars`).
- **Follow camera:** looks down, so it is shown the north-west sky as if level (see `StarPoints`). Rides, `/view`, selfie: exact.
