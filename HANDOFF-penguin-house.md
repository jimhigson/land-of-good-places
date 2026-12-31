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

The outside (`feat/penguin-outside`, on top of #1353 and `fix/relay-park`, #1360): `pnpm run
sculpt:penguin-house-outside` makes `penguinHouseOutside.glb`; `penguinHouse/outside.ts` builds it with
its roof penguin. It comes in the hall's own chunk, first in `laterParts.ts`; `PenguinHouse.standOutsideUp`
stands it on its plot once it is here and she is off that plot, and `Game.ts` lets it fade then.
`/penguin-house-door` stands her on the doormat. On the map it is `penguinHead` of `core/icons.ts`
(`ui/drawnMapPicture.ts`), not a picture of the model (Jim, 31 December).