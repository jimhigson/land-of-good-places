# Handoff: the cat bus, sculpted in Sculta

Jim: "a bit over-made from geometric primitives... modelled in our usual software... more expressive and less geometric looking."

- Sculpt: `art/sculta/cat_bus.sculta`; sizes: `src/world/entrance/catBusSize.ts` (one owner); build: `pnpm run sculpt:cat-bus [--render x.png]`; dressing and motion: `src/world/entrance/catBus.ts`.
- NO tail: Jim had it removed in #379.
- Before: 26,000 triangles, 119 draws. Aim: fewer of both.
- The door is hinged at its front edge and folds back along her side, so it clears the haunch. Her back paw is the step.
- Left to do: checks that name old bus parts (check-cat-bus, -suspension, check-bus-journey, parkFacts, lib/catBus, lib/sweptBus), deep link to the ride, docs (ASSET_MANIFEST), draft PR, then details.
- `zz-*` files are the author's viewer: never commit them.
