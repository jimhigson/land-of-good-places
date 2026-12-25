# Handoff: Christmas in the park (#1042, branch feat/christmas)

- `src/core/season.ts` owns "is it Christmas?": local date 1-25 Dec at load, `?season=christmas|none` wins;
  always "none" under Node and under `navigator.webdriver` (Playwright) unless the URL asks.
- Slice 1: `world/Snowfall.ts` (one instanced draw, all in the vertex shader), `art/models/santaHat.ts` (Sculta,
  `scripts/build-santa-hat.mts`), put on by `createKid` (player opts out with `seasonalHat: false`), `createKeeper`,
  the face painter, the owl; pets through `petClothes.ts`' `outfitToDraw` (never saved).
  `hat.santa` is in the catalogue all year, offered by `hatsToWear()` in December only, never in the Cute-o-dex.
- Slice 2: white grass (`Garden.ts` `grassColour`) and `Footprints` ring buffer.
