# Her wardrobe looks like one

Branch `feat/real-wardrobe`, on `feat/new-shirts` (#1270).

- Case, door and hangers: `art/sculta/wardrobe.sculta`; `pnpm run sculpt:wardrobe` paints them and stands the game's own clothes in (`scripts/lib/wardrobeFill.mts`) into `wardrobe.glb`. Sizes: `src/art/models/wardrobePlan.ts`. Pictures: `wardrobeSheet.ts`.
- Three draws (inside, two doors), about 19,400 triangles. Run the script again when a hat, shoe, bag or skirt changes.
- Doors: `src/world/hotel/wardrobeDoors.ts`. Open pose is a static solid (her route map sees it), shut and turning pose a moving one (it does not).
- Left: watch the doors in a browser every way in and out, probe 35 in `check-hotel.mts`, the clothes test, numbers before and after.
- #hat-colours: a hat she has coloured could show so on the shelf; the shelf is baked in its own colours.
