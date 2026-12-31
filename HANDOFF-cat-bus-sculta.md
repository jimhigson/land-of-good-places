# Handoff: the cat bus, sculpted in Sculta

Jim: "a bit over-made from geometric primitives... modelled in our usual software... more expressive and less geometric looking." Draft PR #1348; Jim decides by eye.

- Sculpt: `art/sculta/cat_bus.sculta`; sizes: `src/world/entrance/catBusSize.ts` (one owner); build: `pnpm run sculpt:cat-bus [--render x.png]`; dressing and motion: `src/world/entrance/catBus.ts`.
- The build counts the holes through her skin: a slit into the cabin leaves it closed, so only the count finds one. It found three kinds.
- NO tail: Jim had it removed in #379.
- 26,000 triangles in 119 draws before; 20,440 in 13 now.
- The door is hinged at its front edge and folds back along her side, so it clears the haunch. Her back paw is the step.
- Seats, lining, floor and paw prints are one mesh; `catBusPieceAt` names a triangle's part, and the checks ask it.
- `parks/5.json` is rewritten by `pnpm run build` on main too: not this branch's.
- Fur is `catFur.ts` (shade in her folds, hairs in both textures) and `furMaterial`. Shade on corners needs `shadedOnly`, or the ink pass draws a line round every triangle.
- Getting off is `wayOffBus.ts`, measured by `scripts/lib/gettingOff.mts` in `check:cat-bus`. The seats on the door's side stand 0.42 m further forward to leave room for it.
- The wider road (9.46 m) was taken out of here again. It is on `feat/bus-road-width` for the new park. Commit 318dbf173 is in this branch's history and undone, so merging it into a branch that has this history does nothing: cherry-pick it.
- "Start size" is why the model is packed on a 4 mm grid with `SKIN_FACES = 5200`.
