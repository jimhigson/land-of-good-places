# Drawing her own T-shirt (`feat/draw-shirt`, on top of #1270)

- The picture: `src/state/shirtDrawing.ts` (208 x 104 colour numbers, packed; three designs), printed and shown by `src/art/models/drawnShirt.ts`.
- The screen: `src/drawShirt/` (`Sketch.ts` is all that can be done to a drawing; `DrawShirt.ts` the screen; `stamps.ts`; `openDrawShirt.ts` fetches it). Opened by `Game.openShirtDrawing` (`/draw-shirt`) and by "Draw a T-shirt" in the creator and wardrobe.
- Kept in the store at every pen lift. A full store loses the new drawings, never the rest of the save (`save.ts`, `store()`).
- Colour numbers are in saves: `drawingColours()` only ever grows at its end.
- Stall (`/shirt-stall`): `SHIRT_STALL` in `building/layout.ts`, on the pitch that was free at the west end of the market's front row; `shops/ShirtStall.ts` (keeper, words), `shops/shirtsOnShow.ts` (what is drawn on its T-shirts, one picture), parts in `art/sculta/mall_stalls.sculta`. No shop moved, `parks/` is not touched. It is not one of `SHOP_UNITS`: it has no goods, and no visitor sets out for it.
