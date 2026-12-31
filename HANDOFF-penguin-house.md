# Handoff: the Penguin House (`feat/penguin-house`)

Engineer and 3D Artist: Opus 5.6, spawned and chosen by the Overseer. The plan is
`docs/design/PENGUIN-HOUSE.md`; the pattern copied is `src/world/planetarium/`.

- Another engineer lays the park out with the house in it: `parkManifest.ts` has
  no plot here, and the building's code must live with that (`plot: null`).
- Order: (a) penguins and slide, draft PR; (b) feeding; (c) jumping in, sliding,
  the secret; (d) suit and paint; (e) finished house.

State: PR 1349 is the first release, reached by links only (`PENGUIN_HOUSE_IN_PARK` false).
PR 1353 (`feat/penguin-stall`) follows it: thick walls, mirror sheet, footprints, two snow machines,
faster slide, playing penguins, her pets on the slide, frost on the mirror, street lamps, and the hall's
code (`hall.ts`) out of the first download. `feat/penguin-stall-suit` (another engineer)
has the stall, its keeper, suit and paint. After that: the outside in Sculta inside
`dimensions.ts`, the map icon and the wiring once the park has its plot.

`check:walls` samples 3 mm off each face, so the wall must have no slit thinner than that: change
the blocks' shape (`SLABS`, `PLAIN`) and run it.

The outside (`feat/penguin-outside`, on top of 1353): `pnpm run sculpt:penguin-house-outside` makes
`penguinHouseOutside.glb`; `penguinHouse/outside.ts` builds it and its roof penguin, and hands over
what is solid. Nobody calls it yet. When the park has the plot: an anchor and a manifest entry
(`parkManifest.ts`, `anchors.ts`, `plotRadii.ts`, `paths.ts`, `coaster/route.ts`, as the planetarium's),
`outside.ts` as a chunk part in `laterParts.ts`, the entry band and sink in `shell.ts`,
`BUILDINGS_THAT_FADE`, `parkStatics.ts`, the map's icon, the visitors, and `PENGUIN_HOUSE_IN_PARK` true.
