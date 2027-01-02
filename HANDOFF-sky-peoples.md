# The sky's own peoples (feat/sky-peoples)

Jim, 2 Jan 2027: from a place, the planetarium also shows that place's own people's constellations, under their own names.

- **Research and sources:** `docs/design/SKY-PEOPLES.md`. Nothing goes on screen that is not in it.
- **Code:** `src/world/planetarium/traditions.ts` is the one owner: people, where (boxes of whole degrees), figures. `traditionAt(place)` serves the eleven places and "Where I am" alike, on the device.
- **Show:** theirs first, then all of today's. The card has a third line, `whose`. Star clusters are looked at closer (`CLUSTER` in `show.ts`).
- **Stars:** `art/stars/figures.json`, then `pnpm run stars` with no folder: ties the names to the packed list by `by-hand.json`, no download.
- **Checks:** `pnpm exec vitest run test/stars`.
- **Look:** `/star-show?from=kenya&date=2026-12-26` (britain, egypt, india, japan, kenya, brazil, australia, newYork, northPole have one; sanFrancisco, southPole have none).
- **Waiting on Jim:** the draft PR; he says yes before it merges.
