# New shirts and skirts

Branch `feat/new-shirts`. Shirts: `src/art/models/shirtPictures.ts` (the drawings, as paths) and
`shirts.ts` (one shared sheet, printed by the torso's own shader from where a point is on her body).
Skirt: `src/art/models/skirt.ts`, follows her legs by itself. State: `shirtKind`, `bottomKind`, `skirtColour`.

- The RiPika shirt was added by the coordinator (818d625b3). A storm cloud is drawn (`stormCloud()`) but not
  offered. The sheet's six cells are all used. Badges on the football shirts are our own.
- The rim round a shirt's top is the part `collar` of `kid.glb`, built in Sculta by `pnpm run export:kid`
  (`scripts/lib/shirtRim.mts` works out where it runs; `RIM_DETAIL` is how fine). Do not edit the `_constants` file.
- A shirt's button and the Top tab (id `outfit`) are `shirtFront()` in `shirts.ts`, through the `shirt` kind of `thingIcon.ts`.
- Link: `/wardrobe?shirt=<keebKerb|castle|ferris|football|lionesses>&skirt=1`; both work on any link.
- In a football shirt the wardrobe turns her round every four seconds, back first, bag off.

Done: state, save, kid model, creator, wardrobe, link, bus, dodgems, face painting, the crowd
(`crowdClothes` in `kidLooks.ts`), tests (`shirts-save`, `crowdClothes`, `skirt`; each seen red).
Seen on local builds: creator, wardrobe, children in the park, wheelchair, slide, a sitting ride. Frame time as main's.
- The arrows of a long row are `OptionCarousel.arrow()`/`look()`; `check:mouse-hover` with `CHECK_MOUSE_HOVER_ONLY=wardrobe` proves them.
- Hat colours are the next branch, `feat/hat-colours` (PR 1285), on top of this one.
A push cancels a running CI and preview: push only for a fault.
- Football comes in kits (`FOOTBALL_KITS` in `src/state/types.ts`, colours in `KITS` in `shirts.ts`); a saved or linked `arsenal` opens as Football in red and white. Never name a club.
- `src/entities/kidShape.ts` leaves the shirt's rim (`collar`) out of what a balloon string keeps clear of.
- The alien in space (`SPACE_ALIEN_GLB`) is fetched ten seconds into the park, or as she boards the wheel or opens a book: that made room in the start's 5 MB for the shirts.
