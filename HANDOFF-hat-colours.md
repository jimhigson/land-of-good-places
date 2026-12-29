# Hat colours

Branch `feat/hat-colours`, PR 1285, on top of `feat/new-shirts` (PR 1270): that one merges first.

- `HAT_COLOURS` in `src/art/models/hats.ts` lists the hats she can colour and the colour each comes in; `createHat(kind, colour)`.
  The trim keeps its colour or turns to a shade (`hatTrim`). The rest are characters, a gold crown and Santa's.
- Kept as `player.hatColours`, by catalogue id. `item.model(colour)` and `item.ownColour` in the catalogue.
- One row of colours for each such hat, and only hers shown (`CharacterCreation.buildHatSections`).
- Link: `/wardrobe?hat=<party|bobble|sun|cap|flower>`. Tests: `hatColours`, `shirts-save`.
- The Cute-o-dex and the shop's stand show a hat as it is sold.
- The Flower Crown is `art/sculta/flower_crown.sculta`; `scripts/build-flower-crown.mts` packs it without normals, and `flowerCrown.ts` works them out.
- The wardrobe's shelf (#1284) is cut from `hats.ts` into `wardrobe.glb`: whichever of #1284 and this merges second runs `pnpm run sculpt:wardrobe` and commits it (and `hotel.wardrobe.inside` in `scripts/triangle-budget-debts.mts` if its number moved).
