# Drawing her own T-shirt (`feat/draw-shirt`, on top of #1270)

- The picture: `src/state/shirtDrawing.ts` (208 x 104 colour numbers, packed; three designs), printed and shown by `src/art/models/drawnShirt.ts`.
- The screen: `src/drawShirt/` (`Sketch.ts` is all that can be done to a drawing; `DrawShirt.ts` the screen; `stamps.ts`; `openDrawShirt.ts` fetches it). Opened by `Game.openShirtDrawing` (`/draw-shirt`) and by "Draw a T-shirt" in the creator and wardrobe.
- Kept in the store at every pen lift. A full store loses the new drawings, never the rest of the save (`save.ts`, `store()`).
- Colour numbers are in saves: `drawingColours()` only ever grows at its end.
- The shirt in the designer is the shirt on its button (`FLAT`, `FLAT_DRAWN` in `shirts.ts`), scaled to fit (`drawShirt/fit.ts`), never stretched. A square of a drawing is a square everywhere: `test/drawShirt/true-shape.test.ts`.
- Once drawn: `world/shirtShot.ts` in the park, the `drawing` focus of `characterCreationPreview.ts` in the creator and wardrobe. To use #1277's close-up player when that is in.
- Stall (`/shirt-stall`): `SHIRT_STALL` in `building/layout.ts`, in the back row beside the hats; `shops/ShirtStall.ts` (keeper, words), `shops/shirtsOnShow.ts` (what is drawn on its T-shirts, one picture), parts in `art/sculta/mall_stalls.sculta`. It is not one of `SHOP_UNITS`: it has no goods, and no visitor sets out for it.
- The mall's rows were moved for it (Jim: "too close to the lift"): `MARKET_ROWS`, `MARKET_PLAN`, and `LIFT_FRONT`, the floor kept clear before the lift (`check:shop-spacing`, `dressing.ts`). `parks/` is not touched.
