# Hat colours

Branch `feat/hat-colours`, PR 1285, on top of `feat/new-shirts` (PR 1270): that one merges first.

- `HAT_COLOURS` in `src/art/models/hats.ts` lists the hats she can colour and the colour each comes in; `createHat(kind, colour)`.
  The trim keeps its colour or turns to a shade (`hatTrim`). The rest are characters, a gold crown and Santa's.
- Kept as `player.hatColours`, by catalogue id. `item.model(colour)` and `item.ownColour` in the catalogue.
- One row of colours for each such hat, and only hers shown (`CharacterCreation.buildHatSections`).
- Link: `/wardrobe?hat=<party|bobble|sun|cap|flower>`. Tests: `hatColours`, `shirts-save`.
- The Cute-o-dex and the shop's stand show a hat as it is sold.
