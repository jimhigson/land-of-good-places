# Handoff: the cat bus, sculpted in Sculta

Jim: "a bit over-made from geometric primitives... modelled in our usual software... more expressive and less geometric looking." Draft PR #1348; Jim decides by eye.

- Sculpt: `art/sculta/cat_bus.sculta`; sizes: `src/world/entrance/catBusSize.ts` (one owner); build: `pnpm run sculpt:cat-bus [--render x.png]`; dressing and motion: `src/world/entrance/catBus.ts`.
- The build counts the holes through her skin: a slit into the cabin leaves it closed, so only the count finds one. It found three kinds.
- NO tail: Jim had it removed in #379.
- 26,000 triangles in 119 draws before; 22,448 in 12 now.
- The door is hinged at its front edge and folds back along her side, so it clears the haunch. Her back paw is the step.
- Seats, lining, floor and paw prints are one mesh; `catBusPieceAt` names a triangle's part, and the checks ask it.
- `parks/5.json` is rewritten by `pnpm run build` on main too: not this branch's.
