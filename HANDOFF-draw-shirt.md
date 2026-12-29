# Drawing her own T-shirt (`feat/draw-shirt`)

- The picture: `src/state/shirtDrawing.ts` (308 x 306 colour numbers a side, front then back, packed as `3`; three designs). `1`, 208 x 104 of only her chest, is read and never written. (`2` was only ever in preview builds, and is not read.)
- She draws on an ordinary T-shirt laid flat (`FLAT` in `src/art/models/shirtCut.ts`; Jim: no body round it, ordinary proportions). `shirtCut.ts` cuts it to fit her, square by square (`onHer`): true in the middle of the chest and back, squeezed towards the hem, level across the sleeves. `drawnShirt.ts` paints squares; `shirts.ts` prints the result on torso, collar, hem and sleeves from straight in front or behind. Held by `test/drawShirt/true-shape.test.ts`.
- The screen: `src/drawShirt/` (`Sketch.ts` is all that can be done to a drawing; `DrawShirt.ts` the screen; `stamps.ts`; `openDrawShirt.ts` fetches it). Opened by `Game.openShirtDrawing` (`/draw-shirt`) and by "Draw a T-shirt" in the creator and wardrobe.
- Kept in the store at every pen lift. A full store loses the new drawings, never the rest of the save (`save.ts`, `store()`).
- Colour numbers are in saves: `drawingColours()` only ever grows at its end.
- Once drawn: `world/shirtShot.ts` in the park, the `drawing` focus of `characterCreationPreview.ts` in the creator and wardrobe. To use #1277's close-up player when that is in.
- Stall (`/shirt-stall`): `SHIRT_STALL` in `building/layout.ts`, in the back row beside the hats; `shops/ShirtStall.ts` (keeper, words), `shops/shirtsOnShow.ts` (what is drawn on its T-shirts, one picture), parts in `art/sculta/mall_stalls.sculta`. It is not one of `SHOP_UNITS`: it has no goods, and no visitor sets out for it.
- The mall's rows were moved for it (Jim: "too close to the lift"): `MARKET_ROWS`, `MARKET_PLAN`, and `LIFT_FRONT`, the floor kept clear before the lift (`check:shop-spacing`, `dressing.ts`). `parks/` is not touched.
