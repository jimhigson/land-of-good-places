# Handoff: the Penguin House (`feat/penguin-house`)

Engineer and 3D Artist: Opus 5.6, spawned and chosen by the Overseer. The plan is
`docs/design/PENGUIN-HOUSE.md`; the pattern copied is `src/world/planetarium/`.

- Another engineer lays the park out with the house in it: `parkManifest.ts` has
  no plot here, and the building's code must live with that (`plot: null`).
- Order: (a) penguins and slide, draft PR; (b) feeding; (c) jumping in, sliding,
  the secret; (d) suit and paint; (e) finished house.

State: draft PR 1349. Room, slide, penguins and feeding time are in and played; `pnpm run check:penguin-house` (being written) plays the feeding game headless.
