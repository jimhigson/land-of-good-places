# Suite walls as one mesh (PR #1282)

- `src/world/joinedWalls.ts` draws a plan of walls (blocks that may cross) as one skin. Tested by `test/joinedWalls.test.ts`.
- `hotel/interior.ts`: `RoomWalls` gathers outer walls, lift alcove, partitions and the suite's rainbow; one draw a room (the lobby's two hidden walls are a second, never drawn). Colliders are the same blocks.
- `toonMaterial`'s `lift` + a four-number `color`: the walls keep their 16% glow, the rainbow has none, in one draw. `inkPass` reads four-number colours too.
- `check:hotel` probes 15, 18, 19 and 29 ask the skin what is inside it (`scripts/lib/wallShells.mts`).
- `check:walls` measures every indoor space; `STILL_BOXES` in it is what is left, and may only go down.
- To do: read CI on the pushed commit; look at the preview.
- Her walk-in wardrobe belongs to feat/real-wardrobe; leave it alone.
