# Drawing her own T-shirt (`feat/draw-shirt`, on top of #1270)

- The picture: `src/state/shirtDrawing.ts` (208 x 104 colour numbers, packed; three designs), printed and shown by `src/art/models/drawnShirt.ts`.
- The screen: `src/drawShirt/` (`Sketch.ts` is all that can be done to a drawing; `DrawShirt.ts` the screen; `stamps.ts`; `openDrawShirt.ts` fetches it). Opened by `Game.openShirtDrawing` (`/draw-shirt`) and by "Draw a T-shirt" in the creator and wardrobe.
- Kept in the store at every pen lift. A full store loses the new drawings, never the rest of the save (`save.ts`, `store()`).
- Colour numbers are in saves: `drawingColours()` only ever grows at its end.
- Stall: free pitch at the west end of the market's front row (column -2). No shop moves, `parks/` is not touched.
