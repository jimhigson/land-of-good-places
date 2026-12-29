# Suite walls as one mesh (PR #1282)

- `src/world/joinedWalls.ts` draws a plan of walls (blocks that may cross) as one skin. Tested by `test/joinedWalls.test.ts`.
- `hotel/interior.ts`: `RoomWalls` gathers outer walls, lift alcove, partitions and the suite's rainbow; one skin for each piece that hangs together, the lift's shaft on its own, the lobby's two hidden walls never drawn. Each wall's solid is the wall as drawn, stripes included.
- `toonMaterial`'s `lift` + a four-number `color`: the walls keep their 16% glow, the rainbow has none, in one draw. `inkPass` reads four-number colours too.
- `check:hotel` probes 15, 18, 19 and 29 ask the skin what is inside it (`scripts/lib/wallShells.mts`).
- `check:walls` measures every indoor space; `STILL_BOXES` in it is what is left, and may only go down.
- Red and not from here: `check:rail-race` (#1190), `check:book-reader`, `check:flat-primitives` (five lines from main), `check:collider-fit`'s `hotel wardrobe` top.
- To do: the other buildings in `STILL_BOXES`, only when asked.
- Her walk-in wardrobe belongs to feat/real-wardrobe; leave it alone.
