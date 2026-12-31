# Handoff: the Penguin House (`feat/penguin-house`)

Engineer and 3D Artist: Opus 5.6, spawned and chosen by the Overseer. The plan is
`docs/design/PENGUIN-HOUSE.md`; the pattern copied is `src/world/planetarium/`.

- Another engineer lays the park out with the house in it: `parkManifest.ts` has
  no plot here, and the building's code must live with that (`plot: null`).
- Order: (a) penguins and slide, draft PR; (b) feeding; (c) jumping in, sliding,
  the secret; (d) suit and paint; (e) finished house.

State: PR 1349 is the first release, reached by links only (`PENGUIN_HOUSE_IN_PARK` false):
enclosure, feeding, blocks, drips, mirrors, snow machine, chairs, zoo keeper, her slide and the
gliding floor. A second PR has the rest: stall and its keeper (`KEEPER_LOOKS.penguinStall` and
the hat and coat are ready), penguin suit, face paint, the outside, and the wiring of a building
in the park (as the planetarium's).
